'use strict';
/**
 * Armazenamento de capas enviadas (dataURL): filesystem no Node local,
 * tabela SQLite no Durable Object do Worker.
 */
const runtime = require('./runtime');

const readyDbs = new WeakSet();

function uploadDir() {
  const path = require('node:path');
  return path.join(__dirname, '..', 'public', 'uploads');
}

function contentTypeFor(file) {
  const ext = String(file || '').split('.').pop().toLowerCase();
  return {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
  }[ext] || 'application/octet-stream';
}

function ensureTable(db) {
  if (readyDbs.has(db)) return;
  db.exec(`CREATE TABLE IF NOT EXISTS uploads (
    name TEXT PRIMARY KEY,
    content BLOB NOT NULL,
    content_type TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  readyDbs.add(db);
}

function writeCover(file, buffer) {
  if (runtime.isWorker()) {
    const { db } = require('./db');
    ensureTable(db);
    const bytes = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    db.prepare('INSERT OR REPLACE INTO uploads (name, content, content_type, created_at) VALUES (?, ?, ?, ?)')
      .run(file, bytes, contentTypeFor(file), new Date().toISOString());
    return;
  }
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = uploadDir();
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), buffer);
}

function readUpload(file) {
  const name = String(file || '');
  if (!name || name.includes('/') || name.includes('\\') || name.includes('..')) return null;
  if (runtime.isWorker()) {
    const { db } = require('./db');
    ensureTable(db);
    const row = db.prepare('SELECT content, content_type FROM uploads WHERE name = ?').get(name);
    if (!row) return null;
    const raw = row.content;
    let buffer;
    if (raw instanceof ArrayBuffer) buffer = Buffer.from(new Uint8Array(raw));
    else if (raw && raw.buffer instanceof ArrayBuffer) buffer = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
    else buffer = Buffer.from(raw || '');
    return { buffer, contentType: row.content_type || contentTypeFor(name) };
  }
  const fs = require('node:fs');
  const path = require('node:path');
  const filePath = path.join(uploadDir(), name);
  if (!fs.existsSync(filePath)) return null;
  return { buffer: fs.readFileSync(filePath), contentType: contentTypeFor(name) };
}

module.exports = { writeCover, readUpload, contentTypeFor };
