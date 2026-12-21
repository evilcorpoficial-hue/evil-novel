'use strict';
/**
 * Catálogo bibliográfico real — provedor multi-fonte.
 *
 * Fontes públicas (sem chave de API e sem raspar conteúdo protegido):
 *  - Gutendex / Project Gutenberg: livros em domínio público (com texto integral);
 *  - Open Library: fallback e catálogo bibliográfico de livros;
 *  - AniList GraphQL: mangás, manhwas, manhuas, light novels e obras +18;
 *  - MangaDex API: mangás, manhwas, manhuas e quadrinhos (+18 por classificação);
 *  - Wattpad API v3: fanfics e histórias seriadas (conteúdo adulto sinalizado por `mature`).
 *
 * Nenhum título, autor ou sinopse é gerado por IA: tudo é metadado devolvido
 * pela fonte, com `source_id`, `source_url` e `provider` para verificação.
 */
const config = require('./config');
const { discovery: logDiscovery } = require('./logger');

const PROVIDER_NAME = 'Multi-fonte (Gutendex · Open Library · AniList · MangaDex · Wattpad)';
const CACHE_TTL = 5 * 60 * 1000;
const cache = new Map();
const detailsCache = new Map();

const ALL_SOURCES = ['gutendex', 'openlibrary', 'anilist', 'mangadex', 'wattpad'];

const GENRE_TERMS = {
  acao: 'adventure', aventura: 'adventure', comedia: 'humor', drama: 'drama',
  fantasia: 'fantasy', 'ficcao-cientifica': 'science fiction', misterio: 'mystery',
  romance: 'romance', 'slice-of-life': 'domestic fiction', sobrenatural: 'supernatural',
  suspense: 'suspense', terror: 'horror', 'artes-marciais': 'martial arts',
  isekai: 'isekai', magia: 'magic', reencarnacao: 'reincarnation', sistema: 'system',
  urbano: 'urban', 'adulto-18': 'erotic', ecchi: 'ecchi', smut: 'erotic', erotico: 'erotic',
  classicos: 'classics', literatura: 'literature', historia: 'history', poesia: 'poetry',
  filosofia: 'philosophy', infantojuvenil: 'juvenile', manga: 'manga', manhwa: 'manhwa',
  manhua: 'manhua', fanfic: 'fanfiction', quadrinhos: 'comic', esportes: 'sports',
  psicologico: 'psychological', escolar: 'school', mecha: 'mecha', bl: 'boys love',
  gl: 'girls love', harem: 'harem',
};

/* Mapa de gêneros das fontes (inglês/português) para os gêneros do catálogo. */
const GENRE_RULES = [
  [/science[\s-]?fiction|\bsci[\s-]?fi\b|fic[cç][aã]o cient[ií]fica/i, 'Ficção Científica'],
  [/slice of life|\bslice-of-life\b/i, 'Slice of Life'],
  [/martial arts|artes marciais/i, 'Artes Marciais'],
  [/boys'? love|\bboy'?s love\b|\byaoi\b|\bshounen[\s-]?ai\b|\bshounen[\s-]?ai\b/i, 'BL'],
  [/girls'? love|\bgirl'?s love\b|\byuri\b|\bshoujo[\s-]?ai\b/i, 'GL'],
  [/reverse harem|\bharem\b|har[eé]m/i, 'Harém'],
  [/psychological|psicol[oó]gic/i, 'Psicológico'],
  [/school|escolar/i, 'Escolar'],
  [/sports?|esportes?/i, 'Esportes'],
  [/mecha/i, 'Mecha'],
  [/\bmanga\b|mang[aá]/i, 'Mangá'],
  [/\bmanhwa\b/i, 'Manhwa'],
  [/\bmanhua\b/i, 'Manhua'],
  [/fanfic|fanfiction/i, 'Fanfic'],
  [/quadrinhos?|\bcomic(s)?\b/i, 'Quadrinhos'],
  [/\becchi\b/i, 'Ecchi'],
  [/\bsmut\b/i, 'Smut'],
  [/er[oó]tic|adulto|mature|adult only|\b18\+\b|\bnsfw\b/i, 'Adulto (+18)'],
  [/er[oó]tic|erotica|erotic/i, 'Erótico'],
  [/fantasy|fairy|magic|\bmagia\b|supernatural|sobrenatural/i, 'Fantasia'],
  [/mystery|detective|crime|mist[eé]rio/i, 'Mistério'],
  [/horror|ghost|gothic|terror/i, 'Terror'],
  [/thriller|suspense/i, 'Suspense'],
  [/romance|romance|rom[aâ]ntic|courtship|love/i, 'Romance'],
  [/adventure|adventures|voyages|travel|aventura/i, 'Aventura'],
  [/humor|humour|satire|comedy|com[eé]dia/i, 'Comédia'],
  [/drama|tragedy/i, 'Drama'],
  [/action|a[cç][aã]o/i, 'Ação'],
  [/poetry|poems|poesia/i, 'Poesia'],
  [/history|historical|hist[oó]ria/i, 'História'],
  [/philosophy|ethics|filosofia/i, 'Filosofia'],
  [/juvenile|children|child|infantojuvenil/i, 'Infantojuvenil'],
  [/reincarnation|reencarna[cç][aã]o/i, 'Reencarnação'],
  [/isekai/i, 'Isekai'],
  [/system|sistema/i, 'Sistema'],
  [/\burban\b|urbano/i, 'Urbano'],
  [/classics|cl[aá]ssicos?/i, 'Clássicos'],
  [/fiction|literature|novels|literatura/i, 'Literatura'],
];

