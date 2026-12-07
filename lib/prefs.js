'use strict';
/**
 * Evil Novel — perfil de preferências lido de forma algorítmica.
 *
 * O perfil combina:
 *  1. Preferências explícitas (gêneros/palavras-chave escolhidos e liberação +18);
 *  2. Sinais implícitos de comportamento: obras salvas na biblioteca,
 *     histórico de leitura e avaliações (frequência de gêneros).
 *
 * O resultado alimenta (a) as consultas de descoberta via API — que não
 * aplicam filtro "safe-for-work": obras +18 entram quando o usuário liberou
 * — e (b) o ranking local de "Recomendados para você".
 */
const { db } = require('./db');

/* ---------------- preferências explícitas ---------------- */

function getPreferences(userId) {
  const row = db.prepare('SELECT * FROM preferences WHERE user_id = ?').get(userId);
  // Padrão liberado: sem preferências salvas, +18 vem ligado (sem verificação de idade).
  if (!row) return { genres: [], keywords: [], allowAdult: true, updatedAt: null };
  let genres = [];
  try { genres = JSON.parse(row.genres || '[]'); } catch { /* ignore */ }
  return {
    genres: Array.isArray(genres) ? genres : [],
    keywords: String(row.keywords || '').split(',').map(s => s.trim()).filter(Boolean),
    allowAdult: !!row.allow_adult,
    updatedAt: row.updated_at,
  };
}

function savePreferences(userId, { genres, keywords, allowAdult }) {
  db.prepare(`
    INSERT INTO preferences (user_id, genres, keywords, allow_adult, updated_at)
    VALUES (?, ?, ?, ?, datetime('now'))
    ON CONFLICT (user_id) DO UPDATE SET
      genres = excluded.genres, keywords = excluded.keywords,
      allow_adult = excluded.allow_adult, updated_at = excluded.updated_at`)
    .run(userId, JSON.stringify(genres || []), String(keywords || ''), allowAdult ? 1 : 0);
}

/* ---------------- perfil algorítmico ---------------- */

const GENRE_WEIGHT_SIGNALS = `
  SELECT g.slug AS slug, g.name AS name, COUNT(*) AS hits
  FROM (
    SELECT novel_id FROM bookmarks WHERE user_id = :uid
    UNION ALL
    SELECT novel_id FROM history  WHERE user_id = :uid
    UNION ALL
    SELECT novel_id FROM ratings WHERE user_id = :uid
    UNION ALL
    SELECT novel_id FROM downloads WHERE user_id = :uid
  ) s
  JOIN novel_genres ng ON ng.novel_id = s.novel_id
  JOIN genres g ON g.id = ng.genre_id
  GROUP BY g.slug, g.name`;

/**
 * Monta o perfil completo do usuário.
 * Gêneros explícitos pesam mais (3x) que cada hit implícito;
 * `allowAdult` exige confirmação explícita de idade nas preferências.
 */
function computeProfile(userId) {
  const pref = getPreferences(userId);

  const weights = new Map();
  for (const row of db.prepare(GENRE_WEIGHT_SIGNALS).all({ uid: userId })) {
    weights.set(row.slug, (weights.get(row.slug) || 0) + row.hits);
  }
  const names = new Map();
  for (const row of db.prepare(GENRE_WEIGHT_SIGNALS).all({ uid: userId })) names.set(row.slug, row.name);

  for (const slug of pref.genres) {
    weights.set(slug, (weights.get(slug) || 0) + 3);
  }

  const genreList = [...weights.entries()]
    .sort((a, b) => b[1] - a[1]);

  return {
    userId,
    allowAdult: pref.allowAdult,
    keywords: pref.keywords,
    // slugs ordenados por peso (algorítmico)
    genres: genreList.map(([slug]) => slug),
    weights: genreList.map(([slug, w]) => ({ slug, name: names.get(slug) || slug, weight: w })),
  };
}

/**
 * Pontuação local de uma obra para o perfil (usada em "Para você").
 * Retorna null quando a obra deve ficar fora das recomendações do usuário
 * (ex.: +18 sem liberação explícita).
 */
function scoreNovel(profile, novel, genreSlugs) {
  if (novel.is_adult && !profile.allowAdult) return null;
  let score = 0;
  const slugs = new Set(genreSlugs);
  for (const [slug, w] of profile.weightsMap) {
    if (slugs.has(slug)) score += w;
  }
  // palavras-chave no título/sinopse
  const hay = (novel.title + ' ' + (novel.description || '')).toLowerCase();
  for (const kw of profile.keywords) {
    if (kw && hay.includes(kw.toLowerCase())) score += 5;
  }
  // popularidade leve como desempate
  score += Math.min(5, novel.views / 40000);
  return score;
}

/** Wrapper: pré-computa o mapa de pesos uma vez por request. */
function makeScorer(profile) {
  const weightsMap = new Map(profile.weights.map(w => [w.slug, w.weight]));
  return (novel, genreSlugs) => scoreNovel({ ...profile, weightsMap }, novel, genreSlugs);
}

/** Recomendações locais: top N obras do catálogo para o perfil. */
function recommendFor(profile, limit = 12) {
  const scorer = makeScorer(profile);
  const novels = db.prepare(`
    SELECT n.* FROM novels n WHERE n.published = 1 ORDER BY n.discovered_at DESC, n.updated_at DESC LIMIT 400`).all();
  const genreRows = db.prepare(`
    SELECT novel_id, slug FROM novel_genres ng JOIN genres g ON g.id = ng.genre_id`).all();
  const byNovel = new Map();
  for (const r of genreRows) {
    if (!byNovel.has(r.novel_id)) byNovel.set(r.novel_id, []);
    byNovel.get(r.novel_id).push(r.slug);
  }
  return novels
    .map(n => ({ novel: n, score: scorer(n, byNovel.get(n.id) || []) }))
    .filter(x => x.score !== null && x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(x => x.novel);
}

module.exports = { getPreferences, savePreferences, computeProfile, recommendFor, makeScorer };
