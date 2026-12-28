'use strict';
/**
 * Catálogo bibliográfico real — provedor multi-fonte.
 *
 * Fontes públicas (sem chave de API e sem raspar conteúdo protegido):
 *  - Gutendex / Project Gutenberg: livros em domínio público (com texto integral);
 *  - Open Library: fallback e catálogo bibliográfico de livros;
 *  - AniList GraphQL: mangás, manhwas, manhuas, light novels e obras +18;
 *  - MangaDex API: mangás, manhwas, manhuas e quadrinhos (+18 por classificação);
 *  - Wattpad API v3: fanfics e histórias seriadas (conteúdo adulto sinalizado por `mature`);
 *  - SquidgeWorld Archive: fanfics multi-fandom de todas as mídias (anime/mangá,
 *    livros, quadrinhos, games, filmes, séries, podcasts e originais), descobertas
 *    por páginas públicas de tags e feeds Atom, respeitando o robots.txt;
 *  - Portkey Archive: arquivo underground de fanfics antigas (fonte nichada);
 *    busca pública filtrada + API JSON `meta` somente com metadados; +18 por `NC17`.
 *  - MediaMiner: arquivo underground multi-fandom (anime/mangá, livros, filmes/TV,
 *    games, música, originais e crossovers) com busca HTML pública; somente
 *    metadados dos cards, sem baixar capítulos; +18 pelo rating `X` (NC17).
 *  - NovelPing (novelping.com): novels e fanfics traduzidas; descoberta apenas
 *    por páginas públicas permitidas no robots.txt (`/search`, `/sort/*` e
 *    `/novelping-genres/*`), usando somente os metadados dos cards; nunca
 *    acessa `/book/` nem `/author/`. O selo +18 vem apenas de contexto de filtro
 *    adulto confirmado da fonte (`genres=ADULT` / página de gênero Adult).
 *
 * Nenhum título, autor ou sinopse é gerado por IA: tudo é metadado devolvido
 * pela fonte, com `source_id`, `source_url` e `provider` para verificação.
 */
const config = require('./config');
const { discovery: logDiscovery } = require('./logger');

const PROVIDER_NAME = 'Multi-fonte (Gutendex · Open Library · AniList · MangaDex · Wattpad · SquidgeWorld Archive · Portkey Archive · MediaMiner · NovelPing)';
const USER_AGENT = 'EvilNovel/1.0 (+https://evil-novel.evilcorpoficial.workers.dev; bibliographic catalog; metadata only)';
const CACHE_TTL = 5 * 60 * 1000;
const cache = new Map();
const detailsCache = new Map();

