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
 *  - Sincronização automática diária às 06:00 (America/Sao_Paulo) + gatilhos
 *    manuais (admin e usuário).
 */
const fs = require('node:fs');
const path = require('node:path');
const runtime = require('./runtime');
const { db, now, slugify, uniqueSlug, setNovelGenres, getGenreBySlug, allGenres, transaction } = require('./db');
const config = require('./config');
const { discovery: logDiscovery } = require('./logger');
const { computeProfile } = require('./prefs');
const ai = require('./ai-provider');
const catalog = require('./catalog-provider');
const accessSignals = require('./access-signals');

const WORK_TYPES = ['Novel', 'Light Novel', 'Web Novel', 'Original', 'Manga', 'Manhwa', 'Manhua', 'Fanfic', 'Comic'];

const DATA_DIR = runtime.isWorker() ? '' : (process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, '..', 'data'));
const DOWNLOADS_DIR = runtime.isWorker() ? '' : path.join(DATA_DIR, 'downloads');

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

const ADULT_HINTS = ['adult', 'adulto', 'smut', 'hentai', 'ecchi', '18+', 'erótica', 'erotica', 'porn', '+18', 'mature', 'nsfw'];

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
    coverUrl: String(pick(item, 'cover_url', 'cover', 'image', 'thumbnail', 'img') || ''),
    genres,
    isAdult,
    sourceId: String(pick(item, 'source_id', 'id', 'novel_id', 'slug', 'uid') || `idx-${Date.now()}-${index}`),
    sourceUrl: String(pick(item, 'source_url', 'url', 'canonical_url', 'link') || ''),
    contentUrl: String(pick(item, 'content_url', 'text_url') || ''),
    sourceDownloads: Number(pick(item, 'source_downloads', 'download_count') || 0),
    provider: String(pick(item, 'provider', 'source_provider') || ''),
    sourceUpdatedAt: pick(item, 'source_updated_at', 'sourceUpdatedAt', 'updatedAt', 'modifyDate') || null,
    language: String(pick(item, 'language', 'lang') || 'en').slice(0, 12),
    status: /complete|finaliz/i.test(String(pick(item, 'status') || '')) ? 'Completed' : 'Ongoing',
    type: WORK_TYPES.includes(pick(item, 'type', 'origin')) ? pick(item, 'type', 'origin') : 'Novel',
    chapters,
  };
}

const genreIdBySlug = () => Object.fromEntries(allGenres.all().map(g => [g.slug.toLowerCase(), g.id]));

