'use strict';
/**
 * Evil Novel — servidor da plataforma de hospedagem e leitura de novels.
 *
 * Arquitetura SSR (Express + EJS) + endpoints AJAX sob /ajax, espelhando o
 * modelo observado no site de referência:
 *   /ajax/search         (~ search-novel — busca instantânea do header)
 *   /ajax/hot-novels     (~ hot-novels — grade "Hot" filtrada por gênero)
 *   /ajax/latest-novels  (~ latest-novels — grade "Latest" filtrada por gênero)
 *   /ajax/chapter-archive(~ chapter-archive — lista completa de capítulos)
 *   /ajax/rate           (~ rate-novel)
 *   /ajax/bookmark       (~ add-bookmark / remove-bookmark)
 *   /ajax/history        (~ getHistorys — progresso de leitura)
 *   /ajax/report         (~ report-chapter)
 *   /ajax/presence       (~ active-presence — leitores ativos)
 *   /ajax/csrf-token     (emissão de token; aqui não usamos CSRF stateful)
 */
const express = require('express');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const runtime = require('./lib/runtime');
const { clientIp, requestProtocol } = require('./lib/client-ip');
const uploads = require('./lib/uploads');
const altCover = require('./lib/alt-cover');

const config = require('./lib/config');
const { discovery: logDiscovery, tailDiscovery } = require('./lib/logger');
const prefs = require('./lib/prefs');
const discovery = require('./lib/discovery');
const ai = require('./lib/ai-provider');
const catalog = require('./lib/catalog-provider');
const access = require('./lib/access-signals');

const WORK_TYPES = discovery.WORK_TYPES || ['Novel', 'Light Novel', 'Web Novel', 'Original', 'Manga', 'Manhwa', 'Manhua', 'Fanfic', 'Comic'];

const {
  db, now, slugify, uniqueSlug, genresOfNovel, setNovelGenres, novelStats,
  latestChapter, firstPublishedChapter, cardRows, NOVEL_CARD_FIELDS,
  getGenreBySlug, allGenres,
} = require('./lib/db');
const {
  hashPassword, verifyPassword, sessionMiddleware,
  setSessionCookie, clearSessionCookie, requireAuth, requireRole,
} = require('./lib/auth');
const { ensureBaseData } = require('./lib/bootstrap');
ensureBaseData();

const app = express();
const PORT = process.env.PORT || config.port || 3000;
const site = config.site;

/* No Worker as views vêm pré-compiladas (sem fs/eval/new Function). */
if (runtime.isWorker()) {
  const workerViews = require('./lib/worker-views');
  app.render = function renderCompiled(name, options, callback) {
    if (typeof options === 'function') { callback = options; options = {}; }
    const opts = { ...this.locals, ...((options && options._locals) || {}), ...(options || {}) };
    let html;
    try { html = workerViews.renderTemplate(name, opts); }
    catch (error) { if (callback) return callback(error); throw error; }
    if (callback) return callback(null, html);
    return html;
  };
}

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  next();
});
app.use((req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  if (req.get('sec-fetch-site') === 'cross-site') return res.status(403).json({ error: 'Origem da requisição não permitida.' });
  const origin = req.get('origin');
  if (origin) {
    try { if (new URL(origin).host !== req.get('host')) return res.status(403).json({ error: 'Origem da requisição não permitida.' }); }
    catch { return res.status(403).json({ error: 'Origem inválida.' }); }
  }
  next();
});

app.set('view engine', 'ejs');
app.set('views', runtime.isWorker() ? '' : path.join(__dirname, 'views'));
app.use(express.urlencoded({ extended: true, limit: '12mb' }));
app.use(express.json({ limit: '12mb' }));
if (!runtime.isWorker()) app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));
app.use(sessionMiddleware);