const ALL_SOURCES = ['gutendex', 'openlibrary', 'anilist', 'mangadex', 'wattpad', 'squidgeworld', 'portkey', 'mediaminer', 'novelping'];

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
  [/\bhentai\b/i, 'Hentai'],
  [/\bshounen\b|\bshōnen\b/i, 'Shounen'],
  [/\bshoujo\b|\bshōjo\b/i, 'Shoujo'],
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
  [/angst|drama|tragedy/i, 'Drama'],
  [/action|a[cç][aã]o/i, 'Ação'],
  [/poetry|poems|poesia/i, 'Poesia'],
  [/history|historical|hist[oó]ria/i, 'História'],
  [/philosophy|ethics|filosofia/i, 'Filosofia'],
  [/\bjuvenile\b|\bchildren'?s?\b|infantojuvenil/i, 'Infantojuvenil'],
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
const SQUIDGEWORLD_TYPES = new Set(['Fanfic']);
const PORTKEY_TYPES = new Set(['Fanfic']);
const MEDIAMINER_TYPES = new Set(['Fanfic']);
const NOVELPING_TYPES = new Set(['Fanfic', 'Web Novel', 'Novel']);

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
      'User-Agent': USER_AGENT,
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

async function fetchText(url, { timeoutMs = 7000, accept = 'text/html', headers = {} } = {}) {
  const limit = Math.max(2000, Math.min(Number(config.provider.timeoutMs) || 15000, timeoutMs));
  const response = await fetch(url, {
    headers: {
      Accept: accept,
      'User-Agent': USER_AGENT,
      ...headers,
    },
    signal: AbortSignal.timeout(limit),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${text.slice(0, 160).replace(/\s+/g, ' ')}`);
  return { text, url: response.url, status: response.status };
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
/* Portkey Archive (fanfics underground / arquivo 2002-2016 / +18 NC17) */
/* ------------------------------------------------------------------ */

function stripHtml(value) {
  return decodeEntities(String(value || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

const PORTKEY_MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

function portkeyDateToUnix(value) {
  const m = String(value || '').trim().match(/^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})$/);
  if (!m) return 0;
  const month = PORTKEY_MONTHS[m[2].slice(0, 3).toLowerCase()];
  if (month === undefined) return 0;
  const time = Date.UTC(Number(m[3]), month, Number(m[1]));
  return Number.isFinite(time) ? Math.floor(time / 1000) : 0;
}

function unixToIso(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  const date = new Date(n * 1000);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

/** Extrai os cards da busca pública HTML do Portkey Archive (descoberta, sem tocar no texto das obras). */
function parsePortkeySearchHtml(html) {
  const source = String(html || '');
  const articles = [];
  const articlePattern = /<article[^>]*class="[^"]*\bstory\b[^"]*"[^>]*>([\s\S]*?)<\/article>/gi;
  let match;
  while ((match = articlePattern.exec(source))) {
    const block = match[1];
    const idMatch = block.match(/href="\/story\/(\d+)\/?"/);
    if (!idMatch) continue;
    const id = Number(idMatch[1]);
    if (!Number.isInteger(id) || id <= 0) continue;
    const heading = (block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i) || [])[1] || '';
    const titleMatch = heading.match(new RegExp(`href="/story/${id}/?"[^>]*>([\\s\\S]*?)<\\/a>`, 'i'));
    const authorMatch = heading.match(/href="\/author\/\d+"[^>]*>([\s\S]*?)<\/a>/i);
    const summaryMatch = block.match(/<p[^>]*class="[^"]*\bstory__summary\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i);
    const ratingMatch = block.match(/href="\/rating\/[^"]+"[^>]*>([\s\S]*?)<\/a>/i);
    const genreMatches = [...block.matchAll(/href="\/genre\/[^"]+"[^>]*>([\s\S]*?)<\/a>/gi)];
    const pairingMatch = block.match(/href="\/ship\/[^"]+"[^>]*>([\s\S]*?)<\/a>/i);
    const canonMatch = block.match(/href="\/books\/[^"]+"[^>]*>([\s\S]*?)<\/a>/i);
    const spans = [...block.matchAll(/<span[^>]*>([\s\S]*?)<\/span>/gi)].map(m => stripHtml(m[1]));
    const statusText = spans.find(text => /^(in progress|complete|completed|paused|abandoned)$/i.test(text)) || 'In progress';
    const metaText = spans.join(' · ');
    const wordsMatch = metaText.match(/([\d,]+)\s+words?\b/i);
    const chaptersMatch = metaText.match(/([\d,]+)\s+chapters?\b/i);
    const publishedMatch = metaText.match(/Published\s+(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i);
    const updatedMatch = metaText.match(/(?:last\s+updated|updated)\s+(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i);
    const statusLower = statusText.toLowerCase();
    articles.push({
      id,
      title: titleMatch ? titleMatch[1] : '',
      author: { name: authorMatch ? authorMatch[1] : '' },
      summary: summaryMatch ? summaryMatch[1] : '',
      rating: ratingMatch ? ratingMatch[1] : '',
      genres: genreMatches.map(m => m[1]),
      pairing: pairingMatch ? pairingMatch[1] : '',
      canon: canonMatch ? canonMatch[1] : '',
      status: statusLower === 'in progress' ? 'in_progress'
        : statusLower === 'complete' || statusLower === 'completed' ? 'completed'
          : statusLower,
      word_count: wordsMatch ? Number(wordsMatch[1].replace(/,/g, '')) || 0 : 0,
      chapter_count: chaptersMatch ? Number(chaptersMatch[1].replace(/,/g, '')) || 0 : 0,
      publish_date: publishedMatch ? portkeyDateToUnix(publishedMatch[1]) : 0,
      update_date: updatedMatch ? portkeyDateToUnix(updatedMatch[1]) : 0,
    });
  }
  return articles;
}

function normalizePortkey(story) {
  if (!story || !story.id || !story.title || story.takedown_reason) return null;
  const id = Number(story.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const title = cleanText(stripHtml(story.title), 500);
  if (!title) return null;
  const author = cleanText(stripHtml(
    typeof story.author === 'string' ? story.author : story.author?.name || ''
  ), 160) || 'Autor desconhecido';
  const rating = stripHtml(story.rating || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const isAdult = rating === 'NC17';
  const rawGenres = (Array.isArray(story.genres) ? story.genres : []).map(stripHtml).filter(Boolean);
  const pairing = cleanText(stripHtml(story.pairing || ''), 120);
  const altTitle = ['Harry Potter', pairing].filter(Boolean).join(' · ').slice(0, 300);
  const summary = cleanDescription(story.summary || '', 4000);
  const publish = unixToIso(story.publish_date);
  const update = unixToIso(story.update_date);
  const statusRaw = String(story.status || '').toLowerCase().replace(/[\s-]+/g, '_');
  const status = statusRaw === 'completed' || statusRaw === 'complete' ? 'Completed'
    : statusRaw === 'paused' ? 'Hiatus'
      : statusRaw === 'abandoned' || statusRaw === 'dropped' ? 'Dropped'
        : 'Ongoing';
  const words = Math.max(0, Number(story.word_count) || 0);
  const chapters = Math.max(0, Number(story.chapter_count) || 0);
  return {
    title,
    alt_title: altTitle,
    author,
    description: summary || 'Sinopse não disponível na fonte. Consulte a ficha oficial para mais informações.',
    genres: mapGenres(rawGenres, { type: 'Fanfic', isAdult }),
    is_adult: isAdult,
    status,
    type: 'Fanfic',
    language: 'en',
    cover_url: '',
    source_url: `https://portkey-archive.org/story/${id}/`,
    source_id: `portkey:${id}`,
    content_url: '',
    source_downloads: words || chapters,
    source_updated_at: update || publish || null,
    provider: 'Portkey Archive',
    verified: true,
    year: publish ? Number(publish.slice(0, 4)) : null,
  };
}

function portkeyGenreFilter(genreTerm) {
  const key = String(genreTerm || '').trim().toLowerCase();
  const map = {
    'action/adventure': 'action/adventure', action: 'action/adventure', adventure: 'action/adventure',
    angst: 'angst', drama: 'drama', tragedy: 'drama', horror: 'horror', terror: 'horror',
    humor: 'humor', humour: 'humor', comedy: 'humor', mystery: 'mystery', romance: 'romance',
    suspense: 'suspense', thriller: 'suspense',
  };
  return map[key] || '';
}

async function searchPortkey({
  query = '', limit = 12, genreTerm = '', includeAdult = true, adultOnly = false, types = [],
} = {}) {
  if (types && types.length && !types.some(t => PORTKEY_TYPES.has(t))) {
    return { works: [], total: 0, provider: 'Portkey Archive' };
  }
  const q = cleanText(query, 180);
  const size = Math.min(20, Math.max(1, Number(limit) || 12));
  const ratings = adultOnly
    ? ['nc17']
    : includeAdult ? ['g', 'pg', 'pg13', 'r', 'nc17'] : ['g', 'pg', 'pg13', 'r'];
  const genre = portkeyGenreFilter(genreTerm);
  const buildUrl = field => {
    const url = new URL('https://portkey-archive.org/search');
    for (const rating of ratings) url.searchParams.append('rating[]', rating);
    if (genre) url.searchParams.append('genre[]', genre);
    if (q) url.searchParams.set(field, q);
    url.searchParams.set('sort', 'words-desc');
    return url;
  };
  const first = await fetchText(buildUrl('title'), { timeoutMs: 8500, accept: 'text/html' });
  let html = first.text;
  let parsed = parsePortkeySearchHtml(html);
  if (q && !parsed.length) {
    try {
      const retry = await fetchText(buildUrl('summary'), { timeoutMs: 8500, accept: 'text/html' });
      const retryParsed = parsePortkeySearchHtml(retry.text);
      if (retryParsed.length) { parsed = retryParsed; html = retry.text; }
    } catch { /* fallback opcional: a primeira consulta já respondeu sem resultados */ }
  }
  let works = parsed.map(normalizePortkey).filter(Boolean);
  if (adultOnly) works = works.filter(w => w.is_adult);
  else if (!includeAdult) works = works.filter(w => !w.is_adult);
  const totalMatch = html.match(/Found\s+([\d,]+)\s+stor(?:y|ies)/i);
  const total = totalMatch ? Number(totalMatch[1].replace(/,/g, '')) : works.length;
  return { works: works.slice(0, size), total: Math.max(total, works.length), provider: 'Portkey Archive' };
}

/* ------------------------------------------------------------------ */
/* MediaMiner (fanfics multi-fandom / arquivo underground)             */
/* ------------------------------------------------------------------ */

/*
 * Descoberta pela busca HTML pública (/fanfic/src.php) e leitura apenas dos
 * cards de resultado (título, autor, fandom, gêneros, rating, resumo e
 * contadores). O robots.txt permite a coleta e nenhuma página de capítulo ou
 * texto integral é baixada.
 */
const MEDIAMINER_BASE = 'https://www.mediaminer.org';
const MEDIAMINER_PER_PAGE = 15;

const MEDIAMINER_GENRE_IDS = {
  action: 1, acao: 1, adventure: 2, aventura: 2, 'children\'s': 3, classic: 4, classics: 4,
  comedy: 5, comedia: 5, cyberpunk: 6, drama: 7, hentai: 8, fantasy: 9, fantasia: 9,
  horror: 10, terror: 10, 'martial arts': 11, mecha: 12, mystery: 13, misterio: 13,
  occult: 14, police: 15, 'post-apocalyptic': 16, psychological: 17, psicologico: 17,
  romance: 18, samurai: 19, 'sci-fi': 20, 'science fiction': 20, 'science-fiction': 20,
  supernatural: 21, sobrenatural: 21, suspense: 22, thriller: 23, angst: 25,
  shoujo: 26, shounen: 27, sports: 28, esportes: 28,
};

function mediaMinerNumber(value, suffix) {
  const number = Number(String(value || '').replace(/,/g, ''));
  if (!Number.isFinite(number)) return 0;
  const multiplier = /k/i.test(suffix || '') ? 1000 : /m/i.test(suffix || '') ? 1000000 : 1;
  return Math.round(number * multiplier);
}

function mediaMinerDateToIso(value) {
  const raw = cleanText(stripHtml(value || ''), 120);
  const match = raw.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})(?:\s+(\d{1,2}):(\d{2}))?(?:\s+([A-Z]{2,4}))?$/);
  if (!match) return null;
  const month = PORTKEY_MONTHS[match[1].slice(0, 3).toLowerCase()];
  if (month === undefined) return null;
  const offsets = {
    PDT: -7, PST: -8, EDT: -4, EST: -5, CDT: -5, CST: -6, MDT: -6, MST: -7, UTC: 0, GMT: 0,
  };
  const offset = offsets[String(match[6] || 'UTC').toUpperCase()] ?? 0;
  const time = Date.UTC(
    Number(match[3]), month, Number(match[2]),
    Number(match[4] || 0), Number(match[5] || 0),
  ) - offset * 3600000;
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

/** Extrai os cards da busca pública HTML do MediaMiner (apenas metadados). */
function parseMediaMinerSearchHtml(html) {
  const source = String(html || '');
  const cards = [];
  const seen = new Set();
  const articlePattern = /<article[^>]*>([\s\S]*?)<\/article>/gi;
  let match;
  while ((match = articlePattern.exec(source))) {
    const block = match[1];
    const linkMatch = block.match(/<a[^>]*href="(\/fanfic\/s\/[^"]+\/(\d+))"[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;
    const id = Number(linkMatch[2]);
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);

    const titleHtml = (block.match(/<div[^>]*class="[^"]*\bstoryTitle\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i) || [])[1] || linkMatch[3];
    const ratingMatch = block.match(/<acronym[^>]*title="([^"]*)"[^>]*>([\s\S]*?)<\/acronym>/i);
    const authorMatch = block.match(/<a[^>]*href="\/user_info\.php\/\d+"[^>]*>([\s\S]*?)<\/a>/i);

    const fandoms = [];
    for (const item of block.matchAll(/<a[^>]*href="\/fanfic\/a\/[^"]+"[^>]*>([\s\S]*?)<\/a>/gi)) {
      const name = cleanText(stripHtml(item[1]).replace(/\s*fan\s*fiction\s*$/i, ''), 200);
      if (name && !fandoms.some(existing => existing.toLowerCase() === name.toLowerCase())) fandoms.push(name);
    }
    const genres = [];
    for (const item of block.matchAll(/<a[^>]*href="\/fanfic\/src\.php\/g\/\d+"[^>]*>([\s\S]*?)<\/a>/gi)) {
      const name = stripHtml(item[1]);
      if (name && !genres.includes(name)) genres.push(name);
    }
    const types = [];
    for (const item of block.matchAll(/<a[^>]*href="\/fanfic\/src\.php\/t\/[^"]+"[^>]*>([\s\S]*?)<\/a>/gi)) {
      const name = stripHtml(item[1]);
      if (name && !types.includes(name)) types.push(name);
    }

    const updatedMatch = block.match(/<b>\s*Latest Revision:\s*<\/b>\s*([^<|]+)/i);
    const chaptersMatch = block.match(/<b>\s*Chapters:\s*<\/b>\s*([\d.,]+)/i);
    const wordsMatch = block.match(/<b>\s*Words:\s*<\/b>\s*([\d.,]+)\s*([KkMm])?/i);
    const visitsMatch = block.match(/<b>\s*Visits:\s*<\/b>\s*([\d.,]+)\s*([KkMm])?/i);
    const summaryMatch = block.match(/<b>\s*Summary:\s*<\/b>([\s\S]*?)(?:<a[^>]*href="\/fanfic\/view_st\.php\/\d+"[^>]*>[\s\S]*?<\/a>|$)/i);

    cards.push({
      id,
      url: `${MEDIAMINER_BASE}${linkMatch[1]}`,
      title: stripHtml(titleHtml),
      author: authorMatch ? stripHtml(authorMatch[1]) : '',
      rating: ratingMatch ? stripHtml(ratingMatch[2]).toUpperCase() : '',
      ratingLabel: ratingMatch ? stripHtml(ratingMatch[1]) : '',
      fandoms,
      genres,
      types,
      summary: summaryMatch ? stripHtml(summaryMatch[1]) : '',
      updated: updatedMatch ? stripHtml(updatedMatch[1]) : '',
      chapters: chaptersMatch ? Number(chaptersMatch[1].replace(/,/g, '')) || 0 : 0,
      words: wordsMatch ? mediaMinerNumber(wordsMatch[1], wordsMatch[2]) : 0,
      visits: visitsMatch ? mediaMinerNumber(visitsMatch[1], visitsMatch[2]) : 0,
    });
  }
  return cards;
}

