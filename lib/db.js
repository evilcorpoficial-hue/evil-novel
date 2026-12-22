'use strict';
/**
 * Layista — banco de dados (SQLite embutido do Node 22+, sem dependência nativa)
 * Schema da plataforma de hospedagem de obras.
 */
const path = require('node:path');
const fs = require('node:fs');
const runtime = require('./runtime');

const DATA_DIR = runtime.isWorker() ? '' : (process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, '..', 'data'));
let db;
if (runtime.isWorker()) {
  /* Proxy: sempre resolve para o handle SQLite do Durable Object ativo.
     Evita cache de um handle antigo quando o DO é recriado no mesmo isolate. */
  db = {
    prepare(sql) { return runtime.getDb().prepare(sql); },
    exec(sql) { return runtime.getDb().exec(sql); },
    transaction(fn) { return runtime.getDb().transaction(fn); },
    close() {
      const current = runtime.getDb();
      if (current && typeof current.close === 'function') return current.close();
    },
  };
  db.exec('PRAGMA foreign_keys = ON');
} else {
  const { DatabaseSync } = require('node:sqlite');
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  db = new DatabaseSync(path.join(DATA_DIR, 'layista.db'));
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
}

/** Executa fn em transação síncrona (DO transactionSync no Worker; BEGIN/COMMIT no Node). */
function transaction(fn) {
  if (runtime.isWorker()) return runtime.getDb().transaction(fn);
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw error;
  }
}

