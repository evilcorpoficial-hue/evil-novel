'use strict';
/**
 * Layista — autenticação: hash de senha com scrypt (node:crypto) e
 * sessão via cookie assinado com HMAC-SHA256 (sem dependências externas).
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const runtime = require('./runtime');
const { db, now } = require('./db');

const DATA_DIR = runtime.isWorker() ? '' : (process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, '..', 'data'));
const SECRET_FILE = runtime.isWorker() ? '' : path.join(DATA_DIR, '.secret');
let SECRET = String(process.env.SESSION_SECRET || '').trim();
if (runtime.isWorker()) {
  if (!SECRET) throw new Error('SESSION_SECRET é obrigatório no Worker (configure via secret do Cloudflare).');
} else {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!SECRET && fs.existsSync(SECRET_FILE)) {
    SECRET = fs.readFileSync(SECRET_FILE, 'utf8').trim();
  }
  if (!SECRET) {
    SECRET = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_FILE, SECRET);
  }
}

const COOKIE_NAME = 'layista_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 dias

/* ---------- senhas ---------- */

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

/* ---------- cookie de sessão ---------- */

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function verify(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const expected = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  const a = Buffer.from(mac || ''), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.uid || !payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch { return null; }
}

/* ---------- middleware ---------- */

function sessionMiddleware(req, res, next) {
  req.user = null;
  const cookies = parseCookies(req.headers.cookie || '');
  const payload = verify(cookies[COOKIE_NAME]);
  if (payload) {
    const row = db.prepare('SELECT id, email, display_name, role FROM users WHERE id = ?').get(payload.uid);
    if (row) req.user = row;
  }
  res.locals.user = req.user || null;
  next();
}

function parseCookies(header) {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i === -1) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function setSessionCookie(res, userId) {
  const token = sign({ uid: userId, exp: Date.now() + SESSION_TTL_MS });
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure}`);
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
}

function requireAuth(req, res, next) {
  if (!req.user) {
    if (req.accepts(['html', 'json']) === 'json' || req.xhr) {
      return res.status(401).json({ error: 'Faça login para continuar.' });
    }
    return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
  }
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
    if (!roles.includes(req.user.role)) return res.status(403).render('error', { title: 'Acesso negado', message: 'Você não tem permissão para acessar esta área.' });
    next();
  };
}

module.exports = {
  hashPassword, verifyPassword,
  sessionMiddleware, setSessionCookie, clearSessionCookie,
  requireAuth, requireRole,
};