function normalizeMediaMiner(work) {
  if (!work || !work.id) return null;
  const id = Number(work.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const title = cleanText(stripHtml(work.title || ''), 500);
  if (!title) return null;
  const rating = String(work.rating || '').trim().toUpperCase();
  const isAdult = work.is_adult === true || work.isAdult === true || rating === 'X';
  const author = cleanText(stripHtml(typeof work.author === 'string' ? work.author : work.author?.name || ''), 160) || 'Autor desconhecido';
  const fandoms = (Array.isArray(work.fandoms) ? work.fandoms : [])
    .map(value => cleanText(stripHtml(value || ''), 200)).filter(Boolean);
  const rawTags = [
    ...(Array.isArray(work.types) ? work.types : []),
    ...(Array.isArray(work.genres) ? work.genres : []),
  ];
  const summary = cleanDescription(work.summary || work.description || '', 4000);
  const updatedAt = work.source_updated_at
    || mediaMinerDateToIso(work.updated || work.updatedAt || '');
  const sourceUrl = /^https:\/\/www\.mediaminer\.org\/fanfic\/s\//.test(String(work.url || ''))
    ? String(work.url)
    : `https://www.mediaminer.org/fanfic/view_st.php/${id}`;
  const genres = mapGenres(rawTags, { type: '', isAdult: false })
    .slice(0, isAdult ? 4 : 5);
  if (!genres.includes('Fanfic')) genres.push('Fanfic');
  if (isAdult && !genres.includes('Adulto (+18)')) genres.push('Adulto (+18)');
  return {
    title,
    alt_title: fandoms.join(' · ').slice(0, 300),
    author,
    description: summary || 'Sinopse não disponível na fonte. Consulte a ficha oficial para mais informações.',
    genres,
    is_adult: isAdult,
    status: mapStatus(work.status || '', 'Ongoing'),
    type: 'Fanfic',
    language: 'en',
    cover_url: '',
    source_url: sourceUrl,
    source_id: `mediaminer:${id}`,
    content_url: '',
    source_downloads: Math.max(0, Number(work.visits) || 0),
    source_updated_at: updatedAt || null,
    provider: 'MediaMiner',
    verified: true,
    year: updatedAt && /^\d{4}/.test(String(updatedAt)) ? Number(String(updatedAt).slice(0, 4)) : null,
  };
}

function mediaMinerGenreId(genreTerm) {
  const key = String(genreTerm || '').trim().toLowerCase();
  return MEDIAMINER_GENRE_IDS[key] ? String(MEDIAMINER_GENRE_IDS[key]) : '';
}

function mediaMinerSearchUrl({ query = '', rate = '', genreId = '', start = 0 } = {}) {
  const url = new URL('/fanfic/src.php', MEDIAMINER_BASE);
  url.searchParams.set('a', '1');
  url.searchParams.set('srcht', 'srchb');
  if (query) url.searchParams.set('srch', query);
  if (genreId) url.searchParams.set('gnr', String(genreId));
  if (rate) url.searchParams.set('rate', rate);
  if (start > 0) url.searchParams.set('start', String(start));
  return url;
}

function mediaMinerTotalFromHtml(html, parsedCount) {
  let maxStart = 0;
  for (const match of String(html || '').matchAll(/(?:\?|&amp;|&)start=(\d+)/g)) {
    const start = Number(match[1]);
    if (Number.isFinite(start) && start > maxStart) maxStart = start;
  }
  const perPage = Math.max(parsedCount || 0, MEDIAMINER_PER_PAGE);
  return maxStart > 0 ? Math.max(maxStart + perPage, parsedCount) : parsedCount;
}

async function searchMediaMiner({
  query = '', limit = 12, genreTerm = '', includeAdult = true, adultOnly = false, types = [],
} = {}) {
  if (types && types.length && !types.some(type => MEDIAMINER_TYPES.has(type))) {
    return { works: [], total: 0, provider: 'MediaMiner' };
  }
  const q = cleanText(query, 180);
  const size = Math.min(24, Math.max(1, Number(limit) || 12));
  const genreId = mediaMinerGenreId(genreTerm);
  /* Faixas disjuntas de rating: X = NC17 (+18), AY = todos exceto NC17, AT/YX = todos. */
  const rates = adultOnly ? ['X'] : includeAdult ? ['AT', 'YX'] : ['AY'];
  const totals = new Map();
  const byRate = new Map();
  const seen = new Set();
  let lastError = null;

  const consume = (rate, html) => {
    const parsed = parseMediaMinerSearchHtml(html);
    if (!totals.has(rate)) totals.set(rate, mediaMinerTotalFromHtml(html, parsed.length));
    if (!byRate.has(rate)) byRate.set(rate, []);
    for (const card of parsed) {
      const work = normalizeMediaMiner(card);
      if (!work) continue;
      if (adultOnly && !work.is_adult) continue;
      if (!includeAdult && !adultOnly && work.is_adult) continue;
      if (seen.has(work.source_id)) continue;
      seen.add(work.source_id);
      byRate.get(rate).push(work);
    }
    return parsed.length;
  };

  for (const rate of rates) {
    try {
      const page = await fetchText(mediaMinerSearchUrl({ query: q, rate, genreId }), { timeoutMs: 8500, accept: 'text/html' });
      consume(rate, page.text);
    } catch (error) {
      lastError = error;
    }
  }
  if (!totals.size && lastError) throw lastError;

  /* Complementa com a segunda página quando o limite pede mais que uma página. */
  const countCollected = () => [...byRate.values()].reduce((sum, list) => sum + list.length, 0);
  if (countCollected() < size) {
    for (const rate of rates) {
      if (countCollected() >= size) break;
      if (!totals.has(rate)) continue;
      try {
        const page = await fetchText(
          mediaMinerSearchUrl({ query: q, rate, genreId, start: MEDIAMINER_PER_PAGE }),
          { timeoutMs: 8500, accept: 'text/html' },
        );
        consume(rate, page.text);
      } catch { /* a primeira página já basta como resultado parcial */ }
    }
  }

  /* Intercala as faixas de rating para que obras +18 e livres apareçam juntas. */
  const ordered = [];
  const maxLen = Math.max(0, ...[...byRate.values()].map(list => list.length));
  for (let i = 0; i < maxLen; i++) {
    for (const rate of rates) {
      const list = byRate.get(rate) || [];
      if (list[i]) ordered.push(list[i]);
    }
  }
  const works = ordered.slice(0, size);
  for (const work of works) rememberWorkDetails(work);
  const total = [...totals.values()].reduce((sum, value) => sum + value, 0);
  return { works, total: Math.max(total, ordered.length), provider: 'MediaMiner' };
}

/* ------------------------------------------------------------------ */
/* NovelPing (novels e fanfics traduzidas / metadados dos cards)       */
/* ------------------------------------------------------------------ */

/*
 * Descoberta somente por páginas públicas permitidas pelo robots.txt do
 * NovelPing (`/search`, `/novelping-genres/*` e `/sort/*`). Lemos apenas os
 * cards de resultado (título, autor, capa, link oficial e capítulo mais
 * recente); nunca acessamos `/book/` nem `/author/` e nunca baixamos o texto
 * das obras. +18 é marcado exclusivamente quando o card veio de um contexto
 * adulto confirmado da fonte (`genres=ADULT` ou página de gênero Adult).
 */
const NOVELPING_BASE = 'https://novelping.com';
const NOVELPING_PAGE_SIZE = 20;

/* O formulário avançado do NovelPing aceita no máximo 12 gêneros por consulta. */
const NOVELPING_CLEAN_GENRES = [
  'ACTION', 'ADVENTURE', 'COMEDY', 'DRAMA', 'FANTASY', 'ROMANCE',
  'MYSTERY', 'SCI-FI', 'SLICE OF LIFE', 'SCHOOL LIFE', 'ISEKAI', 'SUPERNATURAL',
];

const NOVELPING_GENRE_BY_TERM = {
  action: 'ACTION', acao: 'ACTION',
  adventure: 'ADVENTURE', aventura: 'ADVENTURE',
  comedy: 'COMEDY', humor: 'COMEDY', humour: 'COMEDY', comedia: 'COMEDY',
  drama: 'DRAMA', tragedy: 'TRAGEDY', angst: 'DRAMA',
  fantasy: 'FANTASY', fantasia: 'FANTASY',
  'science fiction': 'SCI-FI', 'science-fiction': 'SCI-FI', 'sci-fi': 'SCI-FI', 'sci fi': 'SCI-FI',
  mystery: 'MYSTERY', misterio: 'MYSTERY',
  romance: 'ROMANCE',
  'domestic fiction': 'SLICE OF LIFE', 'slice of life': 'SLICE OF LIFE', 'slice-of-life': 'SLICE OF LIFE',
  school: 'SCHOOL LIFE', escolar: 'SCHOOL LIFE', 'school life': 'SCHOOL LIFE',
  supernatural: 'SUPERNATURAL', sobrenatural: 'SUPERNATURAL',
  suspense: 'THRILLER', thriller: 'THRILLER',
  horror: 'HORROR', terror: 'HORROR',
  'martial arts': 'MARTIAL ARTS', 'artes marciais': 'MARTIAL ARTS',
  isekai: 'ISEKAI', magic: 'MAGIC', magia: 'MAGIC',
  reincarnation: 'REINCARNATION', reencarnacao: 'REINCARNATION',
  system: 'SYSTEM', sistema: 'SYSTEM',
  urban: 'URBAN', urbano: 'URBAN',
  erotic: 'ADULT', adult: 'ADULT', adulto: 'ADULT', 'adulto-18': 'ADULT', 'adult only': 'ADULT',
  smut: 'SMUT', ecchi: 'ECCHI',
  history: 'HISTORICAL', historical: 'HISTORICAL', historia: 'HISTORICAL',
  sports: 'SPORTS', esportes: 'SPORTS',
  psychological: 'PSYCHOLOGICAL', psicologico: 'PSYCHOLOGICAL',
  mecha: 'MECHA',
  'boys love': 'YAOI', yaoi: 'YAOI', bl: 'YAOI',
  'girls love': 'YURI', yuri: 'YURI', gl: 'YURI',
  harem: 'HAREM', harém: 'HAREM',
  'gender bender': 'GENDER BENDER',
  xianxia: 'XIANXIA', wuxia: 'WUXIA', xuanhuan: 'XUANHUAN',
  fanfic: 'FAN-FICTION', fanfiction: 'FAN-FICTION',
};

const NOVELPING_ALLOWED_PATHS = [
  /^\/search$/i,
  /^\/sort\/[a-z0-9-]+$/i,
  /^\/novelping-genres\/[a-z0-9-]+$/i,
];

function assertNovelPingAllowedUrl(value) {
  const url = value instanceof URL ? value : new URL(String(value || ''));
  if (url.protocol !== 'https:' || url.hostname !== 'novelping.com') {
    throw new Error('URL do NovelPing fora do domínio permitido.');
  }
  if (!NOVELPING_ALLOWED_PATHS.some(pattern => pattern.test(url.pathname))) {
    throw new Error('URL do NovelPing fora das páginas permitidas pelo robots.txt.');
  }
  return url;
}

function novelPingGenre(genreTerm) {
  const key = String(genreTerm || '').trim().toLowerCase();
  if (!key) return '';
  return NOVELPING_GENRE_BY_TERM[key] || '';
}

/** Isola a listagem principal (exclui sidebar e paginação). */
function novelPingMainRegion(html) {
  const source = String(html || '');
  const listPattern = /<div\b[^>]*class="([^"]*\blist-novel\b[^"]*)"[^>]*>/gi;
  let match;
  let start = -1;
  let listTagEnd = 0;
  while ((match = listPattern.exec(source))) {
    const classes = match[1] || '';
    if (/\blist-genre\b|\blist-side\b/.test(classes)) continue;
    start = match.index;
    listTagEnd = match.index + match[0].length;
    break;
  }
  if (start < 0) return '';
  const boundaries = [];
  for (const marker of ['col-sidebar', 'pagination-container', '</main>']) {
    const index = source.indexOf(marker, listTagEnd);
    if (index > start) boundaries.push(index);
  }
  const end = boundaries.length ? Math.min(...boundaries) : source.length;
  return source.slice(start, end);
}

/** Extrai os cards da listagem pública do NovelPing (apenas metadados visíveis). */
function parseNovelPingCards(html) {
  const region = novelPingMainRegion(html);
  if (!region) return [];
  const cards = [];
  const seen = new Set();
  const blocks = region.split(/<div\s+class="row"\s*>/i).slice(1);
  for (const block of blocks) {
    const anchor = block.match(/<h3[^>]*class="[^"]*\bnovel-title\b[^"]*"[^>]*>[\s\S]*?<a\b([^>]*)>([\s\S]*?)<\/a>/i);
    if (!anchor) continue;
    const attributes = anchor[1] || '';
    const hrefMatch = attributes.match(/\bhref="([^"]+)"/i);
    const href = hrefMatch ? decodeEntities(hrefMatch[1]).trim() : '';
    const urlMatch = href.match(/^https:\/\/novelping\.com\/book\/([a-z0-9][a-z0-9-]*)\/?$/i)
      || href.match(/^\/book\/([a-z0-9][a-z0-9-]*)\/?$/i);
    if (!urlMatch) continue;
    const slug = urlMatch[1].toLowerCase();
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);

    const titleAttr = attributes.match(/\btitle="([^"]*)"/i);
    const title = cleanText(decodeEntities(titleAttr ? titleAttr[1] : stripHtml(anchor[2])), 500);
    if (!title) continue;

    let coverUrl = '';
    const coverMatch = block.match(/<img\b[^>]*\bsrc="([^"]+)"/i);
    if (coverMatch) {
      const rawCover = decodeEntities(coverMatch[1]).trim();
      try {
        const parsedCover = new URL(rawCover);
        if (parsedCover.protocol === 'https:' && parsedCover.hostname === 'images.novelping.com') {
          coverUrl = parsedCover.href;
        }
      } catch { /* capa inválida é ignorada */ }
    }

    const authorTag = block.match(/<span[^>]*class="[^"]*\bauthor\b[^"]*"[^>]*>/i);
    let authorHtml = '';
    if (authorTag) {
      /* O card traz um <span> de ícone dentro de .author; removemos o ícone antes de ler o nome. */
      const afterTag = block.slice(authorTag.index + authorTag[0].length);
      const withoutIcon = afterTag.replace(/^\s*<span[^>]*>[\s\S]*?<\/span>/i, '');
      const authorEnd = withoutIcon.match(/^([\s\S]*?)<\/span>/i);
      authorHtml = authorEnd ? authorEnd[1] : '';
    }
    const author = cleanText(stripHtml(authorHtml), 160);

    const latestMatch = block.match(/<a\b[^>]*href="([^"]+\/chapter-[^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    const latestChapter = latestMatch ? cleanText(stripHtml(latestMatch[2]), 300) : '';

    cards.push({
      slug,
      url: `${NOVELPING_BASE}/book/${slug}`,
      title,
      author,
      coverUrl,
      latestChapter,
      complete: /class="[^"]*\blabel-full\b[^"]*"/i.test(block),
      hot: /class="[^"]*\blabel-hot\b[^"]*"/i.test(block),
    });
  }
  return cards;
}

