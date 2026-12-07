'use strict';
/**
 * Evil Novel — logger estruturado em arquivo (JSONL).
 * Toda tentativa do serviço de descoberta (sucesso ou falha) deixa rastro
 * aqui para posterior resolução — inclusive quando a chave de API não
 * consegue acessar um recurso/site ou é rejeitada por ele.
 *
 * A chave de API NUNCA é escrita nos logs.
 */
const fs = require('node:fs');
const path = require('node:path');

const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, '..', 'data');
const LOG_DIR = path.join(DATA_DIR, 'logs');
if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

const DISCOVERY_LOG = path.join(LOG_DIR, 'discovery.log');

function writeLog(file, level, op, fields) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    op,
    ...fields,
  };
  try {
    fs.appendFileSync(file, JSON.stringify(entry) + '\n', 'utf8');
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

/** Lê as últimas N linhas do log de descoberta (para o painel admin). */
function tailDiscovery(n = 30) {
  if (!fs.existsSync(DISCOVERY_LOG)) return [];
  const lines = fs.readFileSync(DISCOVERY_LOG, 'utf8').trim().split('\n').filter(Boolean);
  return lines.slice(-n).map(line => {
    try { return JSON.parse(line); } catch { return { ts: null, level: 'error', op: 'corrupted', message: line.slice(0, 120) }; }
  }).reverse();
}

module.exports = { discovery, tailDiscovery, DISCOVERY_LOG };