const TYPE_GENRE = {
  Manga: 'Mangá', Manhwa: 'Manhwa', Manhua: 'Manhua', Fanfic: 'Fanfic', Comic: 'Quadrinhos',
};

const TYPE_WEIGHTS = {
  Novel: 30, 'Light Novel': 24, 'Web Novel': 22, Original: 12,
  Manhwa: 16, Manga: 16, Manhua: 15, Comic: 10, Fanfic: 10,
};

const BOOK_TYPES = new Set(['Novel', 'Light Novel', 'Web Novel', 'Original']);
const ANILIST_TYPES = new Set(['Manga', 'Manhwa', 'Manhua', 'Light Novel', 'Web Novel']);
const MANGADEX_TYPES = new Set(['Manga', 'Manhwa', 'Manhua', 'Comic']);
const WATTPAD_TYPES = new Set(['Fanfic']);

const ANILIST_GENRE_BY_TERM = {
  action: 'Action', adventure: 'Adventure', comedy: 'Comedy', drama: 'Drama',
  fantasy: 'Fantasy', horror: 'Horror', mystery: 'Mystery', romance: 'Romance',
  'slice of life': 'Slice of Life', supernatural: 'Supernatural', suspense: 'Thriller',
  thriller: 'Thriller', sports: 'Sports', mecha: 'Mecha', psychological: 'Psychological',
  'science fiction': 'Sci-Fi', 'sci-fi': 'Sci-Fi', 'sci fi': 'Sci-Fi', ecchi: 'Ecchi',
  'martial arts': 'Action', 'boys love': 'Romance', 'girls love': 'Romance', magic: 'Fantasy',
  isekai: 'Fantasy', 'slice-of-life': 'Slice of Life', 'science-fiction': 'Sci-Fi',
};
const ANILIST_GENRE_BY_SLUG = {
  acao: 'Action', aventura: 'Adventure', comedia: 'Comedy', drama: 'Drama', ecchi: 'Ecchi',
  fantasia: 'Fantasy', 'ficcao-cientifica': 'Sci-Fi', misterio: 'Mystery', romance: 'Romance',
  'slice-of-life': 'Slice of Life', sobrenatural: 'Supernatural', suspense: 'Thriller',
  terror: 'Horror', esportes: 'Sports', mecha: 'Mecha', meca: 'Meca', psicologico: 'Psychological',
  magia: 'Fantasy', isekai: 'Fantasy', 'artes-marciais': 'Action', adulto: 'Ecchi',
  'adulto-18': 'Ecchi', erotico: 'Ecchi', smut: 'Ecchi', bl: 'Romance', gl: 'Romance',
};

const ANILIST_QUERY = `query ($search: String, $country: CountryCode, $format: MediaFormat, $genre: [String], $isAdult: Boolean, $page: Int, $perPage: Int) {
  Page(page: $page, perPage: $perPage) {
    media(type: MANGA, search: $search, countryOfOrigin: $country, format: $format, genre_in: $genre, isAdult: $isAdult, sort: POPULARITY_DESC) {
      id
      title { romaji english native }
      description(asHtml: false)
      genres
      tags { name isMediaSpoiler }
      coverImage { large extraLarge }
      siteUrl
      isAdult
      popularity
      chapters
      volumes
      format
      status
      countryOfOrigin
      updatedAt
      startDate { year }
      staff(perPage: 4, sort: RELEVANCE) { edges { role node { name { full native } } } }
    }
  }
}`;

/* ------------------------------------------------------------------ */
/* utilidades                                                          */
/* ------------------------------------------------------------------ */

function cleanText(value, max = 12000) {
  return String(value || '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim().slice(0, max);
}

function decodeEntities(text) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return String(text || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(Math.min(code, 0x10ffff)) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(Math.min(code, 0x10ffff)) : '';
    })
    .replace(/&([a-z]+);/gi, (match, name) => named[name.toLowerCase()] ?? match);
}

function cleanDescription(value, max = 4000) {
  let text = String(value || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]*>/g, '');
  text = decodeEntities(text);
  return text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
    .slice(0, max);
}

function displayAuthor(author) {
  const name = typeof author === 'string' ? author : author?.name;
  if (!name) return '';
  const parts = String(name).split(',').map(s => s.trim()).filter(Boolean);
  return parts.length === 2 ? `${parts[1]} ${parts[0]}` : String(name);
}