/** Resolve nomes de gênero para IDs, criando tags novas quando a fonte trouxer um gênero inédito. */
function resolveGenreIds(genres, ids = genreIdBySlug()) {
  const out = new Set();
  for (const raw of Array.isArray(genres) ? genres : []) {
    const name = String(raw || '').trim();
    if (!name) continue;
    const slug = slugify(name);
    let gid = ids[slug] || ids[name.toLowerCase()];
    if (!gid) {
      if (!getGenreBySlug.get(slug)) {
        db.prepare('INSERT OR IGNORE INTO genres (slug, name) VALUES (?, ?)').run(slug, name);
        ids[slug] = getGenreBySlug.get(slug)?.id;
      }
      gid = getGenreBySlug.get(slug)?.id;
    }
    if (gid) out.add(gid);
  }
  return [...out];
}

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
    if (norm.refresh && norm.genres?.length) {
      const current = db.prepare('SELECT genre_id FROM novel_genres WHERE novel_id = ?').all(existing.id).map(r => r.genre_id);
      const merged = resolveGenreIds(norm.genres, ids);
      if (merged.some(id => !current.includes(id))) setNovelGenres(existing.id, [...new Set([...current, ...merged])]);
    }
    db.prepare(`
      UPDATE novels SET
        description = CASE WHEN ? != '' AND (description = '' OR ? = 1) THEN ? ELSE description END,
        cover_url = CASE WHEN ? != '' AND (cover_url = '' OR ? = 1) THEN ? ELSE cover_url END,
        source_id = CASE WHEN ? != '' THEN ? ELSE source_id END,
        source_url = CASE WHEN ? != '' THEN ? ELSE COALESCE(NULLIF(source_url, ''), ?) END,
        content_url = COALESCE(NULLIF(content_url, ''), ?),
        source_downloads = MAX(source_downloads, ?),
        is_adult = MAX(is_adult, ?),
        provider = CASE WHEN ? != '' THEN ? ELSE provider END,
        source_updated_at = COALESCE(?, source_updated_at),
        updated_at = CASE WHEN ? = 1 THEN ? ELSE updated_at END,
        language = COALESCE(NULLIF(?, ''), language)
      WHERE id = ?`)
      .run(
        norm.description || '', norm.refresh ? 1 : 0, norm.description || '',
        norm.coverUrl || '', norm.refresh ? 1 : 0, norm.coverUrl || '',
        norm.sourceId, norm.sourceId,
        norm.sourceUrl || '', norm.sourceUrl || '', norm.sourceUrl || null,
        norm.contentUrl || null,
        norm.sourceDownloads || 0,
        norm.isAdult ? 1 : 0,
        norm.provider || '', norm.provider || '',
        norm.sourceUpdatedAt || null,
        norm.refresh ? 1 : 0, now(),
        norm.language || '',
        existing.id
      );
    return { novelId: existing.id, created: false, chaptersAdded: added };
  }

  const slug = uniqueSlug('novels', baseSlug);
  const info = db.prepare(`
    INSERT INTO novels (slug, title, alt_title, author_name, artist, description, cover_url, status, type, language, owner_id, views, published, is_adult, source, source_id, source_url, content_url, source_downloads, provider, source_updated_at, discovered_at, updated_at)
    VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?, NULL, 0, 1, ?, 'api', ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(slug, norm.title, norm.altTitle || '', norm.author || 'Autor desconhecido', norm.description || '', norm.coverUrl || '',
      ['Ongoing', 'Completed', 'Hiatus', 'Dropped'].includes(norm.status) ? norm.status : 'Ongoing',
      WORK_TYPES.includes(norm.type) ? norm.type : 'Novel', norm.language || 'en',
      norm.isAdult ? 1 : 0, norm.sourceId, norm.sourceUrl || null, norm.contentUrl || null, norm.sourceDownloads || 0,
      norm.provider || '', norm.sourceUpdatedAt || null, now(), now());
  const novelId = Number(info.lastInsertRowid);

  const gids = resolveGenreIds(norm.genres, ids);
  if (gids.length) setNovelGenres(novelId, gids);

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
  try {
    return transaction(() => importWorkRecord(norm));
  } catch (error) {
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
    transaction(() => {
      const existing = db.prepare('SELECT COUNT(*) AS count FROM chapters WHERE novel_id = ?').get(novel.id).count;
      if (!existing) {
        const insert = db.prepare(`INSERT INTO chapters (novel_id, number, title, content, status, word_count, published_at, updated_at)
          VALUES (?, ?, ?, ?, 'published', ?, ?, ?)`);
        for (const chapter of chapters) {
          insert.run(novel.id, chapter.number, chapter.title, chapter.content, chapter.content.split(/\s+/).filter(Boolean).length, now(), now());
        }
        db.prepare('UPDATE novels SET updated_at = ? WHERE id = ?').run(now(), novel.id);
      }
    });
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

function ensureDownloadTables() {
  db.exec(`CREATE TABLE IF NOT EXISTS download_files (
    user_id INTEGER NOT NULL,
    novel_id INTEGER NOT NULL,
    filename TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    content TEXT NOT NULL,
    PRIMARY KEY (user_id, novel_id, filename)
  )`);
}

/** Cria a cópia hospedada da obra para o usuário (um arquivo JSON por capítulo). */
function createDownload(userId, novel) {
  const chapters = db.prepare("SELECT * FROM chapters WHERE novel_id = ? AND status = 'published' ORDER BY number ASC").all(novel.id);
  if (!chapters.length) return { ok: false, error: 'Esta obra não tem capítulos publicados para baixar.' };

  let size = 0;
  if (runtime.isWorker()) {
    ensureDownloadTables();
    transaction(() => {
      db.prepare('DELETE FROM download_files WHERE user_id = ? AND novel_id = ?').run(userId, novel.id);
      const insert = db.prepare('INSERT INTO download_files (user_id, novel_id, filename, size_bytes, content) VALUES (?, ?, ?, ?, ?)');
      for (const c of chapters) {
        const payload = JSON.stringify({ number: c.number, title: c.title, content: c.content });
        const bytes = Buffer.byteLength(payload);
        insert.run(userId, novel.id, `chapter-${c.number}.json`, bytes, payload);
        size += bytes;
      }
      db.prepare(`
        INSERT INTO downloads (user_id, novel_id, size_bytes, files, last_chapter, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (user_id, novel_id) DO UPDATE SET
          size_bytes = excluded.size_bytes, files = excluded.files, created_at = excluded.created_at`)
        .run(userId, novel.id, size, chapters.length, 0, now());
    });
  } else {
    const dir = userDownloadDir(userId, novel.id);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });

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
  }
  logDiscovery({ op: 'download', status: 'ok', target: novel.title, user: userId, files: chapters.length, sizeBytes: size });
  return { ok: true, size, files: chapters.length };
}

/** Capítulos novos (importados depois) entram nas cópias hospedadas ativas. */
function appendChaptersToDownloads(novelId) {
  const actives = db.prepare('SELECT user_id FROM downloads WHERE novel_id = ?').all(novelId);
  if (!actives.length) return;
  const chapters = db.prepare("SELECT * FROM chapters WHERE novel_id = ? AND status = 'published' ORDER BY number ASC").all(novelId);
  if (runtime.isWorker()) {
    ensureDownloadTables();
    for (const a of actives) {
      const existing = db.prepare('SELECT filename, size_bytes FROM download_files WHERE user_id = ? AND novel_id = ?').all(a.user_id, novelId);
      const have = new Map(existing.map(row => [row.filename, Number(row.size_bytes)]));
      const insert = db.prepare('INSERT INTO download_files (user_id, novel_id, filename, size_bytes, content) VALUES (?, ?, ?, ?, ?)');
      let size = 0, files = 0;
      for (const c of chapters) {
        const filename = `chapter-${c.number}.json`;
        if (!have.has(filename)) {
          const payload = JSON.stringify({ number: c.number, title: c.title, content: c.content });
          const bytes = Buffer.byteLength(payload);
          insert.run(a.user_id, novelId, filename, bytes, payload);
          have.set(filename, bytes);
        }
        size += have.get(filename);
        files++;
      }
      db.prepare('UPDATE downloads SET size_bytes = ?, files = ? WHERE user_id = ? AND novel_id = ?')
        .run(size, files, a.user_id, novelId);
    }
    return;
  }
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
  if (runtime.isWorker()) {
    ensureDownloadTables();
    transaction(() => {
      db.prepare('DELETE FROM download_files WHERE user_id = ? AND novel_id = ?').run(userId, novelId);
      db.prepare('DELETE FROM downloads WHERE user_id = ? AND novel_id = ?').run(userId, novelId);
    });
  } else {
    fs.rmSync(userDownloadDir(userId, novelId), { recursive: true, force: true });
    db.prepare('DELETE FROM downloads WHERE user_id = ? AND novel_id = ?').run(userId, novelId);
  }

  // Apenas a cópia privada é removida. O catálogo, os comentários, as
  // avaliações e o histórico dos demais leitores nunca são apagados aqui.
  if (novel) logDiscovery({ op: 'download-finish', status: 'ok', target: novel.title, user: userId });
  return { ok: true, pruned: false };
}

/* ---------------- sincronização ---------------- */

/*
 * Atualização diária às 06:00 no horário de São Paulo (UTC-3 desde 2019, sem
 * horário de verão) = 09:00 UTC. A função aceita uma data de referência para
 * testes determinísticos.
 */
const DAILY_SYNC_UTC_HOUR = 9;

function nextDailySync(after = new Date()) {
  const base = after instanceof Date ? new Date(after.getTime()) : new Date(after);
  const next = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), DAILY_SYNC_UTC_HOUR, 0, 0, 0));
  if (next.getTime() <= base.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}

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
  provider: w.provider || '',
  sourceUpdatedAt: w.source_updated_at || w.sourceUpdatedAt || null,
  language: w.language || 'en',
  status: w.status,
  type: WORK_TYPES.includes(w.type) ? w.type : 'Novel',
  chapters: Array.isArray(w.chapters) ? w.chapters : [],
});

function priorityFromSignals(signals = {}) {
  return {
    prioritySourceIds: Array.isArray(signals.sourceIds) ? signals.sourceIds.filter(Boolean) : [],
    priorityTypes: Array.isArray(signals.types) ? signals.types.map(t => t?.type).filter(Boolean) : [],
    priorityGenres: Array.isArray(signals.genres) ? signals.genres.map(g => g?.slug || g?.name).filter(Boolean) : [],
  };
}

function safeImport(work) {
  try {
    return importWork(work);
  } catch (error) {
    logDiscovery({ op: 'import', status: 'error', target: work?.title || '', message: error.message });
    return { novelId: null, created: false, chaptersAdded: 0 };
  }
}

async function fetchWorks({
  query = '', limit = 12, genres = [], keywords = [], types = [], includeAdult = true, adultOnly = false,
  prioritySourceIds = [], priorityTypes = [], priorityGenres = [], sources = [],
} = {}) {
  if (config.provider.catalog === 'gutendex') {
    const search = [query, ...keywords].filter(Boolean).join(' ').trim();
    const r = await catalog.searchWorks({
      query: search, limit, genres, types, includeAdult, adultOnly,
      prioritySourceIds, priorityTypes, priorityGenres, sources,
    });
    let works = r.works.map(fromExternalWork);
    if (types.length) works = works.filter(w => types.includes(w.type));
    if (!includeAdult) works = works.filter(w => !w.isAdult);
    if (adultOnly) works = works.filter(w => w.isAdult);
    return { ok: r.ok, works, via: r.provider, providers: r.providers || [], errors: r.errors || [], error: r.error };
  }
  if (config.provider.catalog === 'ai') {
    const r = await ai.searchWorks({ query, limit, genres, keywords });
    if (!r.ok) return { ok: false, works: [] };
    let works = r.works.map(fromExternalWork);
    if (types.length) works = works.filter(w => types.includes(w.type));
    if (!includeAdult) works = works.filter(w => !w.isAdult);
    if (adultOnly) works = works.filter(w => w.isAdult);
    return { ok: true, works, via: 'IA (não verificado)' };
  }
  const res = await providerCall({ q: query, limit, adult: 'include' });
  if (!res.ok) return { ok: false, works: [] };
  let works = extractList(res.data).map(normalizeWork).filter(Boolean);
  if (types.length) works = works.filter(w => types.includes(w.type));
  if (!includeAdult) works = works.filter(w => !w.isAdult);
  if (adultOnly) works = works.filter(w => w.isAdult);
  return { ok: true, works, via: 'REST' };
}

/** Atualiza metadados das obras com acessos recorrentes usando a fonte oficial. */
async function refreshRecurringWorks({ signals = null, limit = 6, matchQuery = '' } = {}) {
  const sig = signals || accessSignals.getAccessSignals({ days: 45, limit: 12 });
  const norm = text => String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  let candidates = (sig.works || []).filter(w => w.source_id && /^(gutenberg|openlibrary|anilist|mangadex|wattpad|squidgeworld|portkey|mediaminer|novelping):/.test(w.source_id));
  if (matchQuery) {
    const tokens = norm(matchQuery).split(/\s+/).filter(t => t.length > 1);
    if (tokens.length) candidates = candidates.filter(w => tokens.some(t => norm(w.title).includes(t)));
  }
  let updated = 0;
  for (const w of candidates.slice(0, Math.max(1, Math.min(12, Number(limit) || 6)))) {
    try {
      const details = await catalog.getWorkDetails(w.source_id);
      if (!details.ok) continue;
      if (details.work) {
        const res = safeImport({ ...fromExternalWork(details.work), refresh: true, chapters: [] });
        if (res.novelId) updated++;
      } else if (details.description) {
        const info = db.prepare(`
          UPDATE novels SET description = ?, updated_at = ?
          WHERE source_id = ? AND description != ?`).run(details.description, now(), w.source_id, details.description);
        if (Number(info.changes) > 0) updated++;
      }
    } catch (error) {
      logDiscovery({ op: 'recurring-update', status: 'error', target: w.title || w.source_id, message: error.message });
    }
  }
  if (updated) logDiscovery({ op: 'recurring-update', status: 'ok', updated });
  return updated;
}

/**
 * Catálogo geral: obras populares/recentes de todas as fontes, incluindo
 * manhwas/manhuas/quadrinhos, fanfics, light novels e conteúdo +18.
 */
async function syncCatalog({ genreLimit = 4, perGenre = 4 } = {}) {
  const signals = accessSignals.getAccessSignals({ days: 45, limit: 10 });
  const priority = priorityFromSignals(signals);
  let added = 0;
  const ingest = list => { for (const w of list || []) if (safeImport(w).created) added++; };

  const r = await fetchWorks({ query: '', limit: 18, includeAdult: true, ...priority });
  if (!r.ok) return { added: 0, updated: 0, via: 'erro', ok: false, error: r.error || 'Falha no catálogo.' };
  const via = r.via;
  ingest(r.works);
  let failures = 0;

  // Passes focados nos tipos pedidos, em obras +18, no arquivo nichado Portkey,
  // nas fanfics multi-fandom/multi-mídia do SquidgeWorld Archive, no arquivo
  // underground multi-fandom do MediaMiner e nas novels/fanfics do NovelPing.
  const focusPasses = [
    { types: ['Manhwa', 'Manhua', 'Comic'], limit: 10 },
    { types: ['Fanfic', 'Light Novel', 'Web Novel'], limit: 10 },
    { adultOnly: true, limit: 10 },
    { query: 'adult', types: ['Fanfic'], limit: 6 },
    { types: ['Fanfic'], limit: 12, sources: ['portkey'] },
    { adultOnly: true, types: ['Fanfic'], limit: 8, sources: ['portkey'] },
    { types: ['Fanfic'], limit: 12, sources: ['mediaminer'] },
    { adultOnly: true, types: ['Fanfic'], limit: 8, sources: ['mediaminer'] },
    { types: ['Fanfic'], limit: 12, sources: ['squidgeworld'] },
    { adultOnly: true, types: ['Fanfic'], limit: 8, sources: ['squidgeworld'] },
    { types: ['Fanfic'], limit: 12, sources: ['novelping'] },
    { adultOnly: true, types: ['Fanfic'], limit: 8, sources: ['novelping'] },
  ];
  for (const pass of focusPasses) {
    try {
      const res = await fetchWorks({ query: '', limit: 8, includeAdult: true, ...pass, ...priority });
      if (!res.ok) { failures++; continue; }
      ingest(res.works);
    } catch (error) {
      failures++;
      logDiscovery({ op: 'catalog-sync', status: 'error', message: error.message });
    }
  }

  const preferred = ['Fantasia', 'Romance', 'Ficção Científica', 'Mistério', 'Aventura', 'Clássicos'];
  const genres = preferred.map(name => allGenres.all().find(g => g.name === name)).filter(Boolean).slice(0, genreLimit);
  for (const g of genres) {
    try {
      const res = await fetchWorks({ query: '', limit: perGenre, genres: [g.name], includeAdult: true, ...priority });
      if (!res.ok) { failures++; continue; }
      ingest(res.works);
    } catch (error) {
      failures++;
      logDiscovery({ op: 'catalog-sync', status: 'error', message: error.message });
    }
  }

  const updated = await refreshRecurringWorks({ signals, limit: 4 });
  return { added, updated, via, ok: true, partial: failures > 0, failures };
}

/**
 * Descoberta guiada por acessos recorrentes: atualiza obras recorrentes e
 * busca novidades com os termos, gêneros e tipos mais acessados.
 */
async function syncByAccessSignals({ signals = null } = {}) {
  const sig = signals || accessSignals.getAccessSignals({ days: 45, limit: 10 });
  const priority = priorityFromSignals(sig);
  let added = 0;
  const updated = await refreshRecurringWorks({ signals: sig, limit: 6 });

  const queries = [...new Set((sig.queries || []).map(q => q.query).filter(Boolean))].slice(0, 3);
  for (const query of queries) {
    try {
      const r = await fetchWorks({ query, limit: 8, includeAdult: true, ...priority });
      if (r.ok) for (const w of r.works) if (safeImport(w).created) added++;
    } catch (error) {
      logDiscovery({ op: 'access-discovery', status: 'error', query, message: error.message });
    }
  }

  const genres = [...new Set((sig.genres || []).map(g => g.name).filter(Boolean))].slice(0, 2);
  for (const genre of genres) {
    try {
      const r = await fetchWorks({ query: '', limit: 6, genres: [genre], includeAdult: true, ...priority });
      if (r.ok) for (const w of r.works) if (safeImport(w).created) added++;
    } catch (error) {
      logDiscovery({ op: 'access-discovery', status: 'error', genre, message: error.message });
    }
  }

  const topType = (sig.types || [])[0]?.type;
  if (topType && WORK_TYPES.includes(topType)) {
    try {
      const r = await fetchWorks({ query: '', limit: 6, types: [topType], includeAdult: true, ...priority });
      if (r.ok) for (const w of r.works) if (safeImport(w).created) added++;
    } catch (error) {
      logDiscovery({ op: 'access-discovery', status: 'error', type: topType, message: error.message });
    }
  }

  if (queries.length || genres.length || updated) {
    logDiscovery({ op: 'access-discovery', status: 'ok', queries: queries.length, genres: genres.length, added, updated });
  }
  return { ok: true, added, updated, queries: queries.length, genres: genres.length };
}

/** Recomendações de um usuário: perfil explícito + acessos recorrentes. */
async function syncForUser(userId, { limit = 6 } = {}) {
  const profile = computeProfile(userId);
  const signals = accessSignals.getAccessSignals({ days: 45, limit: 8 });
  const priority = priorityFromSignals(signals);
  const recurringQuery = (signals.queries || [])[0]?.query || '';
  const query = profile.keywords.slice(0, 2).join(' ').trim() || recurringQuery;
  const genres = [...new Set([
    ...profile.genres.slice(0, 3),
    ...(signals.genres || []).slice(0, 2).map(g => g.slug),
  ])].filter(Boolean);
  const r = await fetchWorks({
    query,
    limit,
    genres,
    includeAdult: profile.allowAdult,
    prioritySourceIds: priority.prioritySourceIds,
    priorityTypes: priority.priorityTypes,
    priorityGenres: priority.priorityGenres,
  });
  if (!r.ok) return { ok: false, added: 0, error: r.error || 'Falha ao consultar o catálogo.' };
  let added = 0;
  for (const w of r.works) {
    if (w.isAdult && !profile.allowAdult) continue;
    if (safeImport(w).created) added++;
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
    let worksUpdated = cat.updated || 0;
    const accessResult = await syncByAccessSignals();
    worksAdded += accessResult.added;
    worksUpdated += accessResult.updated;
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
    accessSignals.pruneAccesses({ days: 120 });
    const next = nextDailySync();
    const status = cat.partial ? 'parcial' : 'ok';
    const message = `Sincronização ${status} em ${((Date.now() - startedAt) / 1000).toFixed(1)}s via ${cat.via}: ${worksAdded} obra(s) nova(s), ${worksUpdated} atualizada(s), ${accessResult.queries} busca(s) recorrente(s) usada(s).`;
    db.prepare('UPDATE sync_state SET last_run = ?, next_run = ?, last_status = ?, works_added = ?, works_updated = ?, chapters_added = ?, message = ? WHERE id = 1')
      .run(now(), next.toISOString(), status, worksAdded, worksUpdated, chaptersAdded, message);
    logDiscovery({ op: 'catalog-sync', status: 'ok', worksAdded, worksUpdated, chaptersAdded, via: cat.via, partial: !!cat.partial, signals: { queries: accessResult.queries, genres: accessResult.genres } });
    return { ok: true, worksAdded, worksUpdated, chaptersAdded, partial: !!cat.partial };
  } catch (error) {
    db.prepare('UPDATE sync_state SET last_run = ?, last_status = ?, message = ? WHERE id = 1').run(now(), 'falhou', error.message);
    logDiscovery({ op: 'catalog-sync', status: 'error', message: error.message });
    return { ok: false, message: error.message };
  } finally {
    syncing = false;
  }
}

async function searchAndImport(query, limit = 12, options = {}) {
  const signals = accessSignals.getAccessSignals({ days: 45, limit: 12 });
  const priority = { ...priorityFromSignals(signals), ...(options.priority || {}) };
  let updated = 0;
  if (options.refresh !== false) updated = await refreshRecurringWorks({ signals, limit: 2, matchQuery: query });
  const r = await fetchWorks({
    query,
    limit,
    genres: options.genres || [],
    types: options.types || [],
    includeAdult: options.includeAdult !== false,
    adultOnly: options.adultOnly === true,
    ...priority,
  });
  if (!r.ok) return { ok: false, added: 0, updated, count: 0, error: r.error || 'Falha na consulta.' };
  let added = 0;
  for (const work of r.works) {
    if (options.includeAdult === false && work.isAdult) continue;
    if (safeImport(work).created) added++;
  }
  return { ok: true, added, updated, count: r.works.length, provider: r.via, providers: r.providers || [] };
}

/** Consulta ao vivo (API de busca): prioriza obras recorrentes e usa sinais de acesso no ranking. */
async function searchCatalog({ query = '', limit = 12, types = [], includeAdult = true, adultOnly = false, refreshRecurring = true, sources = [] } = {}) {
  const signals = accessSignals.getAccessSignals({ days: 45, limit: 12 });
  const priority = priorityFromSignals(signals);
  let updated = 0;
  if (refreshRecurring) updated = await refreshRecurringWorks({ signals, limit: 2, matchQuery: query });
  const r = await catalog.searchWorks({
    query,
    limit,
    types,
    includeAdult,
    adultOnly,
    sources,
    prioritySourceIds: priority.prioritySourceIds,
    priorityTypes: priority.priorityTypes,
    priorityGenres: priority.priorityGenres,
  });
  return {
    ...r,
    updated,
    signals: {
      queries: (signals.queries || []).length,
      works: (signals.works || []).length,
      genres: (signals.genres || []).length,
      types: (signals.types || []).length,
      prioritySourceIds: priority.prioritySourceIds.length,
    },
  };
}

module.exports = {
  providerCall, importWork, importWorkRecord, normalizeWork, fromExternalWork,
  searchAndImport, searchCatalog, refreshRecurringWorks, syncByAccessSignals,
  syncAll, syncForUser, syncCatalog, fetchWorks, nextDailySync,
  ensureChapters, splitBookText, createDownload, finishDownload, appendChaptersToDownloads, userDownloadDir,
  WORK_TYPES,
};