/* Uploads (capas enviadas como dataURL pelo cliente) */
const UPLOAD_DIR = runtime.isWorker() ? '' : path.join(__dirname, 'public', 'uploads');
if (!runtime.isWorker()) {
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '1d' }));
} else {
  app.get('/uploads/:file', (req, res, next) => {
    const file = String(req.params.file || '');
    if (!/^cover-\d+-\d+\.(?:png|jpe?g|webp|gif)$/.test(file)) return next();
    const item = uploads.readUpload(file);
    if (!item) return res.status(404).end();
    res.setHeader('Content-Type', item.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(item.buffer);
  });
}

/* Capas alternativas geradas localmente para obras sem capa da API. */
app.get('/covers/alt/:file', (req, res) => {
  const file = String(req.params.file || '');
  if (!/^[A-Za-z0-9_-]+\.svg$/.test(file)) return res.status(404).end();
  const slug = file.slice(0, -4);
  const row = db.prepare('SELECT slug, title, author_name, type, is_adult FROM novels WHERE slug = ?').get(slug);
  if (!row) return res.status(404).end();
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=604800');
  res.send(altCover.renderAltCover(row));
});

/* Presença de leitores (em memória, TTL 90s) — ~ active-presence */
const presence = new Map(); // novelId -> Map(clientKey, ts)
function presenceCount(novelId) {
  const set = presence.get(novelId);
  if (!set) return 0;
  const cutoff = Date.now() - 90_000;
  for (const [key, ts] of set) if (ts < cutoff) set.delete(key);
  if (!set.size) { presence.delete(novelId); return 0; }
  return set.size;
}
if (!runtime.isWorker()) {
  setInterval(() => {
    const cutoff = Date.now() - 90_000;
    for (const [k, set] of presence) {
      for (const [key, ts] of set) if (ts < cutoff) set.delete(key);
      if (!set.size) presence.delete(k);
    }
  }, 30_000).unref();
}

/* --------------------------- locals globais --------------------------- */

app.use((req, res, next) => {
  res.locals.path = req.path;
  res.locals.query = req.query;
  res.locals.allGenres = allGenres.all();
  res.locals.workTypes = WORK_TYPES;
  res.locals.site = site;
  res.locals.helpers = {
    esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    fmt: n => new Intl.NumberFormat('pt-BR').format(n ?? 0),
    safeUrl: value => {
      const raw = String(value || '').trim();
      if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
      try { const url = new URL(raw); return ['https:', 'http:'].includes(url.protocol) ? url.href : ''; }
      catch { return ''; }
    },
    timeAgo: iso => {
      if (!iso) return '';
      const d = new Date(iso.replace(' ', 'T') + 'Z').getTime() || 0;
      const s = Math.max(1, (Date.now() - d) / 1000);
      if (s < 60) return 'agora';
      if (s < 3600) return `${Math.floor(s / 60)} min`;
      if (s < 86400) return `${Math.floor(s / 3600)} h`;
      if (s < 2592000) return `${Math.floor(s / 86400)} d`;
      return new Date(d).toLocaleDateString('pt-BR');
    },
    altCover: slug => `/covers/alt/${encodeURIComponent(String(slug || 'obra'))}.svg`,
  };
  next();
});

/* Wrapper de layout: renderiza a view e embala em views/layout.ejs
   (EJS puro não tem layout automático; fragments passam layout: false). */
app.use((req, res, next) => {
  const orig = res.render.bind(res);
  res.render = (view, locals, cb) => {
    const l = locals || {};
    orig(view, l, (err, html) => {
      if (err) return cb ? cb(err) : next(err);
      // fragmentos AJAX e views explícitas sem layout vão direto
      if (l.layout === false || res.locals.layout === false) {
        return cb ? cb(null, html) : res.send(html);
      }
      orig('layout', { ...res.locals, ...l, body: html }, (err2, full) => {
        if (err2) return cb ? cb(err2) : next(err2);
        if (cb) return cb(null, full);
        res.send(full);
      });
    });
  };
  next();
});

const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const safeNext = value => {
  const next = String(value || '');
  return next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : '/';
};

function parseTypeList(raw) {
  const list = [].concat(raw || []).flatMap(value => String(value).split(','))
    .map(value => value.trim()).filter(Boolean);
  const types = [...new Set(list.filter(type => WORK_TYPES.includes(type)))];
  const invalid = list.filter(type => !WORK_TYPES.includes(type));
  return { types, invalid };
}

function parseSourceList(raw) {
  const list = [].concat(raw || []).flatMap(value => String(value).split(','))
    .map(value => value.trim().toLowerCase()).filter(Boolean);
  const sources = [...new Set(list.filter(source => catalog.ALL_SOURCES.includes(source)))];
  const invalid = list.filter(source => !catalog.ALL_SOURCES.includes(source));
  return { sources, invalid };
}

/* Filtro de conteúdo adulto da interface: '' (todos), 'clean' (sem +18) ou 'only' (somente +18). */
function parseAdultFilter(raw) {
  const value = String(raw || '').trim().toLowerCase();
  if (['only', '1', 'true', 'somente'].includes(value)) {
    return { adult: 'only', adultOnly: true, includeAdult: true };
  }
  if (['clean', 'exclude', '0', 'false', 'sem'].includes(value)) {
    return { adult: 'clean', adultOnly: false, includeAdult: false };
  }
  return { adult: '', adultOnly: false, includeAdult: true };
}

function rateLimit({ windowMs = 5 * 60 * 1000, max = 60 } = {}) {
  const hits = new Map();
  if (!runtime.isWorker()) {
    setInterval(() => {
      const cutoff = Date.now() - windowMs;
      for (const [key, values] of hits) {
        const active = values.filter(time => time > cutoff);
        if (active.length) hits.set(key, active); else hits.delete(key);
      }
    }, windowMs).unref();
  }
  return (req, res, next) => {
    const key = clientIp(req) || 'unknown';
    const values = (hits.get(key) || []).filter(time => time > Date.now() - windowMs);
    if (values.length >= max) return res.status(429).json({ error: 'Muitas consultas. Aguarde alguns minutos e tente novamente.' });
    values.push(Date.now());
    hits.set(key, values);
    next();
  };
}
const catalogRateLimit = rateLimit({ max: 45 });
const authRateLimit = rateLimit({ max: 20 });

/* ----------------------------- home ----------------------------- */

/* Prioridade editorial da home: obras asiáticas primeiro, depois novels e fanfics. */
const HOME_ASIAN_TYPES = ['Manhwa', 'Manhua', 'Manga', 'Light Novel', 'Web Novel'];
const HOME_TYPE_ORDER = `CASE n.type
  WHEN 'Manhwa' THEN 1
  WHEN 'Manhua' THEN 2
  WHEN 'Manga' THEN 3
  WHEN 'Light Novel' THEN 4
  WHEN 'Web Novel' THEN 5
  WHEN 'Novel' THEN 6
  WHEN 'Fanfic' THEN 7
  WHEN 'Comic' THEN 8
  ELSE 9 END`;
const HOME_COVER_FIRST = "CASE WHEN n.cover_url IS NOT NULL AND n.cover_url != '' THEN 0 ELSE 1 END";

app.get('/', wrap((req, res) => {
  const asianWorks = cardRows(db.prepare(`
    SELECT ${NOVEL_CARD_FIELDS} FROM novels n
    WHERE n.published = 1 AND n.type IN ('Manhwa', 'Manhua', 'Manga', 'Light Novel', 'Web Novel')
    ORDER BY ${HOME_COVER_FIRST}, ${HOME_TYPE_ORDER}, n.source_downloads DESC, n.views DESC, n.id ASC
    LIMIT 18`).all());

  const novelsHome = cardRows(db.prepare(`
    SELECT ${NOVEL_CARD_FIELDS} FROM novels n
    WHERE n.published = 1 AND n.type IN ('Novel', 'Original')
    ORDER BY ${HOME_COVER_FIRST}, n.source_downloads DESC, n.views DESC, n.id ASC
    LIMIT 12`).all());

  const fanficsHome = cardRows(db.prepare(`
    SELECT ${NOVEL_CARD_FIELDS} FROM novels n
    WHERE n.published = 1 AND n.type = 'Fanfic'
    ORDER BY ${HOME_COVER_FIRST}, ${HOME_TYPE_ORDER}, n.source_downloads DESC, n.views DESC, n.id ASC
    LIMIT 12`).all());

  const heroPool = cardRows(db.prepare(`
    SELECT ${NOVEL_CARD_FIELDS} FROM novels n
    WHERE n.published = 1
    ORDER BY n.is_adult ASC, ${HOME_COVER_FIRST}, ${HOME_TYPE_ORDER}, n.source_downloads DESC, n.views DESC, n.id ASC
    LIMIT 1`).all());
  const hero = heroPool[0] || null;

  const hot = cardRows(db.prepare(`
    SELECT ${NOVEL_CARD_FIELDS} FROM novels n
    WHERE n.published = 1 ORDER BY n.source_downloads DESC, n.views DESC, n.id ASC LIMIT 10`).all());

  const latest = cardRows(db.prepare(`
    SELECT ${NOVEL_CARD_FIELDS}, MAX(ch.published_at) AS last_pub
    FROM novels n LEFT JOIN chapters ch ON ch.novel_id = n.id AND ch.status = 'published'
    WHERE n.published = 1
    GROUP BY n.id ORDER BY last_pub DESC NULLS LAST, n.updated_at DESC LIMIT 12`).all());

  const completed = cardRows(db.prepare(`
    SELECT ${NOVEL_CARD_FIELDS} FROM novels n
    WHERE n.published = 1 AND n.status = 'Completed'
    ORDER BY n.views DESC LIMIT 6`).all());

  // Chegadas recentes: obras trazidas pela API de descoberta (últimos 7 dias)
  const recentArrivals = cardRows(db.prepare(`
    SELECT ${NOVEL_CARD_FIELDS} FROM novels n
    WHERE n.published = 1 AND n.source = 'api' AND n.discovered_at >= datetime('now', '-7 days')
    ORDER BY n.discovered_at DESC LIMIT 12`).all());

  // Para você: recomendações algorítmicas por perfil (login exigido)
  let forYou = [];
  if (req.user) {
    const profile = prefs.computeProfile(req.user.id);
    forYou = cardRows(prefs.recommendFor(profile, 12));
  }

  // Continue lendo (usuário autenticado) — ~ home-continue-reading
  let continueReading = [];
  if (req.user) {
    continueReading = db.prepare(`
      SELECT n.slug, n.title, n.cover_url, ch.number AS chapter_number, ch.title AS chapter_title, h.updated_at
      FROM history h
      JOIN novels n ON n.id = h.novel_id
      JOIN chapters ch ON ch.id = h.chapter_id
      WHERE h.user_id = ? AND n.published = 1
      ORDER BY h.updated_at DESC LIMIT 6`).all(req.user.id);
  }

  // Obras baixadas ativas (hospedadas no servidor até concluir)
  let myDownloads = [];
  if (req.user) {
    myDownloads = db.prepare(`
      SELECT n.id, n.slug, n.title, n.cover_url, d.size_bytes, d.files
      FROM downloads d JOIN novels n ON n.id = d.novel_id
      WHERE d.user_id = ? ORDER BY d.created_at DESC`).all(req.user.id);
  }

  const catalogStats = {
    works: db.prepare('SELECT COUNT(*) AS count FROM novels WHERE published = 1').get().count,
    authors: db.prepare("SELECT COUNT(DISTINCT author_name) AS count FROM novels WHERE published = 1 AND author_name != ''").get().count,
    chapters: db.prepare("SELECT COUNT(*) AS count FROM chapters WHERE status = 'published'").get().count,
  };
  res.render('home', { title: `${site.name} — histórias reais para ler sem pausa`, hero, asianWorks, novelsHome, fanficsHome, hot, latest, completed, continueReading, recentArrivals, forYou, myDownloads, catalogStats, catalogProvider: catalog.PROVIDER_NAME });
}));

/* --------------------- AJAX: grades filtráveis --------------------- */

function browseCards({ sort = 'updates', genre = 'all', type = '', adult = '', limit = 12, offset = 0 } = {}) {
  let sql = `SELECT ${NOVEL_CARD_FIELDS} FROM novels n`;
  const params = [];
  if (genre !== 'all') {
    sql += ' JOIN novel_genres ng ON ng.novel_id = n.id JOIN genres g ON g.id = ng.genre_id AND g.slug = ?';
    params.push(genre);
  }
  sql += ' WHERE n.published = 1';
  if (type && WORK_TYPES.includes(type)) {
    sql += ' AND n.type = ?';
    params.push(type);
  }
  if (adult === 'only') sql += ' AND n.is_adult = 1';
  else if (adult === 'clean') sql += ' AND n.is_adult = 0';
  if (sort === 'hot') sql += ' ORDER BY n.source_downloads DESC, n.views DESC, n.id ASC';
  else if (sort === 'popular') sql += ' ORDER BY n.source_downloads DESC, n.views DESC, n.updated_at DESC';
  else if (sort === 'complete') sql += " AND n.status = 'Completed' ORDER BY n.views DESC, n.updated_at DESC";
  else sql += ' ORDER BY n.updated_at DESC, n.id DESC';
  sql += ' LIMIT ? OFFSET ?';
  params.push(limit, offset);
  return cardRows(db.prepare(sql).all(...params));
}

app.get('/ajax/hot-novels', wrap((req, res) => {
  const adult = parseAdultFilter(req.query.adult).adult;
  const rows = browseCards({ sort: 'hot', genre: req.query.genre || 'all', type: req.query.type || '', adult, limit: 10 });
  res.render('partials/card-grid', { novels: rows, layout: false });
}));

app.get('/ajax/latest-novels', wrap((req, res) => {
  const adult = parseAdultFilter(req.query.adult).adult;
  const rows = browseCards({ sort: 'updates', genre: req.query.genre || 'all', type: req.query.type || '', adult, limit: 12 });
  res.render('partials/card-grid', { novels: rows, layout: false });
}));

/* ------------------------- listagens ------------------------- */

const SORT_TITLES = {
  updates: 'Últimas atualizações',
  hot: 'Novels em alta',
  complete: 'Novels completas',
  popular: 'Mais populares',
};

app.get('/sort/:sort', wrap((req, res) => {
  const sort = SORT_TITLES[req.params.sort] ? req.params.sort : 'updates';
  const genre = req.query.genre || 'all';
  const type = WORK_TYPES.includes(req.query.type) ? req.query.type : '';
  const { adult } = parseAdultFilter(req.query.adult);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const per = 24;

  let countSql = 'SELECT COUNT(*) AS c FROM novels n';
  const countParams = [];
  if (genre !== 'all') {
    countSql += ' JOIN novel_genres ng ON ng.novel_id = n.id JOIN genres g ON g.id = ng.genre_id AND g.slug = ?';
    countParams.push(genre);
  }
  countSql += ' WHERE n.published = 1';
  if (type) { countSql += ' AND n.type = ?'; countParams.push(type); }
  if (adult === 'only') countSql += ' AND n.is_adult = 1';
  else if (adult === 'clean') countSql += ' AND n.is_adult = 0';
  if (sort === 'complete') countSql += " AND n.status = 'Completed'";
  const total = db.prepare(countSql).get(...countParams).c;

  const novels = browseCards({ sort, genre, type, adult, limit: per, offset: (page - 1) * per });
  const pages = Math.max(1, Math.ceil(total / per));

  res.render('browse', {
    title: `${SORT_TITLES[sort]} — ${site.name}`,
    sort, genre, type, adult, novels, page, pages, total, basePath: `/sort/${sort}`,
    heading: SORT_TITLES[sort],
  });
}));

app.get('/genres/:slug', wrap((req, res) => {
  const genre = getGenreBySlug.get(req.params.slug);
  if (!genre) return res.status(404).render('error', { title: 'Gênero não encontrado', message: 'Este gênero não existe.' });
  const sort = ['updates', 'hot', 'complete', 'popular'].includes(req.query.sort) ? req.query.sort : 'updates';
  const type = WORK_TYPES.includes(req.query.type) ? req.query.type : '';
  const { adult } = parseAdultFilter(req.query.adult);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const per = 24;
  const adultSql = adult === 'only' ? ' AND n.is_adult = 1' : adult === 'clean' ? ' AND n.is_adult = 0' : '';
  const total = db.prepare(`
    SELECT COUNT(*) AS c FROM novels n
    JOIN novel_genres ng ON ng.novel_id = n.id
    WHERE ng.genre_id = ? AND n.published = 1${type ? ' AND n.type = ?' : ''}${adultSql}`)
    .get(...(type ? [genre.id, type] : [genre.id])).c;
  const novels = browseCards({ sort, genre: genre.slug, type, adult, limit: per, offset: (page - 1) * per });
  res.render('browse', {
    title: `Novels de ${genre.name} — ${site.name}`,
    sort, genre: genre.slug, type, adult, novels, page, pages: Math.max(1, Math.ceil(total / per)),
    total, basePath: `/genres/${genre.slug}`, heading: `Gênero: ${genre.name}`,
  });
}));

/* --------------------------- busca --------------------------- */

app.get('/search', catalogRateLimit, wrap(async (req, res) => {
  const keyword = String(req.query.keyword || '').trim().slice(0, 180);
  const type = WORK_TYPES.includes(req.query.type) ? req.query.type : '';
  const { adult, adultOnly, includeAdult } = parseAdultFilter(req.query.adult);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const per = 24;
  let novels = [], total = 0, discoveryError = null, imported = 0;
  if (keyword.length >= 2) access.recordSearch({ query: keyword, userKey: access.userKeyFor(req) });
  const findLocal = () => {
    if (!keyword) return;
    const like = `%${keyword}%`;
    const adultSql = adult === 'only' ? ' AND n.is_adult = 1' : adult === 'clean' ? ' AND n.is_adult = 0' : '';
    const filters = [];
    const filterParams = [];
    if (type) { filters.push(' AND n.type = ?'); filterParams.push(type); }
    if (adultSql) filters.push(adultSql);
    const filterSql = filters.join('');
    total = db.prepare(`SELECT COUNT(*) AS c FROM novels n
      WHERE n.published = 1 AND (n.title LIKE ? OR n.alt_title LIKE ? OR n.author_name LIKE ?)${filterSql}`)
      .get(...[like, like, like, ...filterParams]).c;
    novels = cardRows(db.prepare(`SELECT ${NOVEL_CARD_FIELDS} FROM novels n
      WHERE n.published = 1 AND (n.title LIKE ? OR n.alt_title LIKE ? OR n.author_name LIKE ?)${filterSql}
      ORDER BY n.source_downloads DESC, n.views DESC LIMIT ? OFFSET ?`)
      .all(...[like, like, like, ...filterParams, per, (page - 1) * per]));
  };
  findLocal();
  if (keyword.length >= 2 && (req.query.discover === '1' || total === 0)) {
    const result = await discovery.searchAndImport(keyword, 18, {
      types: type ? [type] : [], includeAdult, adultOnly,
    });
    if (result.ok) { imported = result.added; findLocal(); }
    else if (!total) discoveryError = 'A fonte externa não respondeu agora. Tente novamente ou consulte outro título.';
  }
  res.render('browse', {
    title: `Resultados para "${keyword}" — ${site.name}`,
    sort: 'search', genre: 'all', type, adult, novels, page, pages: Math.max(1, Math.ceil(total / per)),
    total, basePath: '/search', heading: keyword ? `Resultados para "${keyword}"` : 'Buscar no acervo',
    keyword, discoveryError, imported,
  });
}));

/* Busca instantânea do header — ~ search-novel (retorna fragmento HTML) */
app.get('/ajax/search', wrap((req, res) => {
  const keyword = String(req.query.keyword || '').trim();
  if (keyword.length < 2) return res.send('');
  access.recordSearch({ query: keyword, userKey: access.userKeyFor(req) });
  const rows = db.prepare(`
    SELECT slug, title, author_name, cover_url, status, type, is_adult FROM novels
    WHERE published = 1 AND (title LIKE ? OR alt_title LIKE ?)
    ORDER BY source_downloads DESC, views DESC LIMIT 6`).all(`%${keyword}%`, `%${keyword}%`);
  res.render('partials/search-results', { rows, keyword, layout: false });
}));

/* ------------------------ página da obra ------------------------ */

app.get('/book/:slug', wrap(async (req, res) => {
  const novel = db.prepare('SELECT * FROM novels WHERE slug = ?').get(req.params.slug);
  const canPreview = req.user && (req.user.role === 'admin' || novel && novel.owner_id === req.user.id);
  if (!novel || (!novel.published && !canPreview)) {
    return res.status(404).render('error', { title: 'Obra não encontrada', message: 'Esta obra não existe ou foi removida.' });
  }

  if (!novel.description && /^(gutenberg|openlibrary|anilist|mangadex|wattpad|squidgeworld|portkey|mediaminer|novelping):/.test(String(novel.source_id || ''))) {
    try {
      const details = await catalog.getWorkDetails(novel.source_id);
      if (details.ok && details.description) {
        novel.description = details.description;
        db.prepare('UPDATE novels SET description = ? WHERE id = ?').run(details.description, novel.id);
      }
    } catch { /* fonte fora do ar: a ficha segue com os metadados locais */ }
  }

  access.recordAccess({ novelId: novel.id, sourceId: novel.source_id || null, kind: 'view', userKey: access.userKeyFor(req) });
  db.prepare('UPDATE novels SET views = views + 1 WHERE id = ?').run(novel.id);
  novel.views += 1;

  const stats = novelStats(novel.id);
  const genres = genresOfNovel(novel.id);
  const first = firstPublishedChapter(novel.id);
  const last = latestChapter(novel.id);

  // Primeiros capítulos (grade) + total; lista completa via /ajax/chapter-archive
  const firstChapters = db.prepare(`
    SELECT id, number, title FROM chapters
    WHERE novel_id = ? AND status = 'published'
    ORDER BY number ASC LIMIT 20`).all(novel.id);

  const related = cardRows(db.prepare(`
    SELECT DISTINCT ${NOVEL_CARD_FIELDS} FROM novels n
    JOIN novel_genres ng ON ng.novel_id = n.id
    WHERE n.published = 1 AND n.id != ? AND ng.genre_id IN
      (SELECT genre_id FROM novel_genres WHERE novel_id = ?)
    ORDER BY n.views DESC LIMIT 6`).all(novel.id, novel.id));

  const byAuthor = cardRows(db.prepare(`
    SELECT ${NOVEL_CARD_FIELDS} FROM novels n
    WHERE n.published = 1 AND n.id != ? AND LOWER(n.author_name) = LOWER(?)
    ORDER BY n.views DESC LIMIT 6`).all(novel.id, novel.author_name));

  let bookmarked = false, myRating = 0, myDownload = null;
  if (req.user) {
    bookmarked = !!db.prepare('SELECT 1 AS x FROM bookmarks WHERE user_id = ? AND novel_id = ?').get(req.user.id, novel.id);
    const r = db.prepare('SELECT value FROM ratings WHERE user_id = ? AND novel_id = ?').get(req.user.id, novel.id);
    myRating = r ? r.value : 0;
    myDownload = db.prepare('SELECT * FROM downloads WHERE user_id = ? AND novel_id = ?').get(req.user.id, novel.id) || null;
  }

  const readersNow = presenceCount(novel.id);
  const shareAbsoluteUrl = `${site.publicUrl || `${requestProtocol(req)}://${req.get('host')}`}/book/${novel.slug}`;

  res.render('book', {
    title: `${novel.title} — ${site.name}`,
    novel, stats, genres, first, last, firstChapters, related, byAuthor,
    bookmarked, myRating, readersNow, commentsTotal: stats.commentCount, myDownload, shareAbsoluteUrl,
  });
}));

/* Arquivo completo de capítulos (fragmento) — ~ chapter-archive */
app.get('/ajax/chapter-archive/:novelId', wrap((req, res) => {
  const novel = db.prepare('SELECT id FROM novels WHERE slug = ? OR id = ?').get(req.params.novelId, req.params.novelId);
  if (!novel) return res.status(404).send('');
  const order = req.query.order === 'desc' ? 'DESC' : 'ASC';
  const chapters = db.prepare(`
    SELECT id, number, title FROM chapters
    WHERE novel_id = ? AND status = 'published'
    ORDER BY number ${order}`).all(novel.id);
  res.render('partials/chapter-archive', { chapters, novelSlug: req.params.novelId, layout: false });
}));

/* -------------------------- leitor -------------------------- */

app.get('/book/:slug/chapter-:num', wrap(async (req, res) => {
  const novel = db.prepare('SELECT * FROM novels WHERE slug = ?').get(req.params.slug);
  const canPreview = req.user && (req.user.role === 'admin' || novel && novel.owner_id === req.user.id);
  if (!novel || (!novel.published && !canPreview)) {
    return res.status(404).render('error', { title: 'Obra não encontrada', message: 'Esta obra não existe ou foi removida.' });
  }

  const num = parseFloat(req.params.num);
  let chapter = db.prepare(`
    SELECT * FROM chapters WHERE novel_id = ? AND number = ? AND status = 'published'`).get(novel.id, num);
  if (!chapter && num === 1 && String(novel.source_id || '').startsWith('gutenberg:')) {
    const loaded = await discovery.ensureChapters(novel.id);
    if (loaded.ok) chapter = db.prepare(`SELECT * FROM chapters WHERE novel_id = ? AND number = 1 AND status = 'published'`).get(novel.id);
    if (!loaded.ok) return res.status(503).render('error', { title: 'Texto temporariamente indisponível', message: 'Não foi possível carregar o texto da fonte oficial. Tente novamente em instantes.' });
  }
  if (!chapter) return res.status(404).render('error', { title: 'Capítulo não encontrado', message: 'Este capítulo não existe ou ainda não foi publicado.' });

  db.prepare("UPDATE chapters SET views = views + 1 WHERE id = ?").run(chapter.id);
  access.recordAccess({ novelId: novel.id, sourceId: novel.source_id || null, kind: 'read', userKey: access.userKeyFor(req) });

  const prev = db.prepare(`
    SELECT number FROM chapters WHERE novel_id = ? AND number < ? AND status = 'published'
    ORDER BY number DESC LIMIT 1`).get(novel.id, chapter.number);
  const next = db.prepare(`
    SELECT number FROM chapters WHERE novel_id = ? AND number > ? AND status = 'published'
    ORDER BY number ASC LIMIT 1`).get(novel.id, chapter.number);

  // progresso de leitura — ~ getHistorys
  if (req.user) {
    db.prepare(`
      INSERT INTO history (user_id, novel_id, chapter_id, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT (user_id, novel_id) DO UPDATE SET chapter_id = excluded.chapter_id, updated_at = excluded.updated_at`)
      .run(req.user.id, novel.id, chapter.id, now());
    db.prepare('UPDATE downloads SET last_chapter = ? WHERE user_id = ? AND novel_id = ?').run(chapter.number, req.user.id, novel.id);
  }

  // Downloads são concluídos somente por ação explícita do usuário.
  const downloadJustFinished = false;

  const chapterList = db.prepare(`
    SELECT number, title FROM chapters WHERE novel_id = ? AND status = 'published'
    ORDER BY number DESC`).all(novel.id);

  const readersNow = presenceCount(novel.id);

  res.render('chapter', {
    title: `${novel.title} — Capítulo ${chapter.number}: ${chapter.title} — ${site.name}`,
    novel, chapter, prev, next, chapterList, readersNow, downloadJustFinished,
  });
}));

/* --------------------------- autor --------------------------- */

app.get('/author/:name', wrap((req, res) => {
  const name = req.params.name;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const per = 24;
  const total = db.prepare('SELECT COUNT(*) AS c FROM novels WHERE published = 1 AND LOWER(author_name) = LOWER(?)').get(name).c;
  const novels = cardRows(db.prepare(`
    SELECT ${NOVEL_CARD_FIELDS} FROM novels n
    WHERE n.published = 1 AND LOWER(n.author_name) = LOWER(?)
    ORDER BY n.views DESC LIMIT ? OFFSET ?`).all(name, per, (page - 1) * per));
  res.render('author', {
    title: `Obras de ${name} — ${site.name}`,
    author: name, novels, page, pages: Math.max(1, Math.ceil(total / per)), total,
  });
}));

/* =========================== AUTENTICAÇÃO =========================== */

app.get('/login', (req, res) => {
  res.render('login', { title: `Entrar — ${site.name}`, next: req.query.next || '', error: null });
});

app.post('/login', authRateLimit, wrap((req, res) => {
  const { email, password, next = '' } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').toLowerCase().trim());
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).render('login', { title: `Entrar — ${site.name}`, next, error: 'E-mail ou senha incorretos.' });
  }
  setSessionCookie(res, user.id);
  res.redirect(safeNext(next));
}));