function novelPingPageTotal(html) {
  const source = String(html || '');
  const lastMatch = source.match(/<a\b[^>]*href="[^"]*\bpage(?:&#x3D;|=)(\d+)[^"]*"[^>]*>[^<]*\bLast\b/i);
  const lastPage = lastMatch ? Number(lastMatch[1]) : 0;
  return Number.isFinite(lastPage) && lastPage > 1 ? lastPage * NOVELPING_PAGE_SIZE : 0;
}

/**
 * Normaliza um card do NovelPing. `isAdult` e `type` vêm do contexto da consulta:
 * os cards não trazem gêneros nem marcação +18 próprios.
 */
function normalizeNovelPing(card, { isAdult = false, type = 'Web Novel', genres = [] } = {}) {
  if (!card || !card.slug || !card.title) return null;
  const safeType = NOVELPING_TYPES.has(type) ? type : 'Web Novel';
  const adult = isAdult === true || card.is_adult === true;
  const contextGenres = Array.isArray(genres) ? genres.filter(Boolean) : [];
  const mappedGenres = mapGenres(contextGenres, { type: safeType, isAdult: adult });
  return {
    title: cleanText(card.title, 500),
    alt_title: '',
    author: cleanText(card.author || '', 160) || 'Autor desconhecido',
    description: 'Obra catalogada no NovelPing. A sinopse e os capítulos estão disponíveis na ficha oficial da fonte.',
    genres: mappedGenres,
    is_adult: adult,
    status: card.complete ? 'Completed' : 'Ongoing',
    type: safeType,
    language: 'en',
    cover_url: card.coverUrl || '',
    source_url: `${NOVELPING_BASE}/book/${card.slug}`,
    source_id: `novelping:${card.slug}`,
    content_url: '',
    source_downloads: 0,
    source_updated_at: null,
    provider: 'NovelPing',
    verified: true,
    year: null,
    latest_chapter: card.latestChapter || '',
  };
}

function novelPingSearchUrl({ query = '', genre = '', fanfic = false, adult = false, sort = '' } = {}) {
  const url = new URL('/search', NOVELPING_BASE);
  url.searchParams.set('advanced', '1');
  if (query) url.searchParams.set('keyword', query);
  const hasSpecificGenre = Boolean(genre && genre !== 'ADULT');
  if (adult) {
    if (fanfic) {
      url.searchParams.append('genres', 'FAN-FICTION');
      url.searchParams.append('genres', 'ADULT');
      url.searchParams.set('genre_mode', 'AND');
    } else if (hasSpecificGenre) {
      url.searchParams.append('genres', genre);
      url.searchParams.append('genres', 'ADULT');
      url.searchParams.set('genre_mode', 'AND');
    } else {
      url.searchParams.append('genres', 'ADULT');
      url.searchParams.set('genre_mode', 'OR');
    }
  } else {
    if (fanfic) {
      url.searchParams.append('genres', 'FAN-FICTION');
      url.searchParams.set('genre_mode', 'AND');
    } else if (hasSpecificGenre) {
      url.searchParams.append('genres', genre);
      url.searchParams.set('genre_mode', 'AND');
    } else {
      for (const value of NOVELPING_CLEAN_GENRES) url.searchParams.append('genres', value);
      url.searchParams.set('genre_mode', 'OR');
    }
    url.searchParams.append('genres_exclude', 'ADULT');
  }
  if (sort) url.searchParams.set('sort', sort);
  return url;
}

async function fetchNovelPingPage(url) {
  const target = assertNovelPingAllowedUrl(url);
  const page = await fetchText(target, { timeoutMs: 9000, accept: 'text/html' });
  if (page.url) assertNovelPingAllowedUrl(page.url);
  if (!/\blist-novel\b/.test(page.text)) {
    throw new Error('O NovelPing devolveu uma página fora do formato de listagem esperado.');
  }
  return page;
}

async function searchNovelPing({
  query = '', limit = 12, genreTerm = '', includeAdult = true, adultOnly = false, types = [],
} = {}) {
  const requestedTypes = (Array.isArray(types) ? types : types ? [types] : [])
    .map(String).filter(Boolean);
  if (requestedTypes.length && !requestedTypes.some(type => NOVELPING_TYPES.has(type))) {
    return { works: [], total: 0, provider: 'NovelPing' };
  }
  const wanted = requestedTypes.filter(type => NOVELPING_TYPES.has(type));
  const size = Math.min(24, Math.max(1, Number(limit) || 12));
  const q = cleanText(query, 180);
  const mappedGenre = novelPingGenre(genreTerm);
  const onlyFanfic = wanted.length > 0 && wanted.every(type => type === 'Fanfic');
  const fanfic = onlyFanfic || mappedGenre === 'FAN-FICTION';
  const adultGenreRequested = mappedGenre === 'ADULT';
  const genre = fanfic || adultGenreRequested ? '' : mappedGenre;
  let type = 'Web Novel';
  if (onlyFanfic || (fanfic && (!wanted.length || wanted.includes('Fanfic')))) type = 'Fanfic';
  else if (wanted.length) {
    if (wanted.includes('Web Novel')) type = 'Web Novel';
    else if (wanted.includes('Novel')) type = 'Novel';
    else type = wanted[0];
  }
  const contextGenres = fanfic ? ['FAN-FICTION'] : (genre ? [genre] : []);

  const forceAdult = adultOnly || adultGenreRequested;
  const modes = forceAdult ? ['adult'] : (includeAdult !== false ? ['clean', 'adult'] : ['clean']);
  const buildUrl = mode => {
    const adult = mode === 'adult';
    if (adult && !q && !fanfic && !genre) {
      const url = new URL('/novelping-genres/adult', NOVELPING_BASE);
      url.searchParams.set('sort', 'LASTEST');
      return url;
    }
    return novelPingSearchUrl({
      query: q,
      genre,
      fanfic,
      adult,
      sort: q ? '' : 'LASTEST',
    });
  };

  const settled = await Promise.allSettled(modes.map(async mode => ({
    mode,
    page: await fetchNovelPingPage(buildUrl(mode)),
  })));
  const perMode = new Map();
  let total = 0;
  let succeeded = 0;
  let lastError = null;
  for (let i = 0; i < settled.length; i++) {
    const result = settled[i];
    if (result.status !== 'fulfilled') {
      lastError = result.reason;
      continue;
    }
    succeeded++;
    const { mode, page } = result.value;
    const adult = mode === 'adult';
    const works = parseNovelPingCards(page.text)
      .map(card => normalizeNovelPing(card, { isAdult: adult, type, genres: contextGenres }))
      .filter(Boolean);
    perMode.set(mode, works);
    total += novelPingPageTotal(page.text) || works.length;
  }
  if (!succeeded) {
    if (lastError) throw lastError;
    return { works: [], total: 0, provider: 'NovelPing' };
  }

  const ordered = [];
  const byId = new Map();
  const maxLen = Math.max(0, ...[...perMode.values()].map(list => list.length));
  for (let index = 0; index < maxLen; index++) {
    for (const mode of modes) {
      const work = (perMode.get(mode) || [])[index];
      if (!work) continue;
      const existing = byId.get(work.source_id);
      if (existing) {
        /* Se o mesmo card aparecer em contexto adulto, prevalece o selo +18. */
        if (mode === 'adult' && !existing.is_adult) {
          existing.is_adult = true;
          if (!existing.genres.includes('Adulto (+18)')) {
            existing.genres = [...existing.genres, 'Adulto (+18)'].slice(0, 6);
          }
        }
        continue;
      }
      if (forceAdult && !work.is_adult) continue;
      if (!includeAdult && !forceAdult && work.is_adult) continue;
      byId.set(work.source_id, work);
      ordered.push(work);
    }
  }
  const works = ordered.slice(0, size);
  for (const work of works) rememberWorkDetails(work);
  return { works, total: Math.max(total, ordered.length), provider: 'NovelPing' };
}

/* ------------------------------------------------------------------ */
/* SquidgeWorld Archive (fanfics multi-fandom / todas as mídias)       */
/* ------------------------------------------------------------------ */

/*
 * Descoberta por páginas públicas de tags (/tags/<tag>/works), permitidas
 * pelo robots.txt do SquidgeWorld (que bloqueia /works? e /works/search?).
 * Só metadados são lidos; nunca baixamos o texto dos capítulos.
 */
const SQUIDGEWORLD_RATING_EXPLICIT = '1063754175';

const SQUIDGEWORLD_MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

/* Tags canônicas verificadas de todas as mídias (rotação na descoberta). */
const SQUIDGEWORLD_DISCOVERY_TAGS = [
  /* Anime & Manga */
  'Naruto', 'One Piece', 'Attack on Titan', 'Haikyuu!!', 'My Hero Academia',
  'Genshin Impact', 'Honkai: Star Rail', 'The Legend of Zelda', 'Pokemon',
  'Final Fantasy VII', 'Dragon Age', 'Resident Evil',
  /* Livros & literatura */
  'Pride and Prejudice - Jane Austen', 'Sherlock Holmes - Arthur Conan Doyle',
  'Percy Jackson and the Olympians', 'Avatar: The Last Airbender *a* Related Fandoms',
  'The Lord of the Rings - All Media Types', 'The Hunger Games - All Media Types',
  'Project Hail Mary - All Media Types', 'Harry Potter [Movies]',
  /* Quadrinhos, animações e web séries */
  'Marvel Cinematic Universe', 'DC Universe [Comics/Animation/Film/TV]',
  'Spider-Man - All Media Types', 'Spider-Man [Tom Holland Movies]',
  'The Owl House [Cartoon]', 'Alien Stage [Web Series]', 'Barbie - All Media Types',
  /* Filmes, séries e podcasts */
  'Star Wars - All Media Types', 'Star Trek - All Media Types', 'Supernatural',
  'Doctor Who', 'Stranger Things [TV]', 'Game of Thrones [TV]', 'Merlin [BBC Merlin]',
  'Teen Wolf [2011]', 'Hannibal [TV]', '9-1-1 [TV]', 'The 100 [TV - 2014]',
  'Heated Rivalry [TV]', 'The Magnus Archives [Podcast]', 'Welcome to Night Vale [Podcast]',
  /* Games e franquias transmidiáticas */
  'Wied\u017amin | The Witcher - All Media Types',
  'M\u00f3d\u00e0o Z\u01d4sh\u012b - M\u00f2xi\u0101ng T\u00f3ngxi\u00f9 *a* The Untamed - All Media Types',
  /* Música, celebridades, teatro, mitologia, outros e originais */
  'One Direction (Band)', 'Taylor Swift RPF', 'Actor RPF',
  'Beetlejuice [The Musical]', 'Dear Evan Hansen - Pasek & Paul/Levenson',
  'Greek Mythology', 'Mythology & Folklore', 'Anthropomorphic - Fandom',
  'Archive of Our Own - Fandom', 'Hero x Villain Community',
  'Original Works - Others [Unlisted]',
];

/* Atalhos para buscas comuns que não resolvem diretamente como tag. */
const SQUIDGEWORLD_TAG_ALIASES = {
  witcher: 'Wied\u017amin | The Witcher - All Media Types',
  'the witcher': 'Wied\u017amin | The Witcher - All Media Types',
  'owl house': 'The Owl House [Cartoon]',
  'the owl house': 'The Owl House [Cartoon]',
  genshin: 'Genshin Impact',
  'final fantasy': 'Final Fantasy VII',
  dc: 'DC Universe [Comics/Animation/Film/TV]',
  'dc comics': 'DC Universe [Comics/Animation/Film/TV]',
  mcu: 'Marvel Cinematic Universe',
  'spider man': 'Spider-Man - All Media Types',
  spiderman: 'Spider-Man - All Media Types',
  'spider-man': 'Spider-Man - All Media Types',
  'stranger things': 'Stranger Things [TV]',
  'pride and prejudice': 'Pride and Prejudice - Jane Austen',
  zelda: 'The Legend of Zelda',
  'lord of the rings': 'The Lord of the Rings - All Media Types',
  'the hunger games': 'The Hunger Games - All Media Types',
  untamed: 'M\u00f3d\u00e0o Z\u01d4sh\u012b - M\u00f2xi\u0101ng T\u00f3ngxi\u00f9 *a* The Untamed - All Media Types',
  'the untamed': 'M\u00f3d\u00e0o Z\u01d4sh\u012b - M\u00f2xi\u0101ng T\u00f3ngxi\u00f9 *a* The Untamed - All Media Types',
  mdzs: 'M\u00f3d\u00e0o Z\u01d4sh\u012b - M\u00f2xi\u0101ng T\u00f3ngxi\u00f9 *a* The Untamed - All Media Types',
  'mo dao zu shi': 'M\u00f3d\u00e0o Z\u01d4sh\u012b - M\u00f2xi\u0101ng T\u00f3ngxi\u00f9 *a* The Untamed - All Media Types',
};

const SQUIDGEWORLD_GENRE_TAGS = {
  action: 'Action', adventure: 'Adventure', angst: 'Angst', comedy: 'Humor',
  drama: 'Drama', fantasy: 'Fantasy', fluff: 'Fluff', horror: 'Horror', 'hurt/comfort': 'Hurt/Comfort',
  humor: 'Humor', humour: 'Humor', mystery: 'Mystery', romance: 'Romance', 'science fiction': 'Science Fiction',
  'sci-fi': 'Science Fiction', 'slice of life': 'Slice of Life', 'slice-of-life': 'Slice of Life',
  smut: 'Smut', suspense: 'Suspense', thriller: 'Suspense', terror: 'Horror',
};

function squidgeWorldDateToIso(value) {
  const raw = stripHtml(value || '');
  if (!raw) return null;
  const absolute = raw.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})$/);
  if (absolute) {
    const month = SQUIDGEWORLD_MONTHS[absolute[2].slice(0, 3).toLowerCase()];
    if (month !== undefined) {
      const time = Date.UTC(Number(absolute[3]), month, Number(absolute[1]));
      if (Number.isFinite(time)) return new Date(time).toISOString();
    }
  }
  const now = Date.now();
  if (/^(just now|moments? ago|today)$/i.test(raw)) return new Date(now).toISOString();
  if (/^yesterday$/i.test(raw)) return new Date(now - 86400000).toISOString();
  const relative = raw.match(/^(\d+(?:\.\d+)?)\s+(minute|hour|day|week|month|year)s?\s+ago$/i);
  if (relative) {
    const amount = Number(relative[1]);
    const unit = relative[2].toLowerCase();
    const multipliers = {
      minute: 60000, hour: 3600000, day: 86400000,
      week: 7 * 86400000, month: 30 * 86400000, year: 365 * 86400000,
    };
    const multiplier = multipliers[unit];
    if (multiplier && Number.isFinite(amount)) return new Date(now - amount * multiplier).toISOString();
  }
  return null;
}

