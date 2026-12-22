'use strict';
/**
 * Evil Novel — logger estruturado (JSONL em arquivo no Node local; tabela
 * SQLite no Durable Object do Worker).
 * Toda tentativa do serviço de descoberta (sucesso ou falha) deixa rastro
 * aqui para posterior resolução — inclusive quando a chave de API não
 * consegue acessar um recurso/site ou é rejeitada por ele.
 *
 * A chave de API NUNCA é escrita nos logs.
 */
const runtime = require('./runtime');

let fs = null;
let LOG_DIR = null;
let DISCOVERY_LOG = null;
const readyDbs = new WeakSet();
let writesSincePrune = 0;

if (!runtime.isWorker()) {
  fs = require('node:fs');
  const path = require('node:path');
  const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, '..', 'data');
  LOG_DIR = path.join(DATA_DIR, 'logs');
  if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
  DISCOVERY_LOG = path.join(LOG_DIR, 'discovery.log');
} else {
  DISCOVERY_LOG = 'do://discovery_logs';
}

function ensureLogTable(db) {
  if (readyDbs.has(db)) return;
  db.exec(`CREATE TABLE IF NOT EXISTS discovery_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    level TEXT NOT NULL,
    op TEXT NOT NULL,
    entry TEXT NOT NULL
  )`);
  readyDbs.add(db);
}

function writeLog(file, level, op, fields) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    op,
    ...fields,
  };
  if (runtime.isWorker()) {
    try {
      const { db } = require('./db');
      ensureLogTable(db);
      db.prepare('INSERT INTO discovery_logs (ts, level, op, entry) VALUES (?, ?, ?, ?)')
        .run(entry.ts, entry.level, String(entry.op || ''), JSON.stringify(entry));
      writesSincePrune += 1;
      if (writesSincePrune >= 50) {
        writesSincePrune = 0;
        db.prepare('DELETE FROM discovery_logs WHERE id NOT IN (SELECT id FROM discovery_logs ORDER BY id DESC LIMIT 500)').run();
      }
    } catch (err) {
      console.error('[logger] falha ao gravar log:', err.message);
    }
    return entry;
  }
  try {
    fs.appendFileSync(file || DISCOVERY_LOG, JSON.stringify(entry) + '\n', 'utf8');
  } catch (err) {
    console.error('[logger] falha ao escrever log:', err.message);
  }
  return entry;
}

/**
 * Registra um evento do serviço de descoberta.
 * Campos comuns: status|httpStatus, endpoint, target, message, hint.
 * `hint` orienta a resolução posterior (o que verificar/configurar).
 */
function discovery(entry) {
  const level = entry.status === 'ok' ? 'info' : 'error';
  // saneamento: nunca logar segredos acidentais
  const clean = { ...entry };
  for (const k of Object.keys(clean)) {
    if (/key|token|secret|authorization/i.test(k)) delete clean[k];
  }
  return writeLog(DISCOVERY_LOG, level, clean.op || 'discovery', clean);
}

/** Lê as últimas N entradas do log de descoberta (mais recentes primeiro). */
function tailDiscovery(n = 30) {
  if (runtime.isWorker()) {
    try {
      const { db } = require('./db');
      ensureLogTable(db);
      const rows = db.prepare('SELECT ts, level, op, entry FROM discovery_logs ORDER BY id DESC LIMIT ?').all(n);
      return rows.map(row => {
        try { return JSON.parse(row.entry); }
        catch { return { ts: row.ts || null, level: row.level || 'error', op: row.op || 'corrupted', message: String(row.entry || '').slice(0, 120) }; }
      });
    } catch {
      return [];
    }
  }
  if (!fs.existsSync(DISCOVERY_LOG)) return [];
  const lines = fs.readFileSync(DISCOVERY_LOG, 'utf8').trim().split('\n').filter(Boolean);
  return lines.slice(-n).map(line => {
    try { return JSON.parse(line); } catch { return { ts: null, level: 'error', op: 'corrupted', message: line.slice(0, 120) }; }
  }).reverse();
}

module.exports = { discovery, tailDiscovery, DISCOVERY_LOG };