app.get('/register', (req, res) => {
  res.render('register', { title: `Criar conta — ${site.name}`, next: req.query.next || '', error: null, values: {} });
});

app.post('/register', authRateLimit, wrap((req, res) => {
  const { email, password, display_name, role = 'reader', next = '' } = req.body;
  const values = { email, display_name };
  const fail = msg => res.status(400).render('register', { title: `Criar conta — ${site.name}`, next, error: msg, values });

  const cleanEmail = String(email || '').toLowerCase().trim();
  const cleanName = String(display_name || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) return fail('Informe um e-mail válido.');
  if (cleanName.length < 2 || cleanName.length > 40) return fail('O nome de exibição deve ter entre 2 e 40 caracteres.');
  if (String(password || '').length < 6) return fail('A senha deve ter pelo menos 6 caracteres.');
  if (!['reader', 'author'].includes(role)) return fail('Tipo de conta inválido.');

  if (db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail)) return fail('Já existe uma conta com este e-mail.');

  const info = db.prepare('INSERT INTO users (email, password_hash, display_name, role) VALUES (?, ?, ?, ?)')
    .run(cleanEmail, hashPassword(password), cleanName, role);
  setSessionCookie(res, Number(info.lastInsertRowid));
  const destination = next ? safeNext(next) : (role === 'author' ? '/dashboard' : '/');
  res.redirect(destination);
}));