function squidgeWorldLanguageCode(label, code) {
  const direct = cleanText(code || '', 16);
  if (direct) return direct;
  const key = cleanText(label || '', 80).toLowerCase();
  const map = {
    english: 'en', spanish: 'es', portuguese: 'pt', 'português brasileiro': 'pt',
    'portuguese brazilian': 'pt', french: 'fr', german: 'de', italian: 'it',
    japanese: 'ja', korean: 'ko', chinese: 'zh', russian: 'ru', arabic: 'ar',
    indonesian: 'id', turkish: 'tr', dutch: 'nl', polish: 'pl', vietnamese: 'vi',
    thai: 'th', filipino: 'fil', hindi: 'hi', swedish: 'sv', finnish: 'fi',
  };
  return map[key] || 'en';
}

function htmlClassNumber(block, className) {
  const pattern = new RegExp(`<dd[^>]*class="(?:[^"]*\\s)?${className}(?:\\s[^"]*)?"[^>]*>([\\s\\S]*?)<\\/dd>`, 'i');
  const match = block.match(pattern);
  if (!match) return 0;
  const number = stripHtml(match[1]).match(/[\d,]+/);
  return number ? Number(number[0].replace(/,/g, '')) || 0 : 0;
}

function htmlChaptersTotal(block) {
  const match = block.match(/<dd[^>]*class="(?:[^"]*\s)?chapters(?:\s[^"]*)?"[^>]*>([\s\S]*?)<\/dd>/i);
  if (!match) return 0;
  const numbers = stripHtml(match[1]).match(/[\d,]+/g);
  if (!numbers || !numbers.length) return 0;
  return Number(numbers[numbers.length - 1].replace(/,/g, '')) || 0;
}

