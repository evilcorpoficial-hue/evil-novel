'use strict';
/**
 * Evil Novel — serviço de descoberta via API (100% server-side).
 *
 * Regras do sistema:
 *  - A chave de API vem SOMENTE de process.env/.env (nunca hardcoded, nunca no front).
 *  - Não se presume que a chave acesse qualquer site ou contorne restrições:
 *    toda busca passa pelo endpoint configurado (API_PROVIDER_URL). Qualquer
 *    falha (endpoint ausente, 401/403, 404, rede, resposta inválida) é
 *    registrada em data/logs/discovery.log com dica de resolução.
 *  - Nenhum filtro safe-for-work é aplicado às buscas: obras +18 entram no
 *    catálogo normalmente com is_adult=1 (chip "18+" informativo; sem age-gate).
 *  - Sincronização automática a cada 12h + gatilhos manuais (admin e usuário).
 */
const fs = require('node:fs');
const path = require('node:path');
const { db, now, slugify, uniqueSlug, setNovelGenres, getGenreBySlug, allGenres } = require('./db');
const config = require('./config');
const { discovery: logDiscovery } = require('./logger');
const { computeProfile } = require('./prefs');
const ai = require('./ai-provider');
const catalog = require('./catalog-provider');

const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, '..', 'data');
const DOWNLOADS_DIR = path.join(DATA_DIR, 'downloads');

/* ---------------- cliente do provedor ---------------- */

async function providerCall(params = {}) {
  const p = config.provider;
  if (!p.hasKey) {
    logDiscovery({ op: 'provider-call', status: 'error', message: 'API_KEY ausente no .env', hint: 'Copie .env.example para .env e defina API_KEY.' });
    return { ok: false };
  }
  if (!p.url) {
    logDiscovery({ op: 'provider-call', status: 'error', message: 'API_PROVIDER_URL não configurada; a chave não tem endpoint para consultar', hint: 'Defina API_PROVIDER_URL no .env com o endpoint de busca do serviço desta chave. O sistema não presume acesso a sites arbitrários.' });
    return { ok: false };
  }

  const url = new URL(p.url);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  const headers = { Accept: 'application/json' };
  if (p.authStyle === 'query') url.searchParams.set('api_key', config.secretApiKey);
  else if (p.authStyle === 'x-api-key') headers['x-api-key'] = config.secretApiKey;
  else headers.Authorization = 'Bearer ' + config.secretApiKey;

  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(p.timeoutMs),
    });
    const text = await res.text();
    if (!res.ok) {
      const hint = res.status === 401 || res.status === 403
        ? 'Chave rejeitada (inválida, expirada ou sem permissão). Revise API_KEY e o escopo da chave no provedor.'
        : res.status === 404
          ? 'Endpoint não encontrado: revise API_PROVIDER_URL no .env.'
          : res.status === 429
            ? 'Limite de requisições atingido: aumente o intervalro de sync ou a cota da chave.'
            : 'Verifique a disponibilidade do serviço e se o endpoint aceita esta chave.';
      logDiscovery({ op: 'provider-call', status: 'error', httpStatus: res.status, endpoint: p.url, elapsedMs: Date.now() - started, message: `Provedor respondeu ${res.status}: ${text.slice(0, 180)}`, hint });
      return { ok: false };
    }
    let data;
    try { data = JSON.parse(text); } catch {
      logDiscovery({ op: 'provider-call', status: 'error', httpStatus: res.status, endpoint: p.url, message: 'Resposta não é JSON válido', hint: 'Confirme se API_PROVIDER_URL aponta para uma API JSON (não uma página HTML).' });
      return { ok: false };
    }
    return { ok: true, data };
  } catch (err) {
    const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
    logDiscovery({
      op: 'provider-call', status: 'error', endpoint: p.url,
      message: isTimeout ? 'Tempo limite excedido na chamada' : `Falha de rede/DNS: ${err.message}`,
      hint: isTimeout ? 'Aumente API_TIMEOUT_MS ou verifique a latência do provedor.' : 'Verifique conectividade, HTTPS, firewall e se o provedor aceita requisições deste servidor.',
    });
    return { ok: false };
  }
}

/* ---------------- normalização e importação ---------------- */

const ADULT_HINTS = ['adult', 'adulto', 'smut', 'hentai', 'ecchi', '18+', 'erótica', 'erotica', 'porn', '+18'];