app.post('/logout', (req, res) => {
  clearSessionCookie(res);
  res.redirect('/');
});

/* ====================== LEITOR: biblioteca/perfil ====================== */

app.get('/library', requireAuth, wrap((req, res) => {
  const tab = req.query.tab === 'history' ? 'history' : 'library';
  const bookmarks = cardRows(db.prepare(`
    SELECT ${NOVEL_CARD_FIELDS}, b.created_at AS saved_at FROM bookmarks b
    JOIN novels n ON n.id = b.novel_id
    WHERE b.user_id = ? AND n.published = 1
    ORDER BY b.created_at DESC`).all(req.user.id));
  const history = db.prepare(`
    SELECT n.slug, n.title, n.cover_url, n.status, n.type, n.author_name,
           ch.number AS chapter_number, ch.title AS chapter_title, h.updated_at
    FROM history h
    JOIN novels n ON n.id = h.novel_id
    JOIN chapters ch ON ch.id = h.chapter_id
    WHERE h.user_id = ? AND n.published = 1
    ORDER BY h.updated_at DESC LIMIT 100`).all(req.user.id);
  res.render('library', { title: `Minha biblioteca — ${site.name}`, tab, bookmarks, history });
}));

app.get('/profile', requireAuth, wrap((req, res) => {
  res.render('profile', { title: `Configurações — ${site.name}`, error: null, saved: req.query.saved === '1' });
}));

app.post('/profile', requireAuth, wrap((req, res) => {
  const { display_name, current_password, new_password } = req.body;
  const name = String(display_name || '').trim();
  if (name.length < 2 || name.length > 40) {
    return res.status(400).render('profile', { title: `Configurações — ${site.name}`, error: 'Nome inválido.', saved: false });
  }
  if (new_password) {
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
    if (!verifyPassword(current_password, row.password_hash)) {
      return res.status(400).render('profile', { title: `Configurações — ${site.name}`, error: 'Senha atual incorreta.', saved: false });
    }
    if (String(new_password).length < 6) {
      return res.status(400).render('profile', { title: `Configurações — ${site.name}`, error: 'A nova senha deve ter pelo menos 6 caracteres.', saved: false });
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(new_password), req.user.id);
  }
  db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(name, req.user.id);
  res.redirect('/profile?saved=1');
}));

/* ================== PREFERÊNCIAS DE DESCOBERTA ================== */

app.get('/preferences', requireAuth, wrap((req, res) => {
  const pref = prefs.getPreferences(req.user.id);
  const profile = prefs.computeProfile(req.user.id);
  res.render('preferences', { title: `Preferências — ${site.name}`, pref, profile, saved: req.query.saved === '1', error: null });
}));

app.post('/preferences', requireAuth, wrap((req, res) => {
  // aceita tanto múltiplos campos (form multi-select) quanto valores separados por vírgula
  const genres = [].concat(req.body.genres || [])
    .flatMap(v => String(v).split(','))
    .map(s => s.trim())
    .filter(Boolean)
    .slice(0, 30);
  const keywords = String(req.body.keywords || '').slice(0, 300);
  // Sem verificação de idade: +18 liberado por padrão; a preferência é apenas
  // um ajuste de recomendações do perfil (desligar = opt-out).
  const allowAdult = req.body.allow_adult === 'on';
  prefs.savePreferences(req.user.id, { genres, keywords, allowAdult });
  logDiscovery({ op: 'preferences', status: 'ok', user: req.user.id, genres: genres.length, allowAdult });
  res.redirect('/preferences?saved=1');
}));

/* ================== HOSPEDAGEM DE OBRAS BAIXADAS ================== */

const fmtBytes = n => {
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
  if (n >= 1024) return (n / 1024).toFixed(0) + ' KB';
  return n + ' B';
};

app.get('/downloads', requireAuth, wrap((req, res) => {
  const rows = db.prepare(`
    SELECT d.*, n.title, n.slug, n.cover_url, n.status AS novel_status,
      (SELECT COUNT(*) FROM chapters c WHERE c.novel_id = n.id AND c.status = 'published') AS total_chapters
    FROM downloads d JOIN novels n ON n.id = d.novel_id
    WHERE d.user_id = ? ORDER BY d.created_at DESC`).all(req.user.id);
  const totalSize = rows.reduce((s, r) => s + r.size_bytes, 0);
  res.render('downloads', { title: `Minhas leituras hospedadas — ${site.name}`, rows, totalSize, fmtBytes });
}));