function normalizeTitle(value) {
  return String(value || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function slugOf(value) {
  return String(value || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function mapGenres(rawGenres, { type = '', isAdult = false } = {}) {
  const genres = [];
  const push = name => { if (name && !genres.includes(name)) genres.push(name); };
  for (const raw of Array.isArray(rawGenres) ? rawGenres : []) {
    const value = String(raw || '').trim();
    if (!value) continue;
    for (const [pattern, name] of GENRE_RULES) {
      if (pattern.test(value)) push(name);
    }
  }
  if (TYPE_GENRE[type]) push(TYPE_GENRE[type]);
  if (isAdult) push('Adulto (+18)');
  return genres.slice(0, 6);
}

function mapStatus(raw, fallback = 'Ongoing') {
  const value = String(raw || '').toLowerCase();
  if (/complete|finished|finaliz/.test(value)) return 'Completed';
  if (/hiatus|pausa/.test(value)) return 'Hiatus';
  if (/cancel|drop|abandon/.test(value)) return 'Dropped';
  return fallback;
}

function sourcePrefix(sourceId) {
  return String(sourceId || '').split(':')[0].toLowerCase();
}

/* ------------------------------------------------------------------ */
/* HTTP                                                                */
/* ------------------------------------------------------------------ */

async function fetchJson(url, { timeoutMs = 7000, method = 'GET', headers = {}, body } = {}) {
  const limit = Math.max(2000, Math.min(Number(config.provider.timeoutMs) || 15000, timeoutMs));
  const response = await fetch(url, {
    method,
    headers: {
      Accept: 'application/json',
      'User-Agent': 'EvilNovel/1.0 (bibliographic catalog; metadata only)',
      ...headers,
    },
    body,
    signal: AbortSignal.timeout(limit),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${text.slice(0, 160).replace(/\s+/g, ' ')}`);
  try { return JSON.parse(text); }
  catch { throw new Error('A fonte devolveu uma resposta que não é JSON válido.'); }
}

/* ------------------------------------------------------------------ */
/* Gutendex / Project Gutenberg                                        */
/* ------------------------------------------------------------------ */

function genresOfBook(book) {
  const haystack = [...(book.subjects || []), ...(book.bookshelves || [])].join(' · ');
  const genres = [];
  for (const [pattern, name] of GENRE_RULES) {
    if (pattern.test(haystack) && !genres.includes(name)) genres.push(name);
    if (genres.length === 5) break;
  }
  if (/Category: Classics|Best Books Ever|Harvard Classics/i.test(haystack) && !genres.includes('Clássicos')) {
    genres.unshift('Clássicos');
  }
  return genres.slice(0, 5);
}

function textUrl(book) {
  const formats = book.formats || {};
  const entries = Object.entries(formats);
  const plain = entries.find(([mime, url]) => mime.startsWith('text/plain') && /charset=utf-8/i.test(mime) && /^https:/.test(url || ''))
    || entries.find(([mime, url]) => mime.startsWith('text/plain') && /^https:/.test(url || ''));
  return plain?.[1] || '';
}

function normalize(book) {
  if (!book?.id || !book?.title || book.media_type !== 'Text') return null;
  const authors = Array.isArray(book.authors) ? book.authors.map(displayAuthor).filter(Boolean) : [];
  const summary = cleanDescription(book.summaries?.[0] || '')
    .replace(/\s*\(This is an automatically generated summary\.?\)\s*$/i, '')
    .replace(/^"|"$/g, '');
  const genres = genresOfBook(book);
  const adult = /erotic|sexual|adult only/i.test([...(book.subjects || []), ...(book.bookshelves || [])].join(' '));
  return {
    title: cleanText(book.title, 500),
    alt_title: '',
    author: authors.join(', ') || 'Autor desconhecido',
    description: summary || 'Obra catalogada no Project Gutenberg. Consulte a ficha e a disponibilidade do texto na fonte oficial.',
    genres,
    is_adult: adult,
    status: 'Completed',
    type: 'Novel',
    language: book.languages?.[0] || 'en',
    cover_url: /^https:/.test(book.formats?.['image/jpeg'] || '') ? book.formats['image/jpeg'] : '',
    source_url: `https://www.gutenberg.org/ebooks/${book.id}`,
    source_id: `gutenberg:${book.id}`,
    content_url: textUrl(book),
    source_downloads: Number(book.download_count) || 0,
    source_updated_at: null,
    provider: 'Gutendex',
    verified: true,
  };
}

function normalizeOpenLibrary(book) {
  if (!book?.key || !book?.title) return null;
  const subjects = Array.isArray(book.subject) ? book.subject : [];
  const haystack = subjects.join(' · ');
  const genres = [];
  for (const [pattern, name] of GENRE_RULES) {
    if (pattern.test(haystack) && !genres.includes(name)) genres.push(name);
    if (genres.length === 5) break;
  }
  const workKey = String(book.key).startsWith('/works/') ? String(book.key) : `/works/${book.key}`;
  const downloadCount = Number(book.ratings_count) || 0;
  return {
    title: cleanText(book.title, 500), alt_title: '',
    author: Array.isArray(book.author_name) && book.author_name.length ? book.author_name.slice(0, 3).join(', ') : 'Autor desconhecido',
    description: '', genres: genres.slice(0, 5), is_adult: /erotic|adult only/i.test(haystack),
    status: 'Completed', type: 'Novel', language: book.language?.[0] || 'en',
    cover_url: book.cover_i ? `https://covers.openlibrary.org/b/id/${book.cover_i}-L.jpg` : '',
    source_url: `https://openlibrary.org${workKey}`,
    source_id: `openlibrary:${workKey.split('/').pop()}`,
    content_url: '', source_downloads: downloadCount, source_updated_at: null,
    provider: 'Open Library', verified: true,
    first_publish_year: book.first_publish_year || null,
    edition_count: Number(book.edition_count) || 0,
  };
}

async function searchGutendex({ query = '', limit = 12, genreTerm = '', includeAdult = true } = {}) {
  const url = new URL(config.provider.catalogUrl);
  const q = cleanText(query, 180);
  if (q) url.searchParams.set('search', q);
  if (genreTerm) url.searchParams.set('topic', genreTerm);
  url.searchParams.set('copyright', 'false');
  const data = await fetchJson(url, { timeoutMs: 6500 });
  let works = (data.results || []).map(normalize).filter(Boolean);
  if (!includeAdult) works = works.filter(w => !w.is_adult);
  return { works, total: Number(data.count) || works.length, provider: 'Gutendex' };
}

async function searchOpenLibrary({ query = '', limit = 12, genreTerm = '', includeAdult = true } = {}) {
  const url = new URL('https://openlibrary.org/search.json');
  const q = cleanText(query, 180) || (genreTerm ? `subject:${genreTerm}` : 'subject:fiction');
  url.searchParams.set('q', q);
  url.searchParams.set('limit', String(limit));
  if (!query) url.searchParams.set('sort', 'rating');
  url.searchParams.set('fields', 'key,title,author_name,cover_i,first_publish_year,subject,language,edition_count,ratings_count');
  const data = await fetchJson(url, { timeoutMs: 7000 });
  let works = (data.docs || []).map(normalizeOpenLibrary).filter(Boolean);
  if (!includeAdult) works = works.filter(w => !w.is_adult);
  return { works, total: Number(data.numFound) || works.length, provider: 'Open Library' };
}

/* ------------------------------------------------------------------ */
/* AniList (mangá / manhwa / manhua / light novel / +18)               */
/* ------------------------------------------------------------------ */

function aniListAuthor(media) {
  const edges = media.staff?.edges || [];
  const story = edges.filter(e => /story|original/i.test(String(e.role || '')))
    .map(e => cleanText(e.node?.name?.full || e.node?.name?.native || '', 160))
    .filter(Boolean);
  const fallback = edges.map(e => cleanText(e.node?.name?.full || e.node?.name?.native || '', 160)).filter(Boolean);
  const names = [...new Set(story.length ? story : fallback)];
  return names.slice(0, 2).join(', ') || 'Autor desconhecido';
}

function normalizeAniList(media) {
  if (!media?.id || !media.title) return null;
  const t = media.title || {};
  const title = cleanText(t.english || t.romaji || t.native || '', 500);
  if (!title) return null;
  const alt = [...new Set([t.romaji, t.native].filter(x => x && x !== title))].join(' / ').slice(0, 300);
  const origin = String(media.countryOfOrigin || '').toUpperCase();
  let type = origin === 'KR' ? 'Manhwa' : (origin === 'CN' || origin === 'TW') ? 'Manhua' : 'Manga';
  if (String(media.format || '').toUpperCase() === 'NOVEL') type = 'Light Novel';
  const isAdult = media.isAdult === true;
  const rawGenres = [
    ...(media.genres || []),
    ...((media.tags || []).filter(tag => tag && !tag.isMediaSpoiler).map(tag => tag.name).filter(Boolean)),
  ];
  const genres = mapGenres(rawGenres, { type, isAdult });
  const updatedAt = Number(media.updatedAt) > 0 ? new Date(Number(media.updatedAt) * 1000).toISOString() : null;
  return {
    title,
    alt_title: alt,
    author: aniListAuthor(media),
    description: cleanDescription(media.description, 4000) || 'Sinopse não disponível na fonte. Consulte a ficha oficial para mais informações.',
    genres,
    is_adult: isAdult,
    status: mapStatus(media.status, 'Ongoing'),
    type,
    language: origin === 'KR' ? 'ko' : (origin === 'CN' || origin === 'TW') ? 'zh' : 'ja',
    cover_url: /^https:\/\//.test(media.coverImage?.extraLarge || '') ? media.coverImage.extraLarge
      : (/^https:\/\//.test(media.coverImage?.large || '') ? media.coverImage.large : ''),
    source_url: /^https:\/\/anilist\.co\//.test(media.siteUrl || '') ? media.siteUrl : `https://anilist.co/manga/${media.id}`,
    source_id: `anilist:${media.id}`,
    content_url: '',
    source_downloads: Number(media.popularity) || 0,
    source_updated_at: updatedAt,
    provider: 'AniList',
    verified: true,
    year: media.startDate?.year || null,
  };
}

function aniListGenreFilter(genres) {
  for (const raw of Array.isArray(genres) ? genres : []) {
    const slug = slugOf(raw);
    const mapped = ANILIST_GENRE_BY_SLUG[slug];
    if (mapped) return [mapped];
  }
  return null;
}

async function searchAniList({ query = '', limit = 12, genreTerm = '', genres = [], includeAdult = true, types = [] } = {}) {
  const wanted = Array.isArray(types) && types.length ? types.filter(t => ANILIST_TYPES.has(t)) : null;
  if (types && types.length && (!wanted || !wanted.length)) return { works: [], total: 0, provider: 'AniList' };

  const filters = [];
  const base = { search: query || undefined, page: 1 };
  const genreFilter = aniListGenreFilter(genres)
    || (genreTerm ? aniListGenreFilter([genreTerm]) : null)
    || (genreTerm ? [ANILIST_GENRE_BY_TERM[String(genreTerm).toLowerCase()]].filter(Boolean) : null);
  base.genre = genreFilter && genreFilter.length ? genreFilter : undefined;

  if (wanted && wanted.length === 1) {
    const only = wanted[0];
    if (only === 'Manhwa') base.country = 'KR';
    else if (only === 'Manga') base.country = 'JP';
    else if (only === 'Manhua') { base.country = 'CN'; }
    else if (only === 'Light Novel' || only === 'Web Novel') base.format = 'NOVEL';
  }

  const variants = [base];
  if (base.country === 'CN') variants.push({ ...base, country: 'TW' });

  const perPage = Math.min(25, Math.max(6, Number(limit) || 12));
  const requests = [];
  for (const variant of variants) {
    for (const adultFlag of includeAdult ? [false, true] : [false]) {
      const variables = { ...variant, isAdult: adultFlag, perPage };
      if (variables.search === undefined) delete variables.search;
      if (variables.country === undefined) delete variables.country;
      if (variables.format === undefined) delete variables.format;
      if (variables.genre === undefined) delete variables.genre;
      requests.push(
        fetchJson('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: ANILIST_QUERY, variables }),
          timeoutMs: 7000,
        }).then(data => {
          if (Array.isArray(data?.errors) && data.errors.length && !data?.data) {
            throw new Error(data.errors.map(e => e.message).join('; ').slice(0, 180));
          }
          return data?.data?.Page?.media || [];
        })
      );
    }
  }

  const settled = await Promise.allSettled(requests);
  const seen = new Set();
  let works = [];
  let failures = 0;
  for (const result of settled) {
    if (result.status !== 'fulfilled') { failures++; continue; }
    for (const media of result.value || []) {
      const work = normalizeAniList(media);
      if (!work || seen.has(work.source_id)) continue;
      if (wanted && wanted.length && !wanted.includes(work.type)) continue;
      if (!includeAdult && work.is_adult) continue;
      seen.add(work.source_id);
      works.push(work);
    }
  }
  if (failures === settled.length && settled.length) {
    throw new Error('AniList não respondeu às consultas.');
  }
  return { works, total: works.length, provider: 'AniList' };
}

/* ------------------------------------------------------------------ */
/* MangaDex (mangá / manhwa / manhua / quadrinhos / +18)               */
/* ------------------------------------------------------------------ */

function normalizeMangaDex(entry) {
  if (!entry?.id) return null;
  const a = entry.attributes || {};
  const titles = a.title && typeof a.title === 'object' ? a.title : {};
  const altTitles = Array.isArray(a.altTitles)
    ? a.altTitles.flatMap(item => Object.values(item || {})).filter(Boolean)
    : [];
  const title = cleanText(titles.en || titles['ja-ro'] || titles.ja || Object.values(titles)[0] || altTitles[0] || '', 500);
  if (!title) return null;
  const alt = [...new Set([titles.en, titles['ja-ro'], titles.ja, titles.ko, titles.zh, ...altTitles]
    .filter(value => value && value !== title))].slice(0, 3).join(' / ').slice(0, 300);
  const lang = String(a.originalLanguage || '').toLowerCase();
  const type = lang === 'ko' ? 'Manhwa' : (lang === 'zh' || lang === 'zh-hk') ? 'Manhua' : lang === 'ja' ? 'Manga' : 'Comic';
  const rating = String(a.contentRating || '').toLowerCase();
  const isAdult = rating === 'erotica' || rating === 'pornographic';
  const rels = entry.relationships || [];
  const authors = rels.filter(r => r.type === 'author' && r.attributes?.name).map(r => cleanText(r.attributes.name, 160));
  const artists = rels.filter(r => r.type === 'artist' && r.attributes?.name).map(r => cleanText(r.attributes.name, 160));
  const author = [...new Set(authors.length ? authors : artists)].slice(0, 2).join(', ') || 'Autor desconhecido';
  const descMap = a.description && typeof a.description === 'object' ? a.description : {};
  const desc = descMap['pt-br'] || descMap.pt || descMap.en || Object.values(descMap).find(Boolean) || '';
  const tags = (a.tags || []).map(tag => tag.attributes?.name?.en || tag.attributes?.name?.pt || '').filter(Boolean);
  const coverFile = rels.find(r => r.type === 'cover_art')?.attributes?.fileName;
  const cover = coverFile ? `https://uploads.mangadex.org/covers/${entry.id}/${coverFile}.256.jpg` : '';
  return {
    title,
    alt_title: alt,
    author,
    description: cleanDescription(desc, 4000) || 'Sinopse não disponível na fonte. Consulte a ficha oficial para mais informações.',
    genres: mapGenres(tags, { type, isAdult }),
    is_adult: isAdult,
    status: mapStatus(a.status, 'Ongoing'),
    type,
    language: lang || 'ja',
    cover_url: cover,
    source_url: `https://mangadex.org/title/${entry.id}`,
    source_id: `mangadex:${entry.id}`,
    content_url: '',
    source_downloads: 0,
    source_updated_at: a.updatedAt || null,
    provider: 'MangaDex',
    verified: true,
    year: a.year || null,
  };
}

async function searchMangaDex({ query = '', limit = 12, includeAdult = true, types = [] } = {}) {
  const wanted = Array.isArray(types) && types.length ? types.filter(t => MANGADEX_TYPES.has(t)) : null;
  if (types && types.length && (!wanted || !wanted.length)) return { works: [], total: 0, provider: 'MangaDex' };

  const url = new URL('https://api.mangadex.org/manga');
  const size = Math.min(24, Math.max(6, Number(limit) || 12));
  url.searchParams.set('limit', String(size));
  url.searchParams.append('includes[]', 'cover_art');
  url.searchParams.append('includes[]', 'author');
  url.searchParams.append('includes[]', 'artist');
  const ratings = includeAdult ? ['safe', 'suggestive', 'erotica', 'pornographic'] : ['safe', 'suggestive'];
  for (const rating of ratings) url.searchParams.append('contentRating[]', rating);
  if (query) {
    url.searchParams.set('title', cleanText(query, 180));
    url.searchParams.set('order[relevance]', 'desc');
  } else {
    url.searchParams.set('order[followedCount]', 'desc');
  }
  if (wanted && wanted.length === 1) {
    const only = wanted[0];
    if (only === 'Manhwa') url.searchParams.append('originalLanguage[]', 'ko');
    else if (only === 'Manhua') url.searchParams.append('originalLanguage[]', 'zh');
    else if (only === 'Manga') url.searchParams.append('originalLanguage[]', 'ja');
    else if (only === 'Comic') url.searchParams.append('originalLanguage[]', 'en');
  }
  const data = await fetchJson(url, { timeoutMs: 7000 });
  let works = (data.data || []).map(normalizeMangaDex).filter(Boolean);
  if (wanted && wanted.length) works = works.filter(w => wanted.includes(w.type));
  if (!includeAdult) works = works.filter(w => !w.is_adult);
  return { works, total: works.length, provider: 'MangaDex' };
}

/* ------------------------------------------------------------------ */
/* Wattpad (fanfics / histórias seriadas / conteúdo adulto sinalizado) */
/* ------------------------------------------------------------------ */

function wattpadLanguage(lang) {
  if (!lang) return 'en';
  if (typeof lang === 'string') return lang.slice(0, 8);
  const name = String(lang.name || '').toLowerCase();
  const byName = {
    english: 'en', spanish: 'es', portuguese: 'pt', french: 'fr', german: 'de',
    italian: 'it', japanese: 'ja', korean: 'ko', chinese: 'zh', russian: 'ru',
    arabic: 'ar', indonesian: 'id', turkish: 'tr', dutch: 'nl', polish: 'pl',
    vietnamese: 'vi', thai: 'th', filipino: 'fil', tagalog: 'fil', hindi: 'hi',
  };
  if (byName[name]) return byName[name];
  if (lang.code) return String(lang.code).slice(0, 8);
  const byId = { 1: 'en', 2: 'es', 3: 'pt', 4: 'fr', 5: 'de', 6: 'it', 7: 'ja', 8: 'ko', 9: 'zh' };
  return byId[Number(lang.id)] || 'en';
}

function normalizeWattpad(story) {
  if (!story?.id || !story?.title) return null;
  const user = story.user || {};
  const author = cleanText(user.fullname || user.name || user.username || '', 160) || 'Autor desconhecido';
  const tags = Array.isArray(story.tags) ? story.tags.map(String) : [];
  const lowerTags = tags.map(tag => tag.toLowerCase());
  const adultByTag = lowerTags.some(tag => /^(adult|adult-content|erotica|erotic|smut|nsfw|18\+|porn|bdsm|sex)$/.test(tag));
  const isAdult = story.mature === true || adultByTag;
  const cover = /^https:\/\//.test(String(story.cover || '')) ? String(story.cover) : '';
  const sourceUrl = /^https:\/\/(www\.)?wattpad\.com\//.test(String(story.url || ''))
    ? String(story.url)
    : `https://www.wattpad.com/story/${story.id}`;
  return {
    title: cleanText(story.title, 500),
    alt_title: '',
    author,
    description: cleanDescription(story.description, 4000) || 'Sinopse não disponível na fonte. Consulte a ficha oficial para mais informações.',
    genres: mapGenres(tags, { type: 'Fanfic', isAdult }),
    is_adult: isAdult,
    status: story.completed ? 'Completed' : 'Ongoing',
    type: 'Fanfic',
    language: wattpadLanguage(story.language),
    cover_url: cover,
    source_url: sourceUrl,
    source_id: `wattpad:${story.id}`,
    content_url: '',
    source_downloads: Math.max(Number(story.readCount) || 0, Number(story.voteCount) || 0),
    source_updated_at: story.modifyDate || story.createDate || null,
    provider: 'Wattpad',
    verified: true,
    year: story.createDate ? Number(String(story.createDate).slice(0, 4)) || null : null,
  };
}

const WATTPAD_FIELDS = 'stories(id,title,description,cover,user,tags,mature,completed,voteCount,readCount,url,modifyDate,createDate,language,categories,length)';

async function searchWattpad({ query = '', limit = 12, genreTerm = '', includeAdult = true, types = [] } = {}) {
  if (types && types.length && !types.some(t => WATTPAD_TYPES.has(t))) {
    return { works: [], total: 0, provider: 'Wattpad' };
  }
  const url = new URL('https://www.wattpad.com/api/v3/stories');
  const term = cleanText(query, 180) || (genreTerm && !/^subject:/i.test(genreTerm) ? genreTerm : '');
  if (term) url.searchParams.set('query', term);
  url.searchParams.set('limit', String(Math.min(40, Math.max(6, Number(limit) || 12))));
  url.searchParams.set('fields', WATTPAD_FIELDS);
  const data = await fetchJson(url, { timeoutMs: 7000 });
  let works = (data.stories || []).map(normalizeWattpad).filter(Boolean);
  if (!includeAdult) works = works.filter(w => !w.is_adult);
  return { works, total: works.length, provider: 'Wattpad' };
}

/* ------------------------------------------------------------------ */
/* detalhes por source_id (atualização de obras recorrentes)           */
/* ------------------------------------------------------------------ */

async function getWorkDetails(sourceId) {
  const raw = String(sourceId || '');
  const prefix = raw.split(':')[0];
  const id = raw.slice(prefix.length + 1);
  if (!id) return { ok: false, description: '', work: null };
  const cacheKey = raw;
  const cached = detailsCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.value;

  const store = value => {
    detailsCache.set(cacheKey, { at: Date.now(), value });
    if (detailsCache.size > 120) {
      const oldest = [...detailsCache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (oldest) detailsCache.delete(oldest[0]);
    }
    return value;
  };

  try {
    if (prefix === 'openlibrary') {
      const data = await fetchJson(`https://openlibrary.org/works/${encodeURIComponent(id)}.json`, { timeoutMs: 8000 });
      const desc = typeof data.description === 'string' ? data.description : data.description?.value;
      return store({ ok: true, description: cleanDescription(desc || '', 12000), work: null });
    }
    if (prefix === 'gutenberg') {
      const base = config.provider.catalogUrl.replace(/\/+$/, '');
      const data = await fetchJson(`${base}/${encodeURIComponent(id)}/`, { timeoutMs: 8000 });
      const work = normalize(data);
      return store({ ok: !!work, description: work?.description || '', work });
    }
    if (prefix === 'anilist') {
      const data = await fetchJson('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `query ($id: Int) { Media(id: $id, type: MANGA) {
            id title { romaji english native } description(asHtml: false) genres tags { name isMediaSpoiler }
            coverImage { large extraLarge } siteUrl isAdult popularity chapters volumes format status
            countryOfOrigin updatedAt startDate { year }
            staff(perPage: 4, sort: RELEVANCE) { edges { role node { name { full native } } } }
          } }`,
          variables: { id: Number(id) },
        }),
        timeoutMs: 8000,
      });
      if (Array.isArray(data?.errors) && data.errors.length && !data?.data?.Media) {
        throw new Error(data.errors.map(e => e.message).join('; ').slice(0, 180));
      }
      const work = normalizeAniList(data?.data?.Media);
      return store({ ok: !!work, description: work?.description || '', work });
    }
    if (prefix === 'mangadex') {
      const url = `https://api.mangadex.org/manga/${encodeURIComponent(id)}?includes[]=cover_art&includes[]=author&includes[]=artist`;
      const data = await fetchJson(url, { timeoutMs: 8000 });
      const work = normalizeMangaDex(data?.data);
      return store({ ok: !!work, description: work?.description || '', work });
    }
    if (prefix === 'wattpad') {
      const fields = 'id,title,description,cover,user,tags,mature,completed,voteCount,readCount,url,modifyDate,createDate,language,categories,length';
      const data = await fetchJson(`https://www.wattpad.com/api/v3/stories/${encodeURIComponent(id)}?fields=${fields}`, { timeoutMs: 8000 });
      const work = normalizeWattpad(data);
      return store({ ok: !!work, description: work?.description || '', work });
    }
  } catch (error) {
    logDiscovery({ op: 'catalog-details', status: 'error', source_id: raw, message: error.message });
  }
  return { ok: false, description: '', work: null };
}

async function lookupBySourceId(sourceId) {
  const details = await getWorkDetails(sourceId);
  return details.ok && details.work ? details.work : null;
}

/* ------------------------------------------------------------------ */
/* ranking e busca agregada                                            */
/* ------------------------------------------------------------------ */

function freshnessScore(iso) {
  if (!iso) return 0;
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return 0;
  const days = (Date.now() - time) / 86400000;
  if (days <= 2) return 10;
  if (days <= 14) return 8;
  if (days <= 45) return 5;
  if (days <= 120) return 2;
  return 0;
}

function rankWorks(rawWorks, { query = '', types = [], prioritySourceIds = [], priorityTypes = [], priorityGenres = [] } = {}) {
  const normQuery = normalizeTitle(query);
  const queryTokens = normQuery.split(/\s+/).filter(token => token.length > 1);
  const wantedTypes = new Set(Array.isArray(types) ? types : []);
  const recurringIds = new Set((prioritySourceIds || []).filter(Boolean));
  const recurringTypes = new Set((priorityTypes || []).map(String));
  const recurringGenres = new Set((priorityGenres || []).map(slugOf).filter(Boolean));

  const scored = rawWorks.map((work, index) => {
    let score = 0;
    const title = normalizeTitle(work.title);
    const alt = normalizeTitle(work.alt_title || '');
    const author = normalizeTitle(work.author || '');
    if (normQuery) {
      if (title === normQuery) score += 120;
      else if (title.startsWith(normQuery) || normQuery.startsWith(title)) score += 55;
      else if (title.includes(normQuery) || alt.includes(normQuery)) score += 35;
      if (queryTokens.length) {
        const haystack = `${title} ${alt} ${author}`;
        let overlap = 0;
        for (const token of queryTokens) if (haystack.includes(token)) overlap++;
        score += overlap * 8;
      }
      if (author && author.includes(normQuery)) score += 25;
    }
    score += Math.min(26, Math.log10((Number(work.source_downloads) || 0) + 1) * 7);
    score += freshnessScore(work.source_updated_at);
    score += TYPE_WEIGHTS[work.type] || 8;
    if (wantedTypes.size && wantedTypes.has(work.type)) score += 14;
    if (recurringTypes.has(work.type)) score += 8;
    if (recurringGenres.size) {
      const slugs = (work.genres || []).map(slugOf);
      if (slugs.some(slug => recurringGenres.has(slug))) score += 6;
    }
    if (recurringIds.has(work.source_id)) score += 70;
    return { work, score, index };
  });

  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  const seenIds = new Set();
  const seenTitles = new Set();
  const output = [];
  for (const item of scored) {
    const work = item.work;
    if (work.source_id && seenIds.has(work.source_id)) continue;
    const titleKey = `${normalizeTitle(work.title)}|${work.type}`;
    if (seenTitles.has(titleKey)) continue;
    if (work.source_id) seenIds.add(work.source_id);
    seenTitles.add(titleKey);
    output.push(work);
  }
  return output;
}

function resolveGenreTerm({ topic = '', genres = [] } = {}) {
  if (topic) return String(topic);
  for (const raw of Array.isArray(genres) ? genres : []) {
    const slug = slugOf(raw);
    if (GENRE_TERMS[slug]) return GENRE_TERMS[slug];
    if (GENRE_TERMS[String(raw).toLowerCase()]) return GENRE_TERMS[String(raw).toLowerCase()];
  }
  return '';
}

function typesAllow(types, set) {
  if (!types || !types.length) return true;
  return types.some(type => set.has(type));
}

function cacheGet(key) {
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.works;
  if (cached) cache.delete(key);
  return null;
}

function cacheSet(key, works) {
  cache.set(key, { at: Date.now(), works });
  if (cache.size > 100) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, 20);
    for (const [k] of oldest) cache.delete(k);
  }
}

async function searchWorks({
  query = '', limit = 12, genres = [], topic = '', types = [], includeAdult = true, adultOnly = false,
  sources = [], prioritySourceIds = [], priorityTypes = [], priorityGenres = [],
} = {}) {
  const size = Math.min(32, Math.max(1, Number(limit) || 12));
  const q = cleanText(query, 180);
  const wantedTypes = (Array.isArray(types) ? types : types ? [types] : [])
    .map(String).filter(Boolean);
  const allowedSources = (Array.isArray(sources) && sources.length ? sources : ALL_SOURCES)
    .map(s => String(s).toLowerCase()).filter(s => ALL_SOURCES.includes(s));
  const onlyAdult = adultOnly === true;
  const adult = includeAdult !== false || onlyAdult;
  const genreTerm = resolveGenreTerm({ topic, genres });
  const perSource = Math.min(24, Math.max(6, Math.ceil(size * 1.4)));

  const cacheKey = JSON.stringify({ q, genreTerm, anilistGenre: genres, wantedTypes: [...wantedTypes].sort(), adult, onlyAdult, allowedSources: [...allowedSources].sort(), perSource });
  let merged = cacheGet(cacheKey);
  let successful = [];
  let failures = [];

  if (!merged) {
    const tasks = [];
    if (allowedSources.includes('gutendex') && typesAllow(wantedTypes, BOOK_TYPES)) {
      tasks.push(['Gutendex', () => searchGutendex({ query: q, limit: perSource, genreTerm, includeAdult: adult })]);
    }
    if (allowedSources.includes('openlibrary') && typesAllow(wantedTypes, BOOK_TYPES)) {
      tasks.push(['Open Library', () => searchOpenLibrary({ query: q, limit: perSource, genreTerm, includeAdult: adult })]);
    }
    if (allowedSources.includes('anilist') && typesAllow(wantedTypes, ANILIST_TYPES)) {
      tasks.push(['AniList', () => searchAniList({ query: q, limit: perSource, genreTerm, genres, includeAdult: adult, types: wantedTypes })]);
    }
    if (allowedSources.includes('mangadex') && typesAllow(wantedTypes, MANGADEX_TYPES)) {
      tasks.push(['MangaDex', () => searchMangaDex({ query: q, limit: perSource, includeAdult: adult, types: wantedTypes })]);
    }
    if (allowedSources.includes('wattpad') && typesAllow(wantedTypes, WATTPAD_TYPES)) {
      tasks.push(['Wattpad', () => searchWattpad({ query: q, limit: perSource, genreTerm, includeAdult: adult, types: wantedTypes })]);
    }

    const results = await Promise.allSettled(tasks.map(([, fn]) => fn()));
    merged = [];
    results.forEach((result, index) => {
      const label = tasks[index][0];
      if (result.status === 'fulfilled' && result.value) {
        successful.push(label);
        for (const work of result.value.works || []) {
          if (!work || !work.title || !work.source_id) continue;
          if (!adult && work.is_adult) continue;
          if (onlyAdult && !work.is_adult) continue;
          if (wantedTypes.length && !wantedTypes.includes(work.type)) continue;
          merged.push(work);
        }
      } else {
        const message = result.status === 'rejected' ? result.reason?.message || String(result.reason) : 'resposta vazia';
        failures.push({ source: label, message });
        logDiscovery({ op: 'catalog-source', status: 'error', provider: label, query: q || genreTerm || 'populares', message });
      }
    });

    if (!successful.length) {
      logDiscovery({
        op: 'catalog-api', status: 'error', query: q || genreTerm || 'populares', message: 'Nenhuma fonte do catálogo respondeu.',
        hint: 'As APIs públicas podem estar temporariamente indisponíveis; tente novamente em instantes.',
      });
      return {
        ok: false, works: [], total: 0, provider: PROVIDER_NAME,
        error: 'Nenhuma fonte bibliográfica respondeu agora. Tente novamente em instantes.',
      };
    }
    cacheSet(cacheKey, merged);
  } else {
    successful = [];
    if (allowedSources.includes('gutendex') && typesAllow(wantedTypes, BOOK_TYPES)) successful.push('Gutendex');
    if (allowedSources.includes('openlibrary') && typesAllow(wantedTypes, BOOK_TYPES)) successful.push('Open Library');
    if (allowedSources.includes('anilist') && typesAllow(wantedTypes, ANILIST_TYPES)) successful.push('AniList');
    if (allowedSources.includes('mangadex') && typesAllow(wantedTypes, MANGADEX_TYPES)) successful.push('MangaDex');
    if (allowedSources.includes('wattpad') && typesAllow(wantedTypes, WATTPAD_TYPES)) successful.push('Wattpad');
  }

  const ranked = rankWorks(merged, {
    query: q, types: wantedTypes, prioritySourceIds, priorityTypes, priorityGenres,
  });
  const works = ranked.slice(0, size);
  logDiscovery({
    op: 'catalog-api', status: 'ok', query: q || genreTerm || 'populares',
    results: works.length, provider: PROVIDER_NAME, sources: successful,
  });
  return {
    ok: true,
    works,
    total: ranked.length,
    provider: PROVIDER_NAME,
    providers: successful,
    errors: failures,
  };
}

module.exports = {
  searchWorks,
  getWorkDetails,
  lookupBySourceId,
  normalize,
  normalizeAniList,
  normalizeMangaDex,
  normalizeWattpad,
  normalizeOpenLibrary,
  rankWorks,
  mapGenres,
  PROVIDER_NAME,
  GENRE_TERMS,
  ALL_SOURCES,
};
