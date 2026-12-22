'use strict';
/**
 * Evil Novel — sinais de acesso recorrente.
 *
 * Registra acessos a obras (visualização, leitura, download, favorito) e
 * consultas de busca. A partir dos padrões recorrentes (mesmo usuário volta
 * a uma obra/termo ou vários usuários acessam a mesma obra/termo), o serviço
 * de descoberta:
 *   1. atualiza primeiro as obras recorrentes na fonte oficial;
 *   2. busca novidades usando os termos e preferências recorrentes;
 *   3. aplica um impulso de prioridade nos resultados da API de busca.
 *
 * Nenhum IP bruto é armazenado: usuários anônimos usam um hash curto.
 */
const crypto = require('node:crypto');
const { db } = require('./db');
const { clientIp } = require('./client-ip');

const KINDS = new Set(['view', 'read', 'search', 'download', 'bookmark']);
const WORK_KINDS = ['view', 'read', 'download', 'bookmark'];

function userKeyFor(req) {
  if (req?.user?.id) return `u:${req.user.id}`;
  const ip = clientIp(req);
  return 'a:' + crypto.createHash('sha256').update(`evilnovel-access:${ip}`).digest('hex').slice(0, 16);
}

function normalizeQuery(value) {
  return String(value || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9+#\s-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function recentDuplicate(novelId, kind, userKey, windowMinutes = 15) {
  if (!novelId) return false;
  const row = db.prepare(`
    SELECT 1 AS x FROM work_accesses
    WHERE novel_id = ? AND kind = ? AND user_key = ?
      AND created_at >= datetime('now', ?)
    LIMIT 1`).get(novelId, kind, userKey, `-${windowMinutes} minutes`);
  return !!row;
}

/** Registra um acesso a uma obra existente. Ignora duplicatas próximas. */
function recordAccess({ novelId = null, sourceId = null, kind = 'view', userKey = 'anon', query = '' }) {
  if (!KINDS.has(kind) || kind === 'search') return false;
  try {
    const nid = novelId ? Number(novelId) : null;
    if (nid && recentDuplicate(nid, kind, userKey)) return false;
    let sid = sourceId || null;
    if (nid && !sid) {
      const row = db.prepare('SELECT source_id FROM novels WHERE id = ?').get(nid);
      sid = row?.source_id || null;
    }
    db.prepare(`
      INSERT INTO work_accesses (novel_id, source_id, kind, query, user_key)
      VALUES (?, ?, ?, ?, ?)`)
      .run(nid, sid, kind, String(query || '').slice(0, 120), String(userKey || 'anon').slice(0, 80));
    return true;
  } catch (error) {
    return false;
  }
}

/** Registra uma consulta de busca normalizada (recorrente quando repetida). */
function recordSearch({ query, userKey = 'anon' }) {
  const q = normalizeQuery(query);
  if (q.length < 2) return false;
  try {
    const recent = db.prepare(`
      SELECT 1 AS x FROM work_accesses
      WHERE kind = 'search' AND query = ? AND user_key = ?
        AND created_at >= datetime('now', '-2 minutes')
      LIMIT 1`).get(q, userKey);
    if (recent) return false;
    db.prepare(`
      INSERT INTO work_accesses (novel_id, source_id, kind, query, user_key)
      VALUES (NULL, NULL, 'search', ?, ?)`).run(q, String(userKey || 'anon').slice(0, 80));
    return true;
  } catch (error) {
    return false;
  }
}

/**
 * Agrega os sinais recorrentes dos últimos N dias.
 * - queries: termos buscados 2+ vezes;
 * - works: obras acessadas 2+ vezes ou por 2+ usuários distintos;
 * - genres/types: preferências implícitas extraídas dos acessos.
 */
function getAccessSignals({ days = 45, limit = 8 } = {}) {
  const span = Math.max(1, Math.min(365, Number(days) || 45));
  const since = `-${span} days`;
  const max = Math.max(1, Math.min(30, Number(limit) || 8));

  const queries = db.prepare(`
    SELECT query, COUNT(*) AS hits, COUNT(DISTINCT user_key) AS users, MAX(created_at) AS last_at
    FROM work_accesses
    WHERE kind = 'search' AND query != '' AND created_at >= datetime('now', ?)
    GROUP BY query
    HAVING hits >= 2
    ORDER BY (COUNT(DISTINCT user_key) * 3 + COUNT(*)) DESC, last_at DESC
    LIMIT ?`).all(since, max);

  const works = db.prepare(`
    SELECT a.novel_id, n.title, n.type, n.is_adult, n.source_id, n.provider, n.slug,
           COUNT(*) AS hits, COUNT(DISTINCT a.user_key) AS users,
           COUNT(DISTINCT substr(a.created_at, 1, 10)) AS days,
           MAX(a.created_at) AS last_at,
           (COUNT(DISTINCT a.user_key) * 3
            + COUNT(DISTINCT substr(a.created_at, 1, 10)) * 2
            + COUNT(*)) AS score
    FROM work_accesses a
    JOIN novels n ON n.id = a.novel_id
    WHERE a.novel_id IS NOT NULL
      AND a.kind IN (${WORK_KINDS.map(() => '?').join(',')})
      AND a.created_at >= datetime('now', ?)
    GROUP BY a.novel_id
    HAVING hits >= 2 OR users >= 2
    ORDER BY score DESC, last_at DESC
    LIMIT ?`).all(...WORK_KINDS, since, max);

  const genres = db.prepare(`
    SELECT g.slug, g.name, COUNT(*) AS score
    FROM work_accesses a
    JOIN novel_genres ng ON ng.novel_id = a.novel_id
    JOIN genres g ON g.id = ng.genre_id
    WHERE a.novel_id IS NOT NULL
      AND a.kind IN (${WORK_KINDS.map(() => '?').join(',')})
      AND a.created_at >= datetime('now', ?)
    GROUP BY g.slug, g.name
    ORDER BY score DESC LIMIT 10`).all(...WORK_KINDS, since);

  const types = db.prepare(`
    SELECT n.type, COUNT(*) AS score
    FROM work_accesses a
    JOIN novels n ON n.id = a.novel_id
    WHERE a.novel_id IS NOT NULL
      AND a.kind IN (${WORK_KINDS.map(() => '?').join(',')})
      AND a.created_at >= datetime('now', ?)
    GROUP BY n.type
    ORDER BY score DESC LIMIT 6`).all(...WORK_KINDS, since);

  return {
    queries: queries.map(q => ({ ...q, score: q.users * 3 + q.hits })),
    works,
    sourceIds: works.map(w => w.source_id).filter(Boolean),
    genres,
    types,
    days: span,
    generatedAt: new Date().toISOString(),
  };
}

/** Mantém a tabela de acessos enxuta (chamado no ciclo de sincronização). */
function pruneAccesses({ days = 120 } = {}) {
  try {
    const span = Math.max(7, Math.min(730, Number(days) || 120));
    const info = db.prepare('DELETE FROM work_accesses WHERE created_at < datetime(\'now\', ?)').run(`-${span} days`);
    return Number(info.changes) || 0;
  } catch (error) {
    return 0;
  }
}

module.exports = {
  userKeyFor, normalizeQuery, recordAccess, recordSearch, getAccessSignals, pruneAccesses,
};
