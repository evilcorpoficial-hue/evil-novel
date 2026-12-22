'use strict';
/** Inicialização idempotente: nunca apaga catálogo, contas ou progresso. */
const { db, slugify } = require('./db');
const { hashPassword } = require('./auth');

const GENRES = [
  'Ação', 'Aventura', 'Clássicos', 'Comédia', 'Drama', 'Fantasia', 'Ficção Científica',
  'Filosofia', 'História', 'Infantojuvenil', 'Literatura', 'Mistério', 'Poesia', 'Romance',
  'Slice of Life', 'Sobrenatural', 'Suspense', 'Terror', 'Artes Marciais', 'Isekai', 'Magia',
  'Reencarnação', 'Sistema', 'Urbano', 'Adulto (+18)', 'Ecchi', 'Smut', 'Erótico',
  'Mangá', 'Manhwa', 'Manhua', 'Fanfic', 'Quadrinhos', 'Esportes', 'Psicológico',
  'Escolar', 'Mecha', 'BL', 'GL', 'Harém',
];

function ensureBaseData() {
  const insert = db.prepare('INSERT OR IGNORE INTO genres (slug, name) VALUES (?, ?)');
  for (const name of GENRES) insert.run(slugify(name), name);

  if (process.env.SEED_DEMO_USERS === 'true') {
    const demo = db.prepare('INSERT OR IGNORE INTO users (email, password_hash, display_name, role) VALUES (?, ?, ?, ?)');
    demo.run('admin@evilnovel.local', hashPassword('admin123'), 'Equipe Evil Novel', 'admin');
    demo.run('leitor@evilnovel.local', hashPassword('leitor123'), 'Leitor Demo', 'reader');
  }

  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');
  if (email && password.length >= 12 && !db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
    db.prepare('INSERT OR IGNORE INTO users (email, password_hash, display_name, role) VALUES (?, ?, ?, ?)')
      .run(email, hashPassword(password), 'Administração', 'admin');
  }

  return { genres: db.prepare('SELECT COUNT(*) AS count FROM genres').get().count };
}

module.exports = { ensureBaseData, GENRES };
