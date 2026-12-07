'use strict';
/**
 * Catálogo bibliográfico real via Gutendex (API pública do Project Gutenberg).
 * Nenhum título ou autor é gerado por IA e nenhuma credencial é necessária.
 */
const config = require('./config');
const { discovery: logDiscovery } = require('./logger');

const PROVIDER_NAME = 'Gutendex · Project Gutenberg';
const CACHE_TTL = 5 * 60 * 1000;
const cache = new Map();

const GENRE_TERMS = {
  acao: 'adventure', aventura: 'adventure', comedia: 'humor', drama: 'drama',
  fantasia: 'fantasy', 'ficcao-cientifica': 'science fiction', misterio: 'mystery',
  romance: 'romance', 'slice-of-life': 'domestic fiction', sobrenatural: 'supernatural',
  suspense: 'suspense', terror: 'horror', 'artes-marciais': 'martial arts',
  isekai: 'fantasy', magia: 'magic', reencarnacao: 'reincarnation', sistema: 'fantasy',
  urbano: 'city life', 'adulto-18': 'erotic', ecchi: 'erotic', smut: 'erotic', erotico: 'erotic',
  classicos: 'classics', literatura: 'literature', historia: 'history', poesia: 'poetry',
  filosofia: 'philosophy', infantojuvenil: 'juvenile',
};

const GENRE_RULES = [
  [/science fiction/i, 'Ficção Científica'], [/fantasy|fairy|magic|supernatural/i, 'Fantasia'],
  [/mystery|detective|crime/i, 'Mistério'], [/horror|ghost|gothic/i, 'Terror'],
  [/romance|love|courtship/i, 'Romance'], [/adventure|adventures|voyages|travel/i, 'Aventura'],
  [/humor|humour|satire|comedy/i, 'Comédia'], [/drama|tragedy/i, 'Drama'],
  [/poetry|poems/i, 'Poesia'], [/history|historical/i, 'História'],
  [/philosophy|ethics/i, 'Filosofia'], [/juvenile|children|child/i, 'Infantojuvenil'],
  [/fiction|literature|novels/i, 'Literatura'],
];

function cleanText(value, max = 12000) {
  return String(value || '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim().slice(0, max);
}

function displayAuthor(author) {
  const name = typeof author === 'string' ? author : author?.name;
  if (!name) return 'Autor desconhecido';
  const parts = String(name).split(',').map(s => s.trim()).filter(Boolean);
  return parts.length === 2 ? `${parts[1]} ${parts[0]}` : String(name);
}

function genresOf(book) {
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
  const summary = cleanText(book.summaries?.[0] || '')
    .replace(/\s*\(This is an automatically generated summary\.?\)\s*$/i, '')
    .replace(/^"|"$/g, '');
  const genres = genresOf(book);
  const adult = /erotic|sexual|adult only/i.test([...(book.subjects || []), ...(book.bookshelves || [])].join(' '));
  return {
    title: cleanText(book.title, 500),
    alt_title: '',
    author: authors.join(', ') || 'Autor desconhecido',
    description: summary || `Obra catalogada no Project Gutenberg. Consulte a ficha e a disponibilidade do texto na fonte oficial.`,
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
    verified: true,
  };
}

async function request(url, timeoutMs = 20000) {
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'EvilNovel/1.0 (bibliographic catalog)' },
    signal: AbortSignal.timeout(Math.min(config.provider.timeoutMs, timeoutMs)),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Gutendex respondeu HTTP ${response.status}: ${text.slice(0, 120)}`);
  try { return JSON.parse(text); } catch { throw new Error('Gutendex devolveu uma resposta que não é JSON válido.'); }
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
  return {
    title: cleanText(book.title, 500), alt_title: '',
    author: Array.isArray(book.author_name) && book.author_name.length ? book.author_name.slice(0, 3).join(', ') : 'Autor desconhecido',
    description: '', genres: genres.slice(0, 5), is_adult: /erotic|adult only/i.test(haystack),
    status: 'Completed', type: 'Novel', language: book.language?.[0] || 'en',
    cover_url: book.cover_i ? `https://covers.openlibrary.org/b/id/${book.cover_i}-L.jpg` : '',
    source_url: `https://openlibrary.org${workKey}`,
    source_id: `openlibrary:${workKey.split('/').pop()}`,
    content_url: '', source_downloads: 0, verified: true,
    first_publish_year: book.first_publish_year || null,
    edition_count: Number(book.edition_count) || 0,
  };
}