/* Baixa a obra: cria a cópia hospedada (permanece até concluir a leitura) */
app.post('/ajax/download', requireAuth, wrap((req, res) => {
  const novel = db.prepare('SELECT * FROM novels WHERE id = ? AND published = 1').get(Number(req.body.novelId));
  if (!novel) return res.status(404).json({ error: 'Obra não encontrada.' });
  const r = discovery.createDownload(req.user.id, novel);
  if (!r.ok) return res.status(400).json({ error: r.error });
  access.recordAccess({ novelId: novel.id, sourceId: novel.source_id || null, kind: 'download', userKey: access.userKeyFor(req) });
  res.json({ ok: true, size: fmtBytes(r.size), files: r.files });
}));

/* Conclui a leitura: apaga a cópia hospedada (e a obra da API se ninguém mais usar) */
app.post('/ajax/download/finish', requireAuth, wrap((req, res) => {
  const novelId = Number(req.body.novelId);
  const active = db.prepare('SELECT 1 AS x FROM downloads WHERE user_id = ? AND novel_id = ?').get(req.user.id, novelId);
  if (!active) return res.status(404).json({ error: 'Você não tem esta obra hospedada.' });
  const r = discovery.finishDownload(req.user.id, novelId);
  res.json({ ok: true, pruned: r.pruned });
}));

/* Atualiza recomendações agora (rate-limit de 10 min por usuário) */
const lastUserSync = new Map();
app.post('/ajax/user-sync', requireAuth, wrap(async (req, res) => {
  const last = lastUserSync.get(req.user.id) || 0;
  if (Date.now() - last < 10 * 60 * 1000) {
    return res.status(429).json({ error: 'Aguarde alguns minutos antes de atualizar de novo.' });
  }
  lastUserSync.set(req.user.id, Date.now());
  const result = await discovery.syncForUser(req.user.id, { limit: 8 });
  if (!result.ok) return res.status(502).json({ error: 'A API do catálogo não respondeu. Tente novamente em instantes.' });
  res.json({ ok: true, added: result.added });
}));

/* ============================== AJAX ============================== */

/* Alternar biblioteca — ~ add-bookmark / remove-bookmark */
app.post('/ajax/bookmark', requireAuth, wrap((req, res) => {
  const novelId = Number(req.body.novelId);
  const novel = db.prepare('SELECT id, source_id FROM novels WHERE id = ? AND published = 1').get(novelId);
  if (!novel) return res.status(404).json({ error: 'Obra não encontrada.' });
  const exists = db.prepare('SELECT 1 AS x FROM bookmarks WHERE user_id = ? AND novel_id = ?').get(req.user.id, novelId);
  if (exists) {
    db.prepare('DELETE FROM bookmarks WHERE user_id = ? AND novel_id = ?').run(req.user.id, novelId);
    return res.json({ bookmarked: false });
  }
  db.prepare('INSERT INTO bookmarks (user_id, novel_id) VALUES (?, ?)').run(req.user.id, novelId);
  access.recordAccess({ novelId, sourceId: novel.source_id || null, kind: 'bookmark', userKey: access.userKeyFor(req) });
  res.json({ bookmarked: true });
}));

/* Avaliar obra (1–10) — ~ rate-novel */
app.post('/ajax/rate', requireAuth, wrap((req, res) => {
  const novelId = Number(req.body.novelId);
  const value = Math.round(Number(req.body.value));
  if (!db.prepare('SELECT id FROM novels WHERE id = ?').get(novelId)) return res.status(404).json({ error: 'Obra não encontrada.' });
  if (!(value >= 1 && value <= 10)) return res.status(400).json({ error: 'Nota deve ser de 1 a 10.' });
  db.prepare(`
    INSERT INTO ratings (user_id, novel_id, value) VALUES (?, ?, ?)
    ON CONFLICT (user_id, novel_id) DO UPDATE SET value = excluded.value`).run(req.user.id, novelId, value);
  const s = novelStats(novelId);
  res.json(s);
}));

/* Denunciar capítulo — ~ report-chapter */
app.post('/ajax/report', requireAuth, wrap((req, res) => {
  const chapterId = Number(req.body.chapterId);
  const reason = String(req.body.reason || '').trim();
  if (!reason) return res.status(400).json({ error: 'Informe o motivo.' });
  if (!db.prepare("SELECT id FROM chapters WHERE id = ? AND status = 'published'").get(chapterId)) {
    return res.status(404).json({ error: 'Capítulo não encontrado.' });
  }
  db.prepare('INSERT INTO reports (chapter_id, user_id, reason, detail) VALUES (?, ?, ?, ?)')
    .run(chapterId, req.user.id, reason, String(req.body.detail || '').trim());
  res.json({ ok: true });
}));

/* Presença de leitores — ~ active-presence */
app.post('/ajax/presence', wrap((req, res) => {
  const novelId = Number(req.body.novelId);
  if (!novelId) return res.json({ readers: 0 });
  const key = req.user ? `u${req.user.id}` : `a${clientIp(req)}`;
  if (!presence.has(novelId)) presence.set(novelId, new Map());
  presence.get(novelId).set(key, Date.now());
  res.json({ readers: presenceCount(novelId) });
}));

/* Progresso manual de leitura (fallback) — ~ getHistorys */
app.post('/ajax/history', requireAuth, wrap((req, res) => {
  const novelId = Number(req.body.novelId), chapterId = Number(req.body.chapterId);
  const ok = db.prepare("SELECT id FROM chapters WHERE id = ? AND novel_id = ? AND status = 'published'").get(chapterId, novelId);
  if (!ok) return res.status(404).json({ error: 'Capítulo inválido.' });
  db.prepare(`
    INSERT INTO history (user_id, novel_id, chapter_id, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (user_id, novel_id) DO UPDATE SET chapter_id = excluded.chapter_id, updated_at = excluded.updated_at`)
    .run(req.user.id, novelId, chapterId, now());
  const progress = db.prepare('SELECT number FROM chapters WHERE id = ?').get(chapterId);
  db.prepare('UPDATE downloads SET last_chapter = ? WHERE user_id = ? AND novel_id = ?').run(progress.number, req.user.id, novelId);
  res.json({ ok: true });
}));

/* ------------------------ comentários ------------------------ */

function fetchComments({ novelId, chapterId, sort, viewerId }) {
  const order = sort === 'oldest' ? 'c.created_at ASC, c.id ASC'
    : sort === 'most-liked' ? 'likes DESC, c.created_at DESC'
    : 'c.created_at DESC, c.id DESC';
  const where = chapterId ? 'c.chapter_id = ?' : 'c.novel_id = ? AND c.chapter_id IS NULL';
  const targetId = chapterId || novelId;
  return db.prepare(`
    SELECT c.id, c.parent_id, c.body, c.created_at, c.user_id, u.display_name, u.role,
      (SELECT COUNT(*) FROM comment_likes cl WHERE cl.comment_id = c.id) AS likes,
      (SELECT 1 FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = ?) AS liked_by_me
    FROM comments c JOIN users u ON u.id = c.user_id
    WHERE ${where} AND c.parent_id IS NULL
    ORDER BY ${order}`).all(viewerId || 0, targetId);
}

function fetchReplies(parentIds, viewerId) {
  if (!parentIds.length) return [];
  return db.prepare(`
    SELECT c.id, c.parent_id, c.body, c.created_at, c.user_id, u.display_name, u.role,
      (SELECT COUNT(*) FROM comment_likes cl WHERE cl.comment_id = c.id) AS likes,
      (SELECT 1 FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = ?) AS liked_by_me
    FROM comments c JOIN users u ON u.id = c.user_id
    WHERE c.parent_id IN (${parentIds.map(() => '?').join(',')})
    ORDER BY c.created_at ASC, c.id ASC`).all(viewerId || 0, ...parentIds);
}

app.get('/ajax/comments', wrap((req, res) => {
  const target = req.query.target === 'chapter' ? 'chapter' : 'novel';
  const id = Number(req.query.id);
  const sort = ['latest', 'most-liked', 'oldest'].includes(req.query.sort) ? req.query.sort : 'latest';
  if (!id) return res.status(400).json({ error: 'id obrigatório' });
  const novelId = target === 'novel' ? id : null;
  const chapterId = target === 'chapter' ? id : null;
  const top = fetchComments({ novelId, chapterId, sort, viewerId: req.user?.id });
  const replies = fetchReplies(top.map(c => c.id), req.user?.id);
  const total = top.length + replies.length;
  res.render('partials/comment-list', { comments: top, replies, total, sort, layout: false, viewer: req.user || null }, (err, html) => {
    if (err) return res.status(500).json({ error: 'Erro ao carregar comentários' });
    res.json({ html, total });
  });
}));

app.post('/ajax/comments', requireAuth, wrap((req, res) => {
  const target = req.body.target === 'chapter' ? 'chapter' : 'novel';
  const id = Number(req.body.id);
  const parentId = req.body.parentId ? Number(req.body.parentId) : null;
  const body = String(req.body.body || '').trim();
  if (!body) return res.status(400).json({ error: 'Comentário vazio.' });
  if (body.length > 10000) return res.status(400).json({ error: 'Comentário muito longo (máx. 10.000).' });

  let novelId = null, chapterId = null;
  if (target === 'novel') {
    const n = db.prepare("SELECT id FROM novels WHERE id = ? AND published = 1").get(id);
    if (!n) return res.status(404).json({ error: 'Obra não encontrada.' });
    novelId = n.id;
  } else {
    const c = db.prepare("SELECT id, novel_id FROM chapters WHERE id = ? AND status = 'published'").get(id);
    if (!c) return res.status(404).json({ error: 'Capítulo não encontrado.' });
    chapterId = c.id; novelId = c.novel_id;
  }
  if (parentId) {
    const p = chapterId
      ? db.prepare('SELECT id FROM comments WHERE id = ? AND chapter_id = ?').get(parentId, chapterId)
      : db.prepare('SELECT id FROM comments WHERE id = ? AND novel_id = ? AND chapter_id IS NULL').get(parentId, novelId);
    if (!p) return res.status(404).json({ error: 'Comentário original não encontrado.' });
  }
  const info = db.prepare('INSERT INTO comments (user_id, novel_id, chapter_id, parent_id, body) VALUES (?, ?, ?, ?, ?)')
    .run(req.user.id, novelId, chapterId, parentId, body);
  res.json({ ok: true, id: Number(info.lastInsertRowid) });
}));