const pick = (obj, ...keys) => {
  for (const k of keys) if (obj && obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
  return undefined;
};

function extractList(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return [];
  for (const key of ['works', 'results', 'items', 'data', 'novels', 'books', 'documents']) {
    if (Array.isArray(data[key])) return data[key];
    if (data[key] && typeof data[key] === 'object') {
      for (const k2 of ['works', 'results', 'items', 'novels', 'books']) {
        if (Array.isArray(data[key][k2])) return data[key][k2];
      }
    }
  }
  return [];
}

function normalizeWork(item, index) {
  if (!item || typeof item !== 'object') return null;
  const title = pick(item, 'title', 'name', 'novel_name', 'book_title');
  if (!title) return null;
  const genresRaw = pick(item, 'genres', 'tags', 'categories', 'labels');
  let genres = [];
  if (Array.isArray(genresRaw)) genres = genresRaw.map(String);
  else if (typeof genresRaw === 'string') genres = genresRaw.split(/[,;|]/).map(s => s.trim()).filter(Boolean);

  const adultFlag = pick(item, 'is_adult', 'adult', 'isAdult', 'nsfw');
  const rating = String(pick(item, 'rating', 'content_rating', 'age_rating') || '').toLowerCase();
  const isAdult = adultFlag !== undefined
    ? adultFlag === true || adultFlag === 1 || String(adultFlag).toLowerCase() === 'true'
    : (ADULT_HINTS.some(h => genres.some(g => g.toLowerCase().includes(h))) || rating.includes('adult') || rating.includes('18'));

  const chaptersRaw = pick(item, 'chapters', 'chapter_list', 'chapterList');
  const chapters = Array.isArray(chaptersRaw)
    ? chaptersRaw.map((c, i) => ({
      number: Number(pick(c, 'number', 'index', 'chapter_number', 'no') ?? (i + 1)) || (i + 1),
      title: String(pick(c, 'title', 'name', 'chapter_title') || `Capítulo ${i + 1}`),
      content: String(pick(c, 'content', 'text', 'body') || ''),
    }))
    : [];

  return {
    title: String(title),
    altTitle: String(pick(item, 'alt_title', 'alternative_title', 'altTitle') || ''),
    author: String(pick(item, 'author', 'author_name', 'artist') || 'Desconhecido'),
    description: String(pick(item, 'description', 'summary', 'synopsis', 'intro') || ''),
    coverUrl: String(pick(item, 'cover', 'cover_url', 'image', 'thumbnail', 'img') || ''),
    genres,
    isAdult,
    sourceId: String(pick(item, 'source_id', 'id', 'novel_id', 'slug', 'uid') || `idx-${Date.now()}-${index}`),
    sourceUrl: String(pick(item, 'source_url', 'url', 'canonical_url', 'link') || ''),
    contentUrl: String(pick(item, 'content_url', 'text_url') || ''),
    sourceDownloads: Number(pick(item, 'source_downloads', 'download_count') || 0),
    language: String(pick(item, 'language', 'lang') || 'en').slice(0, 12),
    status: /complete|finaliz/i.test(String(pick(item, 'status') || '')) ? 'Completed' : 'Ongoing',
    type: ['Novel', 'Light Novel', 'Web Novel', 'Original'].includes(pick(item, 'type', 'origin')) ? pick(item, 'type', 'origin') : 'Novel',
    chapters,
  };
}

const genreIdBySlug = () => Object.fromEntries(allGenres.all().map(g => [g.slug.toLowerCase(), g.id]));

/** Importa uma obra normalizada em uma transação. */
function importWorkRecord(norm) {
  const ids = genreIdBySlug();
  // deduplicação: primeiro por source_id estável; senão pelo slug base do título
  const baseSlug = slugify(norm.title);
  let existing = norm.sourceId && !norm.sourceId.startsWith('idx-')
    ? db.prepare("SELECT id FROM novels WHERE source = 'api' AND source_id = ?").get(norm.sourceId)
    : null;
  if (!existing) existing = db.prepare('SELECT id FROM novels WHERE slug = ?').get(baseSlug);

  if (existing) {
    // atualização: adiciona capítulos novos (se vierem na resposta) e metadados
    let added = 0;
    if (norm.chapters.length) {
      const has = new Set(db.prepare('SELECT number FROM chapters WHERE novel_id = ?').all(existing.id).map(r => r.number));
      const ins = db.prepare(`
        INSERT INTO chapters (novel_id, number, title, content, status, word_count, published_at, updated_at)
        VALUES (?, ?, ?, ?, 'published', ?, ?, ?)`);
      for (const c of norm.chapters) {
        if (has.has(c.number) || !c.content) continue;
        ins.run(existing.id, c.number, c.title, c.content, c.content.split(/\s+/).filter(Boolean).length, now(), now());
        added++;
      }
      if (added) {
        db.prepare('UPDATE novels SET updated_at = ? WHERE id = ?').run(now(), existing.id);
        appendChaptersToDownloads(existing.id);
      }
    }
    db.prepare(`
      UPDATE novels SET
        description = CASE WHEN description = '' THEN ? ELSE description END,
        cover_url = CASE WHEN cover_url = '' THEN ? ELSE cover_url END,
        source_id = CASE WHEN ? != '' THEN ? ELSE source_id END,
        source_url = CASE WHEN ? != '' THEN ? ELSE COALESCE(NULLIF(source_url, ''), ?) END,
        content_url = COALESCE(NULLIF(content_url, ''), ?),
        source_downloads = MAX(source_downloads, ?),
        language = COALESCE(NULLIF(?, ''), language)
      WHERE id = ?`)
      .run(norm.description || '', norm.coverUrl || '', norm.contentUrl || '', norm.sourceId,
        norm.contentUrl || '', norm.sourceUrl || null, norm.sourceUrl || null, norm.contentUrl || null,
        norm.sourceDownloads || 0, norm.language || '', existing.id);
    return { novelId: existing.id, created: false, chaptersAdded: added };
  }

  const slug = uniqueSlug('novels', baseSlug);
  const info = db.prepare(`
    INSERT INTO novels (slug, title, alt_title, author_name, artist, description, cover_url, status, type, language, owner_id, views, published, is_adult, source, source_id, source_url, content_url, source_downloads, discovered_at, updated_at)
    VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?, NULL, 0, 1, ?, 'api', ?, ?, ?, ?, ?, ?)`)
    .run(slug, norm.title, norm.altTitle || '', norm.author || 'Autor desconhecido', norm.description || '', norm.coverUrl || '',
      ['Ongoing', 'Completed', 'Hiatus', 'Dropped'].includes(norm.status) ? norm.status : 'Ongoing',
      ['Novel', 'Light Novel', 'Web Novel', 'Original'].includes(norm.type) ? norm.type : 'Novel', norm.language || 'en',
      norm.isAdult ? 1 : 0, norm.sourceId, norm.sourceUrl || null, norm.contentUrl || null, norm.sourceDownloads || 0, now(), now());
  const novelId = Number(info.lastInsertRowid);

  const gids = norm.genres.map(g => ids[g.toLowerCase()]).filter(Boolean);
  if (gids.length) setNovelGenres(novelId, gids);
  // gêneros desconhecidos viram tags novas (sem filtro)
  for (const g of norm.genres) {
    const key = g.toLowerCase();
    if (!ids[key]) {
      const gslug = slugify(g);
      if (!getGenreBySlug.get(gslug)) {
        db.prepare('INSERT OR IGNORE INTO genres (slug, name) VALUES (?, ?)').run(gslug, g);
      }
      const gid = getGenreBySlug.get(gslug)?.id;
      if (gid) setNovelGenres(novelId, [...db.prepare('SELECT genre_id FROM novel_genres WHERE novel_id = ?').all(novelId).map(r => r.genre_id), gid]);
    }
  }

  let chaptersAdded = 0;
  if (norm.chapters.length) {
    const ins = db.prepare(`
      INSERT INTO chapters (novel_id, number, title, content, status, word_count, published_at, updated_at)
      VALUES (?, ?, ?, ?, 'published', ?, ?, ?)`);
    for (const c of norm.chapters) {
      if (!c.content) continue;
      ins.run(novelId, c.number, c.title, c.content, c.content.split(/\s+/).filter(Boolean).length, now(), now());
      chaptersAdded++;
    }
  }
  logDiscovery({ op: 'import', status: 'ok', target: norm.title, adult: !!norm.isAdult, chapters: chaptersAdded });
  return { novelId, created: true, chaptersAdded };
}

function importWork(norm) {
  if (!norm?.title || !norm?.sourceId) return { novelId: null, created: false, chaptersAdded: 0 };
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = importWorkRecord(norm);
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    logDiscovery({ op: 'import', status: 'error', target: norm.title, message: error.message });
    throw error;
  }
}