async function searchOpenLibrary({ query = '', limit = 12, genreTerm = '' } = {}) {
  const url = new URL('https://openlibrary.org/search.json');
  const q = cleanText(query, 180) || (genreTerm ? `subject:${genreTerm}` : 'subject:fiction');
  url.searchParams.set('q', q);
  url.searchParams.set('limit', String(limit));
  if (!query) url.searchParams.set('sort', 'rating');
  url.searchParams.set('fields', 'key,title,author_name,cover_i,first_publish_year,subject,language,edition_count,ratings_average,ratings_count');
  try {
    const data = await request(url, 20000);
    const works = (data.docs || []).map(normalizeOpenLibrary).filter(Boolean);
    logDiscovery({ op: 'catalog-fallback', status: 'ok', query: q, results: works.length, provider: 'Open Library' });
    return { ok: true, works, total: Number(data.numFound) || works.length, provider: 'Open Library' };
  } catch (error) {
    logDiscovery({ op: 'catalog-fallback', status: 'error', endpoint: 'https://openlibrary.org/search.json', message: error.message });
    return { ok: false, works: [], total: 0, provider: 'Open Library', error: error.message };
  }
}

async function searchWorks({ query = '', limit = 12, genres = [], topic = '' } = {}) {
  const size = Math.min(32, Math.max(1, Number(limit) || 12));
  const url = new URL(config.provider.catalogUrl);
  const q = cleanText(query, 180);
  const genreTerm = topic || genres.map(g => {
    const slug = String(g).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return GENRE_TERMS[slug] || String(g).replace(/-/g, ' ');
  }).filter(Boolean)[0];
  if (q) url.searchParams.set('search', q);
  if (genreTerm) url.searchParams.set('topic', genreTerm);
  url.searchParams.set('copyright', 'false');

  const key = url.toString();
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL) {
    return { ok: true, works: cached.works.slice(0, size), total: cached.total, provider: PROVIDER_NAME };
  }

  try {
    const data = await request(url, 8000);
    const works = (data.results || []).map(normalize).filter(Boolean);
    cache.set(key, { at: Date.now(), works, total: Number(data.count) || works.length });
    if (cache.size > 80) {
      const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (oldest) cache.delete(oldest[0]);
    }
    logDiscovery({ op: 'catalog-api', status: 'ok', query: q || genreTerm || 'populares', results: works.length, provider: PROVIDER_NAME });
    return { ok: true, works: works.slice(0, size), total: Number(data.count) || works.length, provider: PROVIDER_NAME };
  } catch (error) {
    logDiscovery({ op: 'catalog-api', status: 'error', endpoint: config.provider.catalogUrl, query: q || genreTerm || 'populares', message: error.message, hint: 'Gutendex indisponível; tentando Open Library automaticamente.' });
    return searchOpenLibrary({ query: q, limit: size, genreTerm });
  }
}

const detailsCache = new Map();
async function getWorkDetails(sourceId) {
  const id = String(sourceId || '').match(/^openlibrary:(OL\d+W)$/)?.[1];
  if (!id) return { ok: false, description: '' };
  const cached = detailsCache.get(id);
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.value;
  try {
    const data = await request(`https://openlibrary.org/works/${id}.json`, 8000);
    const raw = typeof data.description === 'string' ? data.description : data.description?.value;
    const value = { ok: true, description: cleanText(raw || '', 12000) };
    detailsCache.set(id, { at: Date.now(), value });
    return value;
  } catch (error) {
    logDiscovery({ op: 'catalog-details', status: 'error', endpoint: `https://openlibrary.org/works/${id}.json`, message: error.message });
    return { ok: false, description: '' };
  }
}

module.exports = { searchWorks, getWorkDetails, normalize, PROVIDER_NAME, GENRE_TERMS };