app.post('/ajax/comments/:id/like', requireAuth, wrap((req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT id FROM comments WHERE id = ?').get(id)) return res.status(404).json({ error: 'Comentário não encontrado.' });
  const liked = db.prepare('SELECT 1 AS x FROM comment_likes WHERE comment_id = ? AND user_id = ?').get(id, req.user.id);
  if (liked) {
    db.prepare('DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?').run(id, req.user.id);
  } else {
    db.prepare('INSERT OR IGNORE INTO comment_likes (comment_id, user_id) VALUES (?, ?)').run(id, req.user.id);
  }
  const likes = db.prepare('SELECT COUNT(*) AS c FROM comment_likes WHERE comment_id = ?').get(id).c;
  res.json({ liked: !liked, likes });
}));

/* ==================== HOSPEDAGEM: painel do autor ==================== */

function ownNovel(req, id) {
  const novel = db.prepare('SELECT * FROM novels WHERE id = ?').get(Number(id));
  if (!novel) return null;
  if (req.user.role !== 'admin' && novel.owner_id !== req.user.id) return null;
  return novel;
}

app.get('/dashboard', requireRole('author', 'admin'), wrap((req, res) => {
  const works = cardRows(db.prepare(`
    SELECT ${NOVEL_CARD_FIELDS}, n.published FROM novels n
    WHERE n.owner_id = ? ORDER BY n.updated_at DESC`).all(req.user.id));
  const totals = {
    views: works.reduce((s, w) => s + w.views, 0),
    chapters: works.reduce((s, w) => s + w.chapterCount, 0),
  };
  res.render('dashboard/index', { title: `Painel do autor — ${site.name}`, works, totals });
}));

const NOVEL_FORM_FIELDS = ['title', 'alt_title', 'author_name', 'artist', 'description', 'cover_url', 'status', 'type', 'language'];

function readNovelForm(req) {
  const data = {};
  for (const f of NOVEL_FORM_FIELDS) data[f] = String(req.body[f] || '').trim();
  data.title = data.title || '';
  data.description = String(req.body.description || '').trim();
  data.type = WORK_TYPES.includes(data.type) ? data.type : 'Novel';
  data.is_adult = req.body.is_adult === 'on' || req.body.is_adult === '1' || req.body.is_adult === true ? 1 : 0;
  data.published = req.body.published === 'on' || req.body.published === '1' ? 1 : 0;
  const genreIds = [].concat(req.body.genres || []).map(Number).filter(Boolean);
  return { data, genreIds };
}

const saveCover = (req, novelId) => {
  const dataUrl = String(req.body.cover_data || '');
  const m = dataUrl.match(/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/s);
  if (!m) return null;
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 3 * 1024 * 1024) throw new Error('Capa muito grande (máx. 3 MB).');
  const file = `cover-${novelId}-${Date.now()}.${ext}`;
  uploads.writeCover(file, buf);
  return `/uploads/${file}`;
};

app.get('/dashboard/works/new', requireRole('author', 'admin'), (req, res) => {
  res.render('dashboard/work-form', {
    title: `Nova obra — ${site.name}`, novel: null, selectedGenres: [], error: null,
  });
});