/** Extrai os cards de obras de uma página pública de tag do SquidgeWorld. */
function parseSquidgeWorldWorksHtml(html) {
  const source = String(html || '');
  const starts = [];
  const startPattern = /<li[^>]*\bid="work_(\d+)"[^>]*>/gi;
  let match;
  while ((match = startPattern.exec(source))) {
    const id = Number(match[1]);
    if (Number.isInteger(id) && id > 0) starts.push({ id, index: match.index });
  }
  const works = [];
  const seen = new Set();
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i];
    if (seen.has(start.id)) continue;
    seen.add(start.id);
    let end = i + 1 < starts.length ? starts[i + 1].index : source.length;
    if (i + 1 === starts.length) {
      const olEnd = source.indexOf('</ol>', start.index);
      if (olEnd > start.index) end = olEnd;
    }
    const block = source.slice(start.index, end);
    const heading = (block.match(/<h4[^>]*class="heading"[^>]*>([\s\S]*?)<\/h4>/i) || [])[1] || '';
    const titleMatch = heading.match(new RegExp(`<a[^>]*href="/works/${start.id}[^"]*"[^>]*>([\\s\\S]*?)<\\/a>`, 'i'));
    const authorMatch = heading.match(/<a[^>]*rel="author"[^>]*>([\s\S]*?)<\/a>/i);
    const fandomsBlock = (block.match(/<h5[^>]*class="[^"]*\bfandoms\b[^"]*"[^>]*>([\s\S]*?)<\/h5>/i) || [])[1] || '';
    const fandoms = [...fandomsBlock.matchAll(/<a[^>]*class="[^"]*\btag\b[^"]*"[^>]*>([\s\S]*?)<\/a>/gi)]
      .map(item => stripHtml(item[1])).filter(Boolean);
    const tagsBlock = (block.match(/<ul[^>]*class="(?:[^"]*\s)?tags(?:\s[^"]*)?"[^>]*>([\s\S]*?)<\/ul>/i) || [])[1] || '';
    const freeformTags = [];
    for (const li of tagsBlock.matchAll(/<li[^>]*class=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/li>/gi)) {
      if (!/\bfreeforms\b/.test(li[1])) continue;
      const anchor = li[2].match(/<a[^>]*>([\s\S]*?)<\/a>/i);
      if (anchor) {
        const name = stripHtml(anchor[1]);
        if (name) freeformTags.push(name);
      }
    }
    const ratingClassMatch = block.match(/<span[^>]*class="rating-([a-z0-9-]+)[^"]*"[^>]*title="([^"]*)"/i);
    const ratingTitleMatch = ratingClassMatch
      ? null
      : block.match(/<span[^>]*title="([^"]*)"[^>]*class="rating-([a-z0-9-]+)[^"]*"/i);
    const rating = ratingClassMatch ? ratingClassMatch[1].toLowerCase()
      : ratingTitleMatch ? ratingTitleMatch[2].toLowerCase() : '';
    const ratingLabel = ratingClassMatch ? stripHtml(ratingClassMatch[2])
      : ratingTitleMatch ? stripHtml(ratingTitleMatch[1]) : '';
    const summaryMatch = block.match(/<blockquote[^>]*class="[^"]*\bsummary\b[^"]*"[^>]*>([\s\S]*?)<\/blockquote>/i);
    const datetimeMatch = block.match(/<p[^>]*class="[^"]*\bdatetime\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i);
    const languageMatch = block.match(/<dd([^>]*class="[^"]*\blanguage\b[^"]*"[^>]*)>([\s\S]*?)<\/dd>/i);
    const languageAttr = languageMatch ? (languageMatch[1].match(/\blang="([^"]+)"/i) || [])[1] || '' : '';
    works.push({
      id: start.id,
      title: titleMatch ? stripHtml(titleMatch[1]) : '',
      author: authorMatch ? stripHtml(authorMatch[1]) : '',
      fandoms,
      rating,
      ratingLabel,
      complete: /class="[^"]*\bcomplete-yes\b/i.test(block),
      datetimeText: datetimeMatch ? stripHtml(datetimeMatch[1]) : '',
      tags: freeformTags,
      summary: summaryMatch ? summaryMatch[1] : '',
      language: languageAttr,
      languageLabel: languageMatch ? stripHtml(languageMatch[2]) : '',
      words: htmlClassNumber(block, 'words'),
      chapters: htmlChaptersTotal(block),
      kudos: htmlClassNumber(block, 'kudos'),
      hits: htmlClassNumber(block, 'hits'),
      bookmarks: htmlClassNumber(block, 'bookmarks'),
      comments: htmlClassNumber(block, 'comments'),
    });
  }
  return works;
}