/* ---------------- leitura pública sob demanda ---------------- */

const chapterLoads = new Map();

function splitBookText(raw) {
  let text = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  text = text.replace(/^[\s\S]*?\*\*\*\s*START OF (?:THE |THIS )?PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i, '');
  text = text.replace(/\*\*\*\s*END OF (?:THE |THIS )?PROJECT GUTENBERG EBOOK[\s\S]*$/i, '').trim();
  if (text.length < 100) throw new Error('A fonte não forneceu um texto legível.');

  const heading = /^(?:CHAPTER|Chapter|CAPÍTULO|Capítulo|BOOK|Book|PART|Part)\s+(?:\d+|[IVXLCDM]+|[A-Z][A-Za-z ]{0,30})[.:!\- ]*.*$/gm;
  const matches = [...text.matchAll(heading)];
  if (matches.length < 2) return [{ number: 1, title: 'Texto integral', content: text }];

  const chapters = [];
  const preamble = text.slice(0, matches[0].index).trim();
  for (let i = 0; i < matches.length && chapters.length < 500; i++) {
    const start = matches[i].index;
    const end = matches[i + 1]?.index ?? text.length;
    const section = text.slice(start, end).trim();
    const lineEnd = section.indexOf('\n');
    const title = (lineEnd > 0 ? section.slice(0, lineEnd) : `Capítulo ${i + 1}`).trim().slice(0, 180);
    const content = (lineEnd > 0 ? section.slice(lineEnd + 1) : section).trim();
    if (content.length > 30) chapters.push({ number: chapters.length + 1, title, content });
  }
  if (!chapters.length) return [{ number: 1, title: 'Texto integral', content: text }];
  if (preamble.length > 1000) chapters[0].content = `${preamble}\n\n${chapters[0].content}`;
  return chapters;
}