app.post('/dashboard/works', requireRole('author', 'admin'), wrap((req, res) => {
  const { data, genreIds } = readNovelForm(req);
  const fail = msg => res.status(400).render('dashboard/work-form', {
    title: `Nova obra — ${site.name}`, novel: { ...data, id: null }, selectedGenres: genreIds, error: msg,
  });
  if (data.title.length < 2) return fail('Informe o título da obra.');
  if (!data.author_name) data.author_name = req.user.display_name;

  const slug = uniqueSlug('novels', slugify(data.title));
  const info = db.prepare(`
    INSERT INTO novels (slug, title, alt_title, author_name, artist, description, cover_url, status, type, language, is_adult, owner_id, published, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(slug, data.title, data.alt_title, data.author_name, data.artist, data.description,
      data.cover_url, data.status || 'Ongoing', data.type || 'Novel', data.language || 'pt',
      data.is_adult, req.user.id, data.published, now());
  const novelId = Number(info.lastInsertRowid);

  const cover = saveCover(req, novelId);
  if (cover) db.prepare('UPDATE novels SET cover_url = ? WHERE id = ?').run(cover, novelId);

  setNovelGenres(novelId, genreIds);
  res.redirect(`/dashboard/works/${novelId}`);
}));

app.get('/dashboard/works/:id/edit', requireRole('author', 'admin'), wrap((req, res) => {
  const novel = ownNovel(req, req.params.id);
  if (!novel) return res.status(404).render('error', { title: 'Obra não encontrada', message: 'Obra inexistente ou fora da sua conta.' });
  res.render('dashboard/work-form', {
    title: `Editar: ${novel.title} — ${site.name}`, novel, selectedGenres: genresOfNovel(novel.id).map(g => g.id), error: null,
  });
}));

app.post('/dashboard/works/:id/edit', requireRole('author', 'admin'), wrap((req, res) => {
  const novel = ownNovel(req, req.params.id);
  if (!novel) return res.status(404).render('error', { title: 'Obra não encontrada', message: 'Obra inexistente ou fora da sua conta.' });
  const { data, genreIds } = readNovelForm(req);
  const fail = msg => res.status(400).render('dashboard/work-form', {
    title: `Editar: ${novel.title} — ${site.name}`, novel: { ...novel, ...data }, selectedGenres: genreIds, error: msg,
  });
  if (data.title.length < 2) return fail('Informe o título da obra.');
  if (!data.author_name) data.author_name = novel.author_name;

  const slug = data.title === novel.title ? novel.slug : uniqueSlug('novels', slugify(data.title), novel.id);
  const cover = saveCover(req, novel.id);
  db.prepare(`
    UPDATE novels SET slug = ?, title = ?, alt_title = ?, author_name = ?, artist = ?, description = ?,
      cover_url = ?, status = ?, type = ?, language = ?, is_adult = ?, published = ?, updated_at = ?
    WHERE id = ?`)
    .run(slug, data.title, data.alt_title, data.author_name, data.artist, data.description,
      cover || data.cover_url || novel.cover_url, data.status || 'Ongoing', data.type || 'Novel',
      data.language || 'pt', data.is_adult, data.published, now(), novel.id);
  setNovelGenres(novel.id, genreIds);
  res.redirect(`/dashboard/works/${novel.id}`);
}));

/* Gerenciador de capítulos — a "hospedagem" em si */
app.get('/dashboard/works/:id', requireRole('author', 'admin'), wrap((req, res) => {
  const novel = ownNovel(req, req.params.id);
  if (!novel) return res.status(404).render('error', { title: 'Obra não encontrada', message: 'Obra inexistente ou fora da sua conta.' });
  const chapters = db.prepare(`
    SELECT * FROM chapters WHERE novel_id = ? ORDER BY number DESC`).all(novel.id);
  const genres = genresOfNovel(novel.id);
  const nextNumber = chapters.length ? Math.max(...chapters.map(c => c.number)) + 1 : 1;
  res.render('dashboard/chapters', { title: `Capítulos: ${novel.title} — ${site.name}`, novel, chapters, genres, nextNumber });
}));

app.post('/dashboard/works/:id/delete', requireRole('author', 'admin'), wrap((req, res) => {
  const novel = ownNovel(req, req.params.id);
  if (!novel) return res.status(404).json({ error: 'Obra não encontrada.' });
  db.prepare('DELETE FROM novels WHERE id = ?').run(novel.id);
  res.redirect(req.user.role === 'admin' && !req.body.fromDashboard ? '/admin' : '/dashboard');
}));

app.post('/dashboard/works/:id/toggle', requireRole('author', 'admin'), wrap((req, res) => {
  const novel = ownNovel(req, req.params.id);
  if (!novel) return res.status(404).json({ error: 'Obra não encontrada.' });
  db.prepare('UPDATE novels SET published = ?, updated_at = ? WHERE id = ?')
    .run(novel.published ? 0 : 1, now(), novel.id);
  res.redirect(req.get('referer') || '/dashboard');
}));

/* CRUD de capítulos */

function readChapterForm(req) {
  return {
    number: parseFloat(String(req.body.number || '').replace(',', '.')) || 0,
    title: String(req.body.title || '').trim(),
    content: String(req.body.content || '').replace(/\r\n/g, '\n'),
    status: req.body.status === 'draft' ? 'draft' : 'published',
  };
}

app.get('/dashboard/works/:id/chapters/new', requireRole('author', 'admin'), wrap((req, res) => {
  const novel = ownNovel(req, req.params.id);
  if (!novel) return res.status(404).render('error', { title: 'Obra não encontrada', message: 'Obra inexistente ou fora da sua conta.' });
  const nextNumber = (db.prepare('SELECT MAX(number) AS m FROM chapters WHERE novel_id = ?').get(novel.id).m || 0) + 1;
  res.render('dashboard/chapter-form', { title: `Novo capítulo — ${novel.title} — ${site.name}`, novel, chapter: null, nextNumber, error: null });
}));

app.post('/dashboard/works/:id/chapters', requireRole('author', 'admin'), wrap((req, res) => {
  const novel = ownNovel(req, req.params.id);
  if (!novel) return res.status(404).render('error', { title: 'Obra não encontrada', message: 'Obra inexistente ou fora da sua conta.' });
  const f = readChapterForm(req);
  const fail = msg => res.status(400).render('dashboard/chapter-form', {
    title: `Novo capítulo — ${novel.title} — ${site.name}`, novel, chapter: f, nextNumber: f.number, error: msg,
  });
  if (!(f.number > 0)) return fail('Informe um número de capítulo válido.');
  if (!f.title) return fail('Informe o título do capítulo.');
  if (db.prepare('SELECT id FROM chapters WHERE novel_id = ? AND number = ?').get(novel.id, f.number)) {
    return fail(`Já existe um capítulo com o número ${f.number}.`);
  }
  const words = f.content.split(/\s+/).filter(Boolean).length;
  const info = db.prepare(`
    INSERT INTO chapters (novel_id, number, title, content, status, word_count, published_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(novel.id, f.number, f.title, f.content, f.status, words,
      f.status === 'published' ? now() : null, now());
  db.prepare('UPDATE novels SET updated_at = ? WHERE id = ?').run(now(), novel.id);
  res.redirect(`/dashboard/works/${novel.id}?saved=${Number(info.lastInsertRowid)}`);
}));

app.get('/dashboard/works/:id/chapters/:cid/edit', requireRole('author', 'admin'), wrap((req, res) => {
  const novel = ownNovel(req, req.params.id);
  if (!novel) return res.status(404).render('error', { title: 'Obra não encontrada', message: 'Obra inexistente ou fora da sua conta.' });
  const chapter = db.prepare('SELECT * FROM chapters WHERE id = ? AND novel_id = ?').get(Number(req.params.cid), novel.id);
  if (!chapter) return res.status(404).render('error', { title: 'Capítulo não encontrado', message: 'Este capítulo não existe nesta obra.' });
  res.render('dashboard/chapter-form', { title: `Editar capítulo ${chapter.number} — ${novel.title} — ${site.name}`, novel, chapter, nextNumber: chapter.number, error: null });
}));

app.post('/dashboard/works/:id/chapters/:cid/edit', requireRole('author', 'admin'), wrap((req, res) => {
  const novel = ownNovel(req, req.params.id);
  if (!novel) return res.status(404).render('error', { title: 'Obra não encontrada', message: 'Obra inexistente ou fora da sua conta.' });
  const chapter = db.prepare('SELECT * FROM chapters WHERE id = ? AND novel_id = ?').get(Number(req.params.cid), novel.id);
  if (!chapter) return res.status(404).render('error', { title: 'Capítulo não encontrado', message: 'Este capítulo não existe nesta obra.' });
  const f = readChapterForm(req);
  const fail = msg => res.status(400).render('dashboard/chapter-form', {
    title: `Editar capítulo ${chapter.number} — ${novel.title} — ${site.name}`, novel, chapter: { ...chapter, ...f }, nextNumber: chapter.number, error: msg,
  });
  if (!(f.number > 0)) return fail('Informe um número de capítulo válido.');
  if (!f.title) return fail('Informe o título do capítulo.');
  const dup = db.prepare('SELECT id FROM chapters WHERE novel_id = ? AND number = ? AND id != ?').get(novel.id, f.number, chapter.id);
  if (dup) return fail(`Já existe outro capítulo com o número ${f.number}.`);
  const words = f.content.split(/\s+/).filter(Boolean).length;
  db.prepare(`
    UPDATE chapters SET number = ?, title = ?, content = ?, status = ?, word_count = ?, updated_at = ?,
      published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN ? ELSE published_at END
    WHERE id = ?`)
    .run(f.number, f.title, f.content, f.status, words, now(), f.status, now(), chapter.id);
  db.prepare('UPDATE novels SET updated_at = ? WHERE id = ?').run(now(), novel.id);
  res.redirect(`/dashboard/works/${novel.id}?saved=${chapter.id}`);
}));

app.post('/dashboard/chapters/:cid/toggle', requireRole('author', 'admin'), wrap((req, res) => {
  const chapter = db.prepare('SELECT c.*, n.owner_id FROM chapters c JOIN novels n ON n.id = c.novel_id WHERE c.id = ?').get(Number(req.params.cid));
  if (!chapter || (req.user.role !== 'admin' && chapter.owner_id !== req.user.id)) {
    return res.status(404).json({ error: 'Capítulo não encontrado.' });
  }
  const status = chapter.status === 'draft' ? 'published' : 'draft';
  db.prepare(`
    UPDATE chapters SET status = ?, updated_at = ?,
      published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN ? ELSE published_at END
    WHERE id = ?`).run(status, now(), status, now(), chapter.id);
  db.prepare('UPDATE novels SET updated_at = ? WHERE id = ?').run(now(), chapter.novel_id);
  res.redirect(req.get('referer') || `/dashboard/works/${chapter.novel_id}`);
}));

app.post('/dashboard/chapters/:cid/delete', requireRole('author', 'admin'), wrap((req, res) => {
  const chapter = db.prepare('SELECT c.*, n.owner_id FROM chapters c JOIN novels n ON n.id = c.novel_id WHERE c.id = ?').get(Number(req.params.cid));
  if (!chapter || (req.user.role !== 'admin' && chapter.owner_id !== req.user.id)) {
    return res.status(404).json({ error: 'Capítulo não encontrado.' });
  }
  db.prepare('DELETE FROM chapters WHERE id = ?').run(chapter.id);
  res.redirect(req.get('referer') || `/dashboard/works/${chapter.novel_id}`);
}));

/* ============================ ADMIN ============================ */

app.get('/admin', requireRole('admin'), wrap(async (req, res) => {
  const stats = {
    users: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
    novels: db.prepare('SELECT COUNT(*) AS c FROM novels').get().c,
    published: db.prepare('SELECT COUNT(*) AS c FROM novels WHERE published = 1').get().c,
    adult: db.prepare('SELECT COUNT(*) AS c FROM novels WHERE is_adult = 1').get().c,
    chapters: db.prepare('SELECT COUNT(*) AS c FROM chapters').get().c,
    drafts: db.prepare("SELECT COUNT(*) AS c FROM chapters WHERE status = 'draft'").get().c,
    comments: db.prepare('SELECT COUNT(*) AS c FROM comments').get().c,
    reports: db.prepare('SELECT COUNT(*) AS c FROM reports').get().c,
    downloads: db.prepare('SELECT COUNT(*) AS c FROM downloads').get().c,
    accesses: db.prepare("SELECT COUNT(*) AS c FROM work_accesses WHERE created_at >= datetime('now', '-45 days')").get().c,
  };
  const downloadsSize = db.prepare('SELECT COALESCE(SUM(size_bytes),0) AS s FROM downloads').get().s;
  const works = cardRows(db.prepare(`
    SELECT ${NOVEL_CARD_FIELDS}, n.published, n.owner_id, n.is_adult FROM novels n
    ORDER BY n.updated_at DESC LIMIT 100`).all());
  const owners = db.prepare('SELECT id, display_name FROM users').all();
  const ownerMap = Object.fromEntries(owners.map(o => [o.id, o.display_name]));
  const reports = db.prepare(`
    SELECT r.*, ch.title AS chapter_title, ch.number AS chapter_number, n.title AS novel_title, n.slug AS novel_slug
    FROM reports r JOIN chapters ch ON ch.id = r.chapter_id JOIN novels n ON n.id = ch.novel_id
    ORDER BY r.created_at DESC LIMIT 20`).all();
  const sync = db.prepare('SELECT * FROM sync_state WHERE id = 1').get();
  const logs = tailDiscovery(30);
  const signals = access.getAccessSignals({ days: 45, limit: 8 });
  const aiModelInfo = config.provider.catalog === 'gutendex'
    ? `${catalog.PROVIDER_NAME} — metadados verificáveis, sem chave`
    : config.provider.catalog === 'ai'
      ? (config.provider.aiModel || ai.currentModel() || '(auto-seleção pendente)')
      : config.provider.name;
  res.render('admin/index', { title: `Administração — ${site.name}`, stats, works, ownerMap, reports, sync, logs, signals, configWarnings: config.warnings, downloadsSize, aiModelInfo, catalogMode: config.provider.catalog });
}));

app.post('/admin/sync-now', requireRole('admin'), wrap(async (req, res) => {
  await discovery.syncAll();
  res.redirect('/admin');
}));

/* ============== INTEGRAÇÃO: busca via API (adaptador de IA) ============== */

/**
 * Rota de busca própria: recebe uma consulta, chama a API externa (adaptador)
 * e devolve os resultados já no formato esperado pelo catálogo/importador.
 * Requer login (a chave nunca vai ao cliente; a cota é protegida).
 */
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: site.name,
    provider: config.provider.catalog,
    catalog: catalog.PROVIDER_NAME,
    sources: catalog.ALL_SOURCES,
    types: WORK_TYPES,
    titles: db.prepare('SELECT COUNT(*) AS count FROM novels WHERE published = 1').get().count,
  });
});