function normalizeSquidgeWorld(work) {
  if (!work || !work.id) return null;
  const id = Number(work.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const title = cleanText(stripHtml(work.title || ''), 500);
  if (!title) return null;
  const author = cleanText(stripHtml(typeof work.author === 'string' ? work.author : work.author?.name || ''), 160) || 'Autor desconhecido';
  const fandoms = (Array.isArray(work.fandoms) ? work.fandoms : [])
    .map(value => cleanText(stripHtml(value || ''), 200)).filter(Boolean);
  const rating = String(work.rating || '').trim().toLowerCase();
  const ratingLabel = String(work.ratingLabel || '').trim().toLowerCase();
  const isAdult = work.is_adult === true || work.isAdult === true
    || rating === 'explicit' || ratingLabel === 'explicit';
  const rawTags = Array.isArray(work.tags) ? work.tags
    : (Array.isArray(work.genres) ? work.genres : []);
  const tags = rawTags.map(value => cleanText(stripHtml(typeof value === 'string' ? value : value?.name || ''), 200))
    .filter(Boolean);
  const summary = cleanDescription(work.summary || work.description || '', 4000);
  const updatedAt = work.updatedAt || work.source_updated_at || squidgeWorldDateToIso(work.datetimeText || work.datetime || '');
  const complete = work.complete === true || /^(complete|completed)$/i.test(String(work.status || ''));
  const status = complete ? 'Completed' : mapStatus(work.status || '', 'Ongoing');
  const languageLabel = work.languageLabel || work.language || '';
  const languageCode = work.language && /^[a-z]{2,5}(?:-[a-z]{2,4})?$/i.test(String(work.language))
    ? work.language : (work.languageCode || work.lang || '');
  const chapters = Number(work.chapters) || 0;
  const words = Number(work.words) || 0;
  return {
    title,
    alt_title: (fandoms.length ? fandoms.join(' · ') : cleanText(stripHtml(work.alt_title || ''), 300)).slice(0, 300),
    author,
    description: summary || 'Sinopse não disponível na fonte. Consulte a ficha oficial para mais informações.',
    genres: mapGenres(tags, { type: 'Fanfic', isAdult }),
    is_adult: isAdult,
    status,
    type: 'Fanfic',
    language: squidgeWorldLanguageCode(languageLabel, languageCode),
    cover_url: '',
    source_url: `https://squidgeworld.org/works/${id}`,
    source_id: `squidgeworld:${id}`,
    content_url: '',
    source_downloads: Math.max(0, Number(work.hits) || 0, Number(work.kudos) || 0),
    source_updated_at: updatedAt || null,
    provider: 'SquidgeWorld Archive',
    verified: true,
    year: updatedAt && /^\d{4}/.test(String(updatedAt)) ? Number(String(updatedAt).slice(0, 4)) : null,
  };
}

const squidgeTagCache = new Map();

function squidgeWorldGenreTag(genreTerm) {
  const key = String(genreTerm || '').trim().toLowerCase();
  return SQUIDGEWORLD_GENRE_TAGS[key] || '';
}

function squidgeWorldFuzzyTag(query) {
  const key = normalizeTitle(query);
  if (!key || key.length < 4) return '';
  const tags = SQUIDGEWORLD_DISCOVERY_TAGS.map(tag => ({
    tag,
    norm: normalizeTitle(tag.replace(/\*a\*/g, ' and ')),
  }));
  const exact = tags.find(item => item.norm === key);
  if (exact) return exact.tag;
  const tokens = key.split(' ').filter(Boolean);
  const contained = tags.find(item => item.norm.includes(key) || tokens.every(token => item.norm.includes(token)));
  return contained ? contained.tag : '';
}

function squidgeWorldQueryCandidates(q, genreTag) {
  const list = [];
  const push = value => {
    const tag = cleanText(value || '', 180);
    if (!tag) return;
    if (!list.some(item => item.toLowerCase() === tag.toLowerCase())) list.push(tag);
  };
  if (q) {
    const key = q.toLowerCase().replace(/\s+/g, ' ').trim();
    push(SQUIDGEWORLD_TAG_ALIASES[key]);
    push(squidgeWorldGenreTag(q));
    push(q);
    push(squidgeWorldFuzzyTag(q));
  }
  if (genreTag) push(genreTag);
  return list;
}

function squidgeWorldRotatingTags(adultOnly = false, count = 3) {
  const total = SQUIDGEWORLD_DISCOVERY_TAGS.length;
  if (!total) return [];
  const slot = Math.floor(Date.now() / (6 * 60 * 60 * 1000));
  const start = (slot * count + (adultOnly ? Math.floor(total / 2) : 0)) % total;
  const tags = [];
  for (let i = 0; i < count; i++) tags.push(SQUIDGEWORLD_DISCOVERY_TAGS[(start + i) % total]);
  return tags;
}

function squidgeWorldTagUrl(tag, { adultOnly = false } = {}) {
  const url = new URL(`https://squidgeworld.org/tags/${encodeURIComponent(tag)}/works`);
  url.searchParams.set('work_search[sort_column]', 'kudos_count');
  url.searchParams.set('work_search[sort_direction]', 'desc');
  if (adultOnly) url.searchParams.append('include_work_search[rating_ids][]', SQUIDGEWORLD_RATING_EXPLICIT);
  return url;
}

function cacheSquidgeTag(key, value) {
  squidgeTagCache.set(key, { at: Date.now(), value });
  if (squidgeTagCache.size > 60) {
    const oldest = [...squidgeTagCache.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, 12);
    for (const [entryKey] of oldest) squidgeTagCache.delete(entryKey);
  }
  return value;
}

let squidgeWorldBlockedUntil = 0;
let squidgeWorldBlockedReason = '';

function isAnubisChallengePage(html) {
  const text = String(html || '');
  return /\/\.within\.website\//.test(text)
    || /Making sure you(?:&#39;|')re not a bot!/i.test(text);
}

function assertSquidgeWorldNotChallenged(page) {
  if (!isAnubisChallengePage(page?.text)) return;
  squidgeWorldBlockedReason = 'SquidgeWorld Archive está protegido pelo desafio anti-bot Anubis neste ambiente; a fonte não é consultada para respeitar a proteção.';
  squidgeWorldBlockedUntil = Date.now() + CACHE_TTL * 2;
  throw new Error(squidgeWorldBlockedReason);
}

async function fetchSquidgeWorldTag(tag, { adultOnly = false } = {}) {
  const normalizedTag = cleanText(tag || '', 180);
  if (!normalizedTag) return { works: [], total: 0 };
  if (squidgeWorldBlockedUntil > Date.now()) {
    throw new Error(squidgeWorldBlockedReason || 'SquidgeWorld Archive indisponível neste ambiente.');
  }
  const cacheKey = `${adultOnly ? '1' : '0'}|${normalizedTag.toLowerCase()}`;
  const cached = squidgeTagCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.value;

  const requested = squidgeWorldTagUrl(normalizedTag, { adultOnly });
  let page;
  try {
    page = await fetchText(requested, { timeoutMs: 8500, accept: 'text/html' });
    assertSquidgeWorldNotChallenged(page);
    /* Redirecionamentos de tag sinônima descartam a query string; reaplica ordenação/filtro na URL canônica. */
    const finalUrl = page.url ? new URL(page.url) : null;
    if (finalUrl && requested.search && !finalUrl.search) {
      const retryUrl = new URL(finalUrl.toString());
      for (const [key, value] of requested.searchParams) retryUrl.searchParams.append(key, value);
      page = await fetchText(retryUrl, { timeoutMs: 8500, accept: 'text/html' });
      assertSquidgeWorldNotChallenged(page);
    }
  } catch (error) {
    if (/^HTTP 404\b/.test(error?.message || '')) {
      return cacheSquidgeTag(cacheKey, { works: [], total: 0 });
    }
    throw error;
  }
  const parsed = parseSquidgeWorldWorksHtml(page.text);
  if (!parsed.length) {
    throw new Error(`SquidgeWorld sem cards: status=${page.status} url=${page.url} len=${page.text.length} head=${page.text.slice(0, 220).replace(/\s+/g, ' ')}`);
  }
  const totalMatch = page.text.match(/([\d,]+)\s+Works?\s+in\s/i);
  const total = totalMatch ? Number(totalMatch[1].replace(/,/g, '')) || parsed.length : parsed.length;
  return cacheSquidgeTag(cacheKey, { works: parsed, total });
}

function rememberWorkDetails(work) {
  if (!work?.source_id) return;
  detailsCache.set(work.source_id, { at: Date.now(), value: { ok: true, description: work.description || '', work } });
  if (detailsCache.size > 140) {
    const oldest = [...detailsCache.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, 20);
    for (const [key] of oldest) detailsCache.delete(key);
  }
}

async function searchSquidgeWorld({
  query = '', limit = 12, genreTerm = '', includeAdult = true, adultOnly = false, types = [],
} = {}) {
  if (types && types.length && !types.some(type => SQUIDGEWORLD_TYPES.has(type))) {
    return { works: [], total: 0, provider: 'SquidgeWorld Archive' };
  }
  const size = Math.min(25, Math.max(1, Number(limit) || 12));
  const q = cleanText(query, 180);
  const genreTag = squidgeWorldGenreTag(genreTerm);
  const candidates = squidgeWorldQueryCandidates(q, genreTag);
  const perTag = [];
  let total = 0;
  let firstError = null;

  for (const candidate of candidates) {
    try {
      const res = await fetchSquidgeWorldTag(candidate, { adultOnly });
      const normalized = (res.works || []).map(normalizeSquidgeWorld).filter(Boolean);
      if (normalized.length) {
        perTag.push(normalized);
        total += Number(res.total) || normalized.length;
        break;
      }
    } catch (error) {
      if (!firstError) firstError = error;
    }
  }

  if (!perTag.length && !candidates.length) {
    const tags = squidgeWorldRotatingTags(adultOnly, 3);
    const settled = await Promise.allSettled(tags.map(tag => fetchSquidgeWorldTag(tag, { adultOnly })));
    for (const result of settled) {
      if (result.status === 'fulfilled') {
        const normalized = (result.value.works || []).map(normalizeSquidgeWorld).filter(Boolean);
        if (normalized.length) {
          perTag.push(normalized);
          total += Number(result.value.total) || normalized.length;
        }
      } else if (!firstError) {
        firstError = result.reason;
      }
    }
  }

  if (!perTag.length) {
    if (firstError) throw firstError;
    return { works: [], total: 0, provider: 'SquidgeWorld Archive' };
  }

  const merged = [];
  const seen = new Set();
  const maxLen = Math.max(0, ...perTag.map(list => list.length));
  for (let i = 0; i < maxLen; i++) {
    for (const list of perTag) {
      const work = list[i];
      if (!work || seen.has(work.source_id)) continue;
      if (adultOnly && !work.is_adult) continue;
      if (!includeAdult && !adultOnly && work.is_adult) continue;
      seen.add(work.source_id);
      merged.push(work);
    }
  }
  const works = merged.slice(0, size);
  for (const work of works) rememberWorkDetails(work);
  const hidesAdultLocally = !includeAdult && !adultOnly;
  return {
    works,
    total: hidesAdultLocally ? merged.length : Math.max(total, merged.length),
    provider: 'SquidgeWorld Archive',
  };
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
    if (prefix === 'portkey') {
      if (!/^\d+$/.test(id)) return { ok: false, description: '', work: null };
      const data = await fetchJson(`https://portkey-archive.org/api/v1/story/${id}/meta/`, { timeoutMs: 8000 });
      const work = data?.result === 'success' ? normalizePortkey(data.story) : null;
      return store({ ok: !!work, description: work?.description || '', work });
    }
    if (prefix === 'squidgeworld' || prefix === 'mediaminer' || prefix === 'novelping') {
      /* Metadados já vêm dos cards de busca; não baixamos a página da obra (que contém o texto). */
      return { ok: false, description: '', work: null };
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
    if (allowedSources.includes('portkey') && typesAllow(wantedTypes, PORTKEY_TYPES)) {
      tasks.push(['Portkey Archive', () => searchPortkey({
        query: q, limit: perSource, genreTerm, includeAdult: adult, adultOnly: onlyAdult, types: wantedTypes,
      })]);
    }
    if (allowedSources.includes('squidgeworld') && typesAllow(wantedTypes, SQUIDGEWORLD_TYPES)) {
      tasks.push(['SquidgeWorld Archive', () => searchSquidgeWorld({
        query: q, limit: perSource, genreTerm, includeAdult: adult, adultOnly: onlyAdult, types: wantedTypes,
      })]);
    }
    if (allowedSources.includes('mediaminer') && typesAllow(wantedTypes, MEDIAMINER_TYPES)) {
      tasks.push(['MediaMiner', () => searchMediaMiner({
        query: q, limit: perSource, genreTerm, includeAdult: adult, adultOnly: onlyAdult, types: wantedTypes,
      })]);
    }
    if (allowedSources.includes('novelping') && typesAllow(wantedTypes, NOVELPING_TYPES)) {
      tasks.push(['NovelPing', () => searchNovelPing({
        query: q, limit: perSource, genreTerm, includeAdult: adult, adultOnly: onlyAdult, types: wantedTypes,
      })]);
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
        ok: false, works: [], total: 0, provider: PROVIDER_NAME, errors: failures,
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
    if (allowedSources.includes('portkey') && typesAllow(wantedTypes, PORTKEY_TYPES)) successful.push('Portkey Archive');
    if (allowedSources.includes('squidgeworld') && typesAllow(wantedTypes, SQUIDGEWORLD_TYPES)) successful.push('SquidgeWorld Archive');
    if (allowedSources.includes('mediaminer') && typesAllow(wantedTypes, MEDIAMINER_TYPES)) successful.push('MediaMiner');
    if (allowedSources.includes('novelping') && typesAllow(wantedTypes, NOVELPING_TYPES)) successful.push('NovelPing');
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
  normalizeSquidgeWorld,
  parseSquidgeWorldWorksHtml,
  searchSquidgeWorld,
  normalizePortkey,
  parsePortkeySearchHtml,
  searchPortkey,
  normalizeMediaMiner,
  parseMediaMinerSearchHtml,
  searchMediaMiner,
  normalizeNovelPing,
  parseNovelPingCards,
  novelPingPageTotal,
  searchNovelPing,
  normalizeOpenLibrary,
  rankWorks,
  mapGenres,
  PROVIDER_NAME,
  GENRE_TERMS,
  ALL_SOURCES,
};