async function ensureChapters(novelId) {
  const novel = db.prepare('SELECT * FROM novels WHERE id = ? AND published = 1').get(Number(novelId));
  if (!novel) throw new Error('Obra não encontrada.');
  const count = db.prepare("SELECT COUNT(*) AS count FROM chapters WHERE novel_id = ? AND status = 'published'").get(novel.id).count;
  if (count) return { ok: true, chapters: count, cached: true };
  if (!String(novel.source_id || '').startsWith('gutenberg:')) return { ok: false, error: 'Esta obra ainda não possui texto disponível.' };
  if (chapterLoads.has(novel.id)) return chapterLoads.get(novel.id);

  const task = (async () => {
    const id = novel.source_id.split(':')[1];
    const url = novel.content_url || `https://www.gutenberg.org/ebooks/${id}.txt.utf-8`;
    if (!/^https:\/\/(www\.)?(gutenberg\.org|gutendex\.com)\//.test(url)) throw new Error('URL de conteúdo não permitida.');
    const response = await fetch(url, { headers: { Accept: 'text/plain', 'User-Agent': 'EvilNovel/1.0 (public-domain reader)' }, signal: AbortSignal.timeout(45000) });
    if (!response.ok) throw new Error(`A fonte do texto respondeu HTTP ${response.status}.`);
    const raw = await response.text();
    if (Buffer.byteLength(raw) > 15 * 1024 * 1024) throw new Error('Texto grande demais para carregamento automático.');
    const chapters = splitBookText(raw);
    db.exec('BEGIN IMMEDIATE');
    try {
      const existing = db.prepare('SELECT COUNT(*) AS count FROM chapters WHERE novel_id = ?').get(novel.id).count;
      if (!existing) {
        const insert = db.prepare(`INSERT INTO chapters (novel_id, number, title, content, status, word_count, published_at, updated_at)
          VALUES (?, ?, ?, ?, 'published', ?, ?, ?)`);
        for (const chapter of chapters) {
          insert.run(novel.id, chapter.number, chapter.title, chapter.content, chapter.content.split(/\s+/).filter(Boolean).length, now(), now());
        }
        db.prepare('UPDATE novels SET updated_at = ? WHERE id = ?').run(now(), novel.id);
      }
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    logDiscovery({ op: 'public-text', status: 'ok', target: novel.title, chapters: chapters.length });
    return { ok: true, chapters: chapters.length, cached: false };
  })().catch(error => {
    logDiscovery({ op: 'public-text', status: 'error', target: novel.title, message: error.message, hint: 'Use o link da fonte oficial na página da obra ou tente novamente mais tarde.' });
    return { ok: false, error: error.message };
  }).finally(() => chapterLoads.delete(novel.id));

  chapterLoads.set(novel.id, task);
  return task;
}

/* ---------------- ciclo de vida de downloads (hospedagem) ---------------- */

function userDownloadDir(userId, novelId) {
  return path.join(DOWNLOADS_DIR, String(userId), String(novelId));
}

/** Cria a cópia hospedada da obra para o usuário (um arquivo JSON por capítulo). */
function createDownload(userId, novel) {
  const chapters = db.prepare("SELECT * FROM chapters WHERE novel_id = ? AND status = 'published' ORDER BY number ASC").all(novel.id);
  if (!chapters.length) return { ok: false, error: 'Esta obra não tem capítulos publicados para baixar.' };

  const dir = userDownloadDir(userId, novel.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  let size = 0;
  for (const c of chapters) {
    const payload = JSON.stringify({ number: c.number, title: c.title, content: c.content });
    fs.writeFileSync(path.join(dir, `chapter-${c.number}.json`), payload, 'utf8');
    size += Buffer.byteLength(payload);
  }
  db.prepare(`
    INSERT INTO downloads (user_id, novel_id, size_bytes, files, last_chapter, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id, novel_id) DO UPDATE SET
      size_bytes = excluded.size_bytes, files = excluded.files, created_at = excluded.created_at`)
    .run(userId, novel.id, size, chapters.length, 0, now());
  logDiscovery({ op: 'download', status: 'ok', target: novel.title, user: userId, files: chapters.length, sizeBytes: size });
  return { ok: true, size, files: chapters.length };
}

/** Capítulos novos (importados depois) entram nas cópias hospedadas ativas. */
function appendChaptersToDownloads(novelId) {
  const actives = db.prepare('SELECT user_id FROM downloads WHERE novel_id = ?').all(novelId);
  if (!actives.length) return;
  const chapters = db.prepare("SELECT * FROM chapters WHERE novel_id = ? AND status = 'published' ORDER BY number ASC").all(novelId);
  for (const a of actives) {
    const dir = userDownloadDir(a.user_id, novelId);
    if (!fs.existsSync(dir)) continue;
    let size = 0, files = 0;
    for (const c of chapters) {
      const f = path.join(dir, `chapter-${c.number}.json`);
      const payload = JSON.stringify({ number: c.number, title: c.title, content: c.content });
      if (!fs.existsSync(f)) fs.writeFileSync(f, payload, 'utf8');
      size += fs.existsSync(f) ? fs.statSync(f).size : Buffer.byteLength(payload);
      files++;
    }
    db.prepare('UPDATE downloads SET size_bytes = ?, files = ? WHERE user_id = ? AND novel_id = ?')
      .run(size, files, a.user_id, novelId);
  }
}

/**
 * Conclói a hospedagem: apaga a cópia do usuário e, se a obra veio da API e
 * ninguém mais a tem baixada/salva, remove-a do servidor (economia de espaço).
 */
function finishDownload(userId, novelId) {
  const novel = db.prepare('SELECT * FROM novels WHERE id = ?').get(novelId);
  fs.rmSync(userDownloadDir(userId, novelId), { recursive: true, force: true });
  db.prepare('DELETE FROM downloads WHERE user_id = ? AND novel_id = ?').run(userId, novelId);

  // Apenas a cópia privada é removida. O catálogo, os comentários, as
  // avaliações e o histórico dos demais leitores nunca são apagados aqui.
  if (novel) logDiscovery({ op: 'download-finish', status: 'ok', target: novel.title, user: userId });
  return { ok: true, pruned: false };
}

/* ---------------- sincronização ---------------- */

let syncing = false;

/** Converte o contrato público para o formato interno do importador. */
const fromExternalWork = (w) => ({
  title: String(w.title || '').slice(0, 500),
  altTitle: w.alt_title || w.altTitle || '',
  author: w.author || 'Autor desconhecido',
  description: w.description || '',
  coverUrl: w.cover_url || w.coverUrl || '',
  genres: Array.isArray(w.genres) ? w.genres.slice(0, 8) : [],
  isAdult: !!w.is_adult || !!w.isAdult,
  sourceId: w.source_id || w.sourceId,
  sourceUrl: w.source_url || w.sourceUrl || '',
  contentUrl: w.content_url || w.contentUrl || '',
  sourceDownloads: Number(w.source_downloads || w.sourceDownloads || 0),
  language: w.language || 'en',
  status: w.status,
  type: w.type,
  chapters: Array.isArray(w.chapters) ? w.chapters : [],
});

async function fetchWorks({ query = '', limit = 12, genres = [], keywords = [] }) {
  if (config.provider.catalog === 'gutendex') {
    const search = [query, ...keywords].filter(Boolean).join(' ').trim();
    const r = await catalog.searchWorks({ query: search, limit, genres });
    return { ok: r.ok, works: r.works.map(fromExternalWork), via: r.provider, error: r.error };
  }
  if (config.provider.catalog === 'ai') {
    const r = await ai.searchWorks({ query, limit, genres, keywords });
    if (r.ok) return { ok: true, works: r.works.map(fromExternalWork), via: 'IA (não verificado)' };
    return { ok: false, works: [] };
  }
  const res = await providerCall({ q: query, limit, adult: 'include' });
  if (!res.ok) return { ok: false, works: [] };
  return { ok: true, works: extractList(res.data).map(normalizeWork).filter(Boolean), via: 'REST' };
}

/** Catálogo geral: obras recentes/populares por gênero (sem filtro safe-for-work). */
async function syncCatalog({ genreLimit = 4, perGenre = 4 } = {}) {
  let added = 0;
  let r = await fetchWorks({ query: '', limit: 16 });
  if (!r.ok) return { added: 0, via: 'erro', ok: false, error: r.error || 'Falha no catálogo.' };
  const via = r.via;
  for (const w of r.works) if (importWork(w).created) added++;
  const preferred = ['Fantasia', 'Romance', 'Ficção Científica', 'Mistério', 'Aventura', 'Clássicos'];
  const genres = preferred.map(name => allGenres.all().find(g => g.name === name)).filter(Boolean).slice(0, genreLimit);
  let failures = 0;
  for (const g of genres) {
    r = await fetchWorks({ query: '', limit: perGenre, genres: [g.name] });
    if (!r.ok) { failures++; continue; }
    for (const w of r.works) if (importWork(w).created) added++;
  }
  return { added, via, ok: true, partial: failures > 0, failures };
}

/** Recomendações de um usuário: busca obras relacionadas ao perfil dele. */
async function syncForUser(userId, { limit = 6 } = {}) {
  const profile = computeProfile(userId);
  const r = await fetchWorks({
    query: config.provider.catalog === 'gutendex' ? profile.keywords.slice(0, 2).join(' ') : `obras recomendadas: ${profile.genres.slice(0, 3).join(' ')}`,
    limit,
    genres: profile.genres.slice(0, 5),
    keywords: profile.keywords,
  });
  if (!r.ok) return { ok: false, added: 0, error: r.error || 'Falha ao consultar o catálogo.' };
  let added = 0;
  for (const w of r.works) {
    if (w.isAdult && !profile.allowAdult) continue;
    if (importWork(w).created) added++;
  }
  logDiscovery({ op: 'recommendations', status: 'ok', user: userId, added });
  return { ok: true, added };
}

/** Atualiza obras baixadas ativas: busca capítulos novos no provedor REST.
 *  No modo IA (metadados apenas), registra a limitação no log — o importador
 *  nunca fabrica texto de capítulo. */
async function updateActiveDownloads({ max = 40 } = {}) {
  const rows = db.prepare(`
    SELECT d.user_id, d.novel_id, n.title, n.source_id
    FROM downloads d JOIN novels n ON n.id = d.novel_id
    WHERE n.source = 'api' AND n.source_id IS NOT NULL
    LIMIT ?`).all(max);
  if (!rows.length) return 0;

  if (config.provider.catalog !== 'rest') return 0;

  let chaptersAdded = 0;
  for (const r of rows) {
    const res = await providerCall({ op: 'chapters', id: r.source_id, limit: 50 });
    if (!res.ok) continue;
    const list = extractList(res.data);
    const chapters = Array.isArray(list) && list.length && (list[0].content || list[0].title)
      ? list : (res.data && Array.isArray(res.data.chapters) ? res.data.chapters : []);
    const norm = { title: r.title, sourceId: r.source_id, chapters: chapters.map((c, i) => ({
      number: Number(c.number ?? c.index ?? (i + 1)) || (i + 1),
      title: String(c.title || `Capítulo ${i + 1}`),
      content: String(c.content || c.text || c.body || ''),
    })), genres: [], author: 'Desconhecido', description: '', coverUrl: '', isAdult: false, status: 'Ongoing', type: 'Web Novel', altTitle: '' };
    chaptersAdded += importWork(norm).chaptersAdded;
  }
  return chaptersAdded;
}

async function syncAll() {
  if (syncing) return { ok: false, message: 'Sincronização já em andamento.' };
  syncing = true;
  const startedAt = Date.now();
  try {
    const configured = config.provider.catalog === 'gutendex'
      || (config.provider.catalog === 'rest' && config.provider.url && config.provider.hasKey)
      || (config.provider.catalog === 'ai' && config.provider.aiBaseUrl && config.provider.hasKey);
    if (!configured) {
      const message = `O provedor ${config.provider.catalog} não está configurado corretamente.`;
      logDiscovery({ op: 'catalog-sync', status: 'error', message, hint: 'Use CATALOG_PROVIDER=gutendex sem chave ou revise as credenciais do provedor opcional.' });
      db.prepare('UPDATE sync_state SET last_run = ?, last_status = ?, message = ? WHERE id = 1').run(now(), 'falhou', message);
      return { ok: false, message };
    }

    const cat = await syncCatalog();
    if (!cat.ok) {
      const message = cat.error || 'A API do catálogo não respondeu.';
      db.prepare('UPDATE sync_state SET last_run = ?, last_status = ?, message = ? WHERE id = 1').run(now(), 'falhou', message);
      return { ok: false, message };
    }
    let worksAdded = cat.added;
    const users = db.prepare(`
      SELECT DISTINCT u.id FROM users u
      WHERE u.id IN (SELECT user_id FROM preferences)
         OR u.id IN (SELECT user_id FROM history)
         OR u.id IN (SELECT user_id FROM bookmarks)
      LIMIT 20`).all();
    for (const u of users) {
      const result = await syncForUser(u.id);
      if (result.ok) worksAdded += result.added;
    }

    const chaptersAdded = await updateActiveDownloads();
    const next = new Date(Date.now() + 12 * 60 * 60 * 1000);
    const status = cat.partial ? 'parcial' : 'ok';
    const message = `Sincronização ${status} em ${((Date.now() - startedAt) / 1000).toFixed(1)}s via ${cat.via}: ${worksAdded} obra(s) nova(s).`;
    db.prepare('UPDATE sync_state SET last_run = ?, next_run = ?, last_status = ?, works_added = ?, chapters_added = ?, message = ? WHERE id = 1')
      .run(now(), next.toISOString(), status, worksAdded, chaptersAdded, message);
    logDiscovery({ op: 'catalog-sync', status: 'ok', worksAdded, chaptersAdded, via: cat.via, partial: !!cat.partial });
    return { ok: true, worksAdded, chaptersAdded, partial: !!cat.partial };
  } catch (error) {
    db.prepare('UPDATE sync_state SET last_run = ?, last_status = ?, message = ? WHERE id = 1').run(now(), 'falhou', error.message);
    logDiscovery({ op: 'catalog-sync', status: 'error', message: error.message });
    return { ok: false, message: error.message };
  } finally {
    syncing = false;
  }
}

async function searchAndImport(query, limit = 12) {
  const r = await fetchWorks({ query, limit });
  if (!r.ok) return { ok: false, added: 0, count: 0, error: r.error || 'Falha na consulta.' };
  let added = 0;
  for (const work of r.works) if (importWork(work).created) added++;
  return { ok: true, added, count: r.works.length, provider: r.via };
}

module.exports = { providerCall, importWork, searchAndImport, syncAll, syncForUser, syncCatalog, ensureChapters, splitBookText, createDownload, finishDownload, appendChaptersToDownloads, userDownloadDir };