app.get('/api/titles', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 180);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 24));
  const { types, invalid } = parseTypeList(req.query.type || req.query.types);
  if (invalid.length) {
    return res.status(400).json({ error: `Tipo inválido: ${invalid.join(', ')}. Tipos aceitos: ${WORK_TYPES.join(', ')}.` });
  }
  const adultRaw = req.query.adult ?? req.query.is_adult ?? req.query.include_adult;
  const where = ['published = 1'];
  const params = [];
  if (q) {
    const like = `%${q}%`;
    where.push('(title LIKE ? OR alt_title LIKE ? OR author_name LIKE ?)');
    params.push(like, like, like);
  }
  if (types.length) {
    where.push(`type IN (${types.map(() => '?').join(', ')})`);
    params.push(...types);
  }
  if (adultRaw !== undefined && adultRaw !== '') {
    const val = String(adultRaw).toLowerCase();
    if (['1', 'true', 'sim', 'yes', 'only'].includes(val)) where.push('is_adult = 1');
    else if (['0', 'false', 'nao', 'não', 'no', 'exclude', 'clean'].includes(val)) where.push('is_adult = 0');
    else return res.status(400).json({ error: 'Parâmetro adult inválido (use 1 ou 0).' });
  }
  const sortKey = String(req.query.sort || 'popular').toLowerCase();
  const order = sortKey === 'recent' ? 'COALESCE(source_updated_at, updated_at) DESC, id DESC'
    : sortKey === 'title' ? 'title ASC'
      : sortKey === 'updated' ? 'updated_at DESC, id DESC'
        : 'source_downloads DESC, views DESC, title ASC';
  const rows = db.prepare(`
    SELECT title, slug, author_name AS author, cover_url, source_url, source_id, language,
      type, is_adult, provider, status, source_downloads, source_updated_at, updated_at
    FROM novels WHERE ${where.join(' AND ')}
    ORDER BY ${order} LIMIT ?`).all(...params, limit);
  res.json({ count: rows.length, titles: rows });
});

app.get('/api/search', catalogRateLimit, wrap(async (req, res) => {
  const q = String(req.query.q || req.query.keyword || '').trim().slice(0, 180);
  const limit = Math.min(18, Math.max(1, parseInt(req.query.limit, 10) || 6));
  if (q.length < 2) return res.status(400).json({ error: 'Informe o parâmetro "q" com pelo menos 2 caracteres.' });
  const { types, invalid } = parseTypeList(req.query.type || req.query.types);
  if (invalid.length) {
    return res.status(400).json({ error: `Tipo inválido: ${invalid.join(', ')}. Tipos aceitos: ${WORK_TYPES.join(', ')}.` });
  }
  const { sources, invalid: invalidSources } = parseSourceList(req.query.sources || req.query.source);
  if (invalidSources.length) {
    return res.status(400).json({ error: `Fonte inválida: ${invalidSources.join(', ')}. Fontes aceitas: ${catalog.ALL_SOURCES.join(', ')}.` });
  }
  const adultParam = String(req.query.adult ?? '').toLowerCase();
  const includeParam = String(req.query.include_adult ?? '').toLowerCase();
  const adultOnly = ['1', 'true', 'only'].includes(String(req.query.adult_only ?? '').toLowerCase()) || adultParam === 'only';
  const includeAdult = !(['0', 'false', 'exclude', 'no', 'clean'].includes(adultParam) || ['0', 'false', 'no', 'clean'].includes(includeParam));
  access.recordSearch({ query: q, userKey: access.userKeyFor(req) });
  const r = await discovery.searchCatalog({ query: q, limit, types, includeAdult, adultOnly, sources });
  if (!r.ok) return res.status(502).json({ error: 'A fonte bibliográfica está temporariamente indisponível.', provider: r.provider, errors: r.errors || [] });
  res.json({
    query: q,
    provider: r.provider,
    providers: r.providers || [],
    errors: r.errors || [],
    verified: true,
    count: r.works.length,
    total: r.total,
    updated: r.updated || 0,
    priority: r.signals,
    works: r.works,
  });
}));

/** Modelos listados pela API + seleção atual (uso interno/admin). */
app.get('/api/models', requireRole('admin'), wrap(async (req, res) => {
  const list = await ai.listModels();
  await ai.ensureModel();
  res.json({
    ok: list.ok,
    configured: config.provider.aiModel || null,
    selected: ai.currentModel(),
    total: list.models.length,
    models: list.models,
  });
}));

/* Diagnóstico no admin: teste de busca (sem importar) */
app.post('/admin/search-test', requireRole('admin'), wrap(async (req, res) => {
  const q = String(req.body.q || '').trim();
  if (!q) return res.redirect('/admin');
  const limit = Math.min(8, Math.max(1, parseInt(req.body.limit, 10) || 4));
  const r = await discovery.searchCatalog({ query: q, limit, refreshRecurring: false });
  res.render('admin/search-test', {
    title: `Teste de busca — ${site.name}`,
    q, results: r.ok ? r.works : null,
    provider: r.provider,
    diagnostic: null,
    error: r.ok ? null : 'Falha na consulta à fonte bibliográfica. Tente novamente em instantes.',
  });
}));

/* Diagnóstico no admin: envia a mensagem de integração ao modelo */
const INTEGRATION_MESSAGE = 'Identifique o método HTTP, os parâmetros de busca, o formato de autenticação e o formato JSON esperado pelo importador.';
app.post('/admin/integration-check', requireRole('admin'), wrap(async (req, res) => {
  const usingCatalog = config.provider.catalog === 'gutendex';
  const r = usingCatalog ? null : await ai.sendDiagnostic(INTEGRATION_MESSAGE);
  res.render('admin/search-test', {
    title: `Diagnóstico da integração — ${site.name}`,
    q: INTEGRATION_MESSAGE,
    results: null,
    diagnostic: usingCatalog ? 'Método HTTP: APIs e páginas públicas sem chave — GET https://gutendex.com/books, GET https://openlibrary.org/search.json, POST https://graphql.anilist.co, GET https://api.mangadex.org/manga, GET https://www.wattpad.com/api/v3/stories, páginas públicas de tags em https://squidgeworld.org/tags/<tag>/works (metadados; respeita robots.txt), busca HTML em https://portkey-archive.org/search + metadados em https://portkey-archive.org/api/v1/story/<id>/meta/, busca HTML em https://www.mediaminer.org/fanfic/src.php (somente cards/metadados) e listagens públicas em https://novelping.com/search e https://novelping.com/novelping-genres/<genero> (somente cards/metadados; nunca /book/ ou /author/)\n\nAutenticação: não exige chave.\n\nRetorno: títulos, autores, sinopses, tipos (Novel, Light Novel, Web Novel, Original, Manga, Manhwa, Manhua, Fanfic, Comic), gêneros e sinal de +18. Cada item mantém source_id=<fonte>:<id> e link oficial para verificação.' : (r.ok ? r.text : null),
    provider: usingCatalog ? catalog.PROVIDER_NAME : (r.model || null),
    error: usingCatalog || r.ok ? null : r.text,
  });
}));

app.post('/admin/novels/:id/publish', requireRole('admin'), wrap((req, res) => {
  db.prepare('UPDATE novels SET published = 1, updated_at = ? WHERE id = ?').run(now(), Number(req.params.id));
  res.redirect('/admin');
}));

app.post('/admin/novels/:id/unpublish', requireRole('admin'), wrap((req, res) => {
  db.prepare('UPDATE novels SET published = 0, updated_at = ? WHERE id = ?').run(now(), Number(req.params.id));
  res.redirect('/admin');
}));

app.post('/admin/novels/:id/delete', requireRole('admin'), wrap((req, res) => {
  db.prepare('DELETE FROM novels WHERE id = ?').run(Number(req.params.id));
  res.redirect('/admin');
}));

app.post('/admin/genres', requireRole('admin'), wrap((req, res) => {
  const name = String(req.body.name || '').trim();
  if (name.length < 2) return res.redirect('/admin');
  const slug = uniqueSlug('genres', slugify(name));
  db.prepare('INSERT OR IGNORE INTO genres (slug, name) VALUES (?, ?)').run(slug, name);
  res.redirect('/admin');
}));

app.post('/admin/genres/:id/delete', requireRole('admin'), wrap((req, res) => {
  db.prepare('DELETE FROM genres WHERE id = ?').run(Number(req.params.id));
  res.redirect('/admin');
}));

/* Sincronização disparada pelo cron do Worker (autenticada por segredo interno). */
if (runtime.isWorker()) {
  app.post('/__internal/sync', wrap(async (req, res) => {
    const expected = String(process.env.SESSION_SECRET || '');
    const provided = String(req.get('x-evil-sync-secret') || '');
    const a = Buffer.from(provided), b = Buffer.from(expected);
    if (!expected || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(404).json({ error: 'Not found' });
    }
    const result = await discovery.syncAll();
    res.json(result);
  }));
}

/* ============================ 404/erros ============================ */

app.use((req, res) => {
  res.status(404).render('error', { title: `Página não encontrada — ${site.name}`, message: 'A página que você procura não existe.' });
});

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).render('error', { title: `Erro interno — ${site.name}`, message: 'Algo deu errado. Tente novamente.' });
});

/* ==================== SCHEDULER DE DESCOBERTA ====================
 * Atualização diária às 06:00 (America/Sao_Paulo): no Worker o cron é
 * `0 9 * * *` (09:00 UTC); localmente o timer é agendado para o próximo
 * horário diário. A sincronização atualiza o catálogo com obras recentes,
 * recomendações por perfil e novos capítulos. Falhas ficam em
 * data/logs/discovery.log. */
function scheduleDailySync() {
  const next = discovery.nextDailySync();
  const delay = Math.max(1_000, next.getTime() - Date.now());
  const timer = setTimeout(() => {
    discovery.syncAll()
      .catch(e => console.error('[sync] erro:', e.message))
      .finally(() => { scheduleDailySync(); });
  }, delay);
  timer.unref?.();
  return timer;
}

if (require.main === module && !runtime.isWorker()) {
  setTimeout(() => { discovery.syncAll().catch(e => console.error('[sync] erro:', e.message)); }, 2_000).unref();
  scheduleDailySync();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`${site.name} rodando em http://localhost:${PORT}`);
    if (config.warnings.length) console.warn('Avisos de configuração:\n  - ' + config.warnings.join('\n  - '));
  });
}

module.exports = app;