function ensureSchema() {
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name  TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'reader' CHECK (role IN ('reader','author','admin')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS genres (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS novels (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  slug        TEXT NOT NULL UNIQUE,
  title       TEXT NOT NULL,
  alt_title   TEXT DEFAULT '',
  author_name TEXT NOT NULL,
  artist      TEXT DEFAULT '',
  description TEXT DEFAULT '',
  cover_url   TEXT DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'Ongoing' CHECK (status IN ('Ongoing','Completed','Hiatus','Dropped')),
  type        TEXT NOT NULL DEFAULT 'Novel' CHECK (type IN ('Novel','Light Novel','Web Novel','Original','Manga','Manhwa','Manhua','Fanfic','Comic')),
  language    TEXT NOT NULL DEFAULT 'en',
  owner_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  views       INTEGER NOT NULL DEFAULT 0,
  published   INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS novel_genres (
  novel_id INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  genre_id INTEGER NOT NULL REFERENCES genres(id) ON DELETE CASCADE,
  PRIMARY KEY (novel_id, genre_id)
);

CREATE TABLE IF NOT EXISTS chapters (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  novel_id     INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  number       REAL NOT NULL,
  title        TEXT NOT NULL,
  content      TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published')),
  views        INTEGER NOT NULL DEFAULT 0,
  word_count   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
  published_at TEXT,
  UNIQUE (novel_id, number)
);

CREATE TABLE IF NOT EXISTS bookmarks (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  novel_id   INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, novel_id)
);

CREATE TABLE IF NOT EXISTS ratings (
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  novel_id INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  value    INTEGER NOT NULL CHECK (value BETWEEN 1 AND 10),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, novel_id)
);

CREATE TABLE IF NOT EXISTS comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  novel_id   INTEGER REFERENCES novels(id) ON DELETE CASCADE,
  chapter_id INTEGER REFERENCES chapters(id) ON DELETE CASCADE,
  parent_id  INTEGER REFERENCES comments(id) ON DELETE CASCADE,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS comment_likes (
  comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (comment_id, user_id)
);

CREATE TABLE IF NOT EXISTS history (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  novel_id   INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, novel_id)
);

CREATE TABLE IF NOT EXISTS reports (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reason     TEXT NOT NULL,
  detail     TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_chapters_novel   ON chapters(novel_id, number);
CREATE INDEX IF NOT EXISTS idx_comments_novel   ON comments(novel_id);
CREATE INDEX IF NOT EXISTS idx_comments_chapter ON comments(chapter_id);
`);

/* ---------------- migrações (schema existente) ---------------- */

function ensureColumn(table, column, def) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
}

ensureColumn('novels', 'is_adult', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('novels', 'source', "TEXT NOT NULL DEFAULT 'local'");   // local | api
ensureColumn('novels', 'source_id', 'TEXT');                         // id no provedor
ensureColumn('novels', 'source_url', 'TEXT');                        // URL canônica da obra
ensureColumn('novels', 'discovered_at', 'TEXT');                      // quando a API a trouxe
ensureColumn('novels', 'content_url', 'TEXT');                        // texto público para leitura sob demanda
ensureColumn('novels', 'source_downloads', 'INTEGER NOT NULL DEFAULT 0'); // popularidade informada pela fonte
ensureColumn('novels', 'language', "TEXT NOT NULL DEFAULT 'en'");
ensureColumn('novels', 'source_updated_at', 'TEXT');                  // última atualização informada pela fonte
ensureColumn('novels', 'provider', "TEXT NOT NULL DEFAULT ''");       // provedor de origem (AniList, MangaDex, Wattpad...)

/* A constraint CHECK de `type` não pode ser alterada com ALTER TABLE no SQLite:
 * bancos antigos são migrados recriando a tabela e copiando todos os dados. */
function migrateNovelsTypeConstraint() {
  const tableSql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'novels'").get()?.sql || '';
  if (!tableSql || tableSql.includes("'Manhwa'")) return false;
  const cols = db.prepare('PRAGMA table_info(novels)').all().map(c => c.name);
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    transaction(() => {
      db.exec(`
        CREATE TABLE novels_new (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        slug            TEXT NOT NULL UNIQUE,
        title           TEXT NOT NULL,
        alt_title       TEXT DEFAULT '',
        author_name     TEXT NOT NULL,
        artist          TEXT DEFAULT '',
        description     TEXT DEFAULT '',
        cover_url       TEXT DEFAULT '',
        status          TEXT NOT NULL DEFAULT 'Ongoing' CHECK (status IN ('Ongoing','Completed','Hiatus','Dropped')),
        type            TEXT NOT NULL DEFAULT 'Novel' CHECK (type IN ('Novel','Light Novel','Web Novel','Original','Manga','Manhwa','Manhua','Fanfic','Comic')),
        language        TEXT NOT NULL DEFAULT 'en',
        owner_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
        views           INTEGER NOT NULL DEFAULT 0,
        published       INTEGER NOT NULL DEFAULT 1,
        created_at      TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
        is_adult        INTEGER NOT NULL DEFAULT 0,
        source          TEXT NOT NULL DEFAULT 'local',
        source_id       TEXT,
        source_url      TEXT,
        discovered_at   TEXT,
        content_url     TEXT,
        source_downloads INTEGER NOT NULL DEFAULT 0,
        source_updated_at TEXT,
        provider        TEXT NOT NULL DEFAULT ''
      )`);
      db.exec(`INSERT INTO novels_new (${cols.join(', ')}) SELECT ${cols.join(', ')} FROM novels`);
      db.exec('DROP TABLE novels');
      db.exec('ALTER TABLE novels_new RENAME TO novels');
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
  return true;
}
migrateNovelsTypeConstraint();

db.exec(`
CREATE INDEX IF NOT EXISTS idx_novels_status    ON novels(status);
CREATE INDEX IF NOT EXISTS idx_novels_published ON novels(published);
CREATE INDEX IF NOT EXISTS idx_novels_type      ON novels(type);
CREATE UNIQUE INDEX IF NOT EXISTS idx_novels_source_id ON novels(source, source_id) WHERE source_id IS NOT NULL;
`);

/* Preferências explícitas de descoberta por usuário (+18 liberado por padrão) */
db.exec(`
CREATE TABLE IF NOT EXISTS preferences (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  genres     TEXT NOT NULL DEFAULT '[]',   -- slugs de gênero favoritos (JSON)
  keywords   TEXT NOT NULL DEFAULT '',      -- palavras-chave de interesse
  allow_adult INTEGER NOT NULL DEFAULT 1,  -- recomendações incluem +18 (padrão: sim)
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

/* Obras baixadas: hospedadas no servidor até o usuário concluir (então excluídas) */
CREATE TABLE IF NOT EXISTS downloads (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  novel_id   INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  files      INTEGER NOT NULL DEFAULT 0,
  last_chapter REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, novel_id)
);

/* Estado do sincronizador (linha única, id=1) */
CREATE TABLE IF NOT EXISTS sync_state (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  last_run    TEXT,
  next_run    TEXT,
  last_status TEXT NOT NULL DEFAULT 'nunca executado',
  works_added INTEGER NOT NULL DEFAULT 0,
  works_updated INTEGER NOT NULL DEFAULT 0,
  chapters_added INTEGER NOT NULL DEFAULT 0,
  message     TEXT DEFAULT ''
);
INSERT OR IGNORE INTO sync_state (id) VALUES (1);

/* Sinais de acesso: base para atualizar obras recorrentes e descobrir novas */
CREATE TABLE IF NOT EXISTS work_accesses (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  novel_id   INTEGER REFERENCES novels(id) ON DELETE CASCADE,
  source_id  TEXT,
  kind       TEXT NOT NULL CHECK (kind IN ('view','read','search','download','bookmark')),
  query      TEXT NOT NULL DEFAULT '',
  user_key   TEXT NOT NULL DEFAULT 'anon',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_access_novel ON work_accesses(novel_id, created_at);
CREATE INDEX IF NOT EXISTS idx_access_query ON work_accesses(kind, query, created_at);
CREATE INDEX IF NOT EXISTS idx_access_user  ON work_accesses(user_key, created_at);
`);
ensureColumn('sync_state', 'works_updated', 'INTEGER NOT NULL DEFAULT 0');
}
ensureSchema();

/* ---------------- helpers ---------------- */

const now = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

function slugify(text) {
  return String(text || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'untitled';
}

function uniqueSlug(table, base, ignoreId) {
  let slug = base, i = 2;
  while (true) {
    const row = ignoreId
      ? db.prepare(`SELECT id FROM ${table} WHERE slug = ? AND id != ?`).get(slug, ignoreId)
      : db.prepare(`SELECT id FROM ${table} WHERE slug = ?`).get(slug);
    if (!row) return slug;
    slug = `${base}-${i++}`;
  }
}

const GENRE_BY_SLUG_SQL = 'SELECT * FROM genres WHERE slug = ?';
const ALL_GENRES_SQL = 'SELECT * FROM genres ORDER BY name';
const getGenreBySlug = {
  get: slug => db.prepare(GENRE_BY_SLUG_SQL).get(slug),
  all: () => db.prepare(GENRE_BY_SLUG_SQL).all(),
};
const allGenres = {
  all: () => db.prepare(ALL_GENRES_SQL).all(),
  get: () => db.prepare(ALL_GENRES_SQL).get(),
};

function genresOfNovel(novelId) {
  return db.prepare(`
    SELECT g.* FROM genres g
    JOIN novel_genres ng ON ng.genre_id = g.id
    WHERE ng.novel_id = ? ORDER BY g.name`).all(novelId);
}

function setNovelGenres(novelId, genreIds) {
  db.prepare('DELETE FROM novel_genres WHERE novel_id = ?').run(novelId);
  const ins = db.prepare('INSERT OR IGNORE INTO novel_genres (novel_id, genre_id) VALUES (?, ?)');
  for (const gid of genreIds || []) ins.run(novelId, gid);
}

/** Estatísticas agregadas de uma obra (rating médio, nº de avaliações, nº de capítulos publicados). */
function novelStats(novelId) {
  const r = db.prepare('SELECT AVG(value) AS avg, COUNT(*) AS count FROM ratings WHERE novel_id = ?').get(novelId);
  const c = db.prepare("SELECT COUNT(*) AS count FROM chapters WHERE novel_id = ? AND status = 'published'").get(novelId);
  const cm = db.prepare('SELECT COUNT(*) AS count FROM comments WHERE novel_id = ?').get(novelId);
  return {
    ratingAvg: r.avg ? Math.round(r.avg * 10) / 10 : 0,
    ratingCount: r.count,
    chapterCount: c.count,
    commentCount: cm.count,
  };
}

/** Último capítulo publicado de uma obra. */
function latestChapter(novelId) {
  return db.prepare(`
    SELECT * FROM chapters
    WHERE novel_id = ? AND status = 'published'
    ORDER BY number DESC LIMIT 1`).get(novelId);
}

function firstPublishedChapter(novelId) {
  return db.prepare(`
    SELECT * FROM chapters
    WHERE novel_id = ? AND status = 'published'
    ORDER BY number ASC LIMIT 1`).get(novelId);
}

/** SELECT base de obras com estatísticas — usado nas listagens. */
const NOVEL_CARD_FIELDS = `
  n.id, n.slug, n.title, n.author_name, n.cover_url, n.status, n.type, n.views,
  n.updated_at, n.description, n.is_adult, n.source, n.source_url, n.source_downloads, n.language,
  n.source_id, n.provider, n.source_updated_at`;

function cardRows(rows) {
  const stat = db.prepare('SELECT AVG(value) AS avg, COUNT(*) AS rc FROM ratings WHERE novel_id = ?');
  const chap = db.prepare("SELECT COUNT(*) AS count FROM chapters WHERE novel_id = ? AND status = 'published'");
  const last = db.prepare(`
    SELECT number, title, published_at FROM chapters
    WHERE novel_id = ? AND status = 'published' ORDER BY number DESC LIMIT 1`);
  return rows.map(n => {
    const s = stat.get(n.id), c = chap.get(n.id), l = last.get(n.id);
    return { ...n, ratingAvg: s.avg ? Math.round(s.avg * 10) / 10 : 0, ratingCount: s.rc, chapterCount: c.count, lastChapter: l || null };
  });
}

module.exports = {
  db, now, slugify, uniqueSlug, transaction, ensureSchema,
  genresOfNovel, setNovelGenres, novelStats,
  latestChapter, firstPublishedChapter, cardRows, NOVEL_CARD_FIELDS,
  getGenreBySlug, allGenres,
};
