'use strict';

/**
 * Gera a versão estática pública do Evil Novel para o GitHub Pages.
 *
 * - Clássicos: textos, capas e metadados vêm do Project Gutenberg (domínio público).
 * - Fichas externas: metadados reais, capa oficial por URL pública da CDN de
 *   origem (com fallback tipográfico) e link para a página oficial.
 * - Nenhum título, autor ou texto é gerado por IA.
 * - O resultado fica em dist/ e usa apenas HTML, CSS e JavaScript estáticos.
 */

const fs = require('node:fs');
const path = require('node:path');
const { splitBookText } = require('./split-text');
const BOOK_META = require('../static-data/books');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'dist');
const CACHE = path.join(ROOT, '.cache', 'gutenberg');
const COVERS_CACHE = path.join(ROOT, '.cache', 'covers');
const PUBLIC_DIR = path.join(ROOT, 'public');
const SRC_DIR = path.join(ROOT, 'static-src');

const BASE_PATH = (process.env.BASE_PATH || '/evil-novel/').replace(/\/?$/, '/');
const SITE_URL = (process.env.SITE_URL || 'https://evilcorpoficial-hue.github.io/evil-novel/').replace(/\/?$/, '/');
const USER_AGENT = 'EvilNovelStaticBuild/1.0 (public-domain catalog; https://github.com/evilcorpoficial-hue/evil-novel)';
const BUILD_YEAR = new Date().getFullYear();

const WORK_TYPES = ['Novel', 'Light Novel', 'Web Novel', 'Original', 'Manga', 'Manhwa', 'Manhua', 'Fanfic', 'Comic'];
const TYPE_LABELS = {
  Novel: 'Livro / Novel',
  'Light Novel': 'Light Novel',
  'Web Novel': 'Web Novel',
  Original: 'Original',
  Manga: 'Mangá',
  Manhwa: 'Manhwa',
  Manhua: 'Manhua',
  Fanfic: 'Fanfic',
  Comic: 'Quadrinhos',
};
const LANGUAGE_LABELS = {
  en: 'Inglês', ja: 'Japonês', ko: 'Coreano', zh: 'Chinês',
  pt: 'Português', es: 'Espanhol', fr: 'Francês',
};
const PROVIDER_HOSTS = {
  AniList: ['anilist.co'],
  MangaDex: ['mangadex.org'],
  Wattpad: ['wattpad.com'],
  'Project Gutenberg': ['gutenberg.org'],
};
const COVER_HOSTS = {
  AniList: ['s4.anilist.co'],
  MangaDex: ['uploads.mangadex.org'],
  Wattpad: ['img.wattpad.com'],
};

let ALL_GENRES = [];
let ALL_TYPES = [];
let ALL_ADULT_COUNT = 0;

/* ------------------------------------------------------------------ */
/* utilidades                                                          */
/* ------------------------------------------------------------------ */

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function slugify(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeSearch(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function fmt(number) {
  return new Intl.NumberFormat('pt-BR').format(Number(number) || 0);
}

function countWords(text) {
  return String(text || '').split(/\s+/).filter(Boolean).length;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function initials(title) {
  const words = String(title || '')
    .replace(/^(the|a|an)\s+/i, '')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return 'EN';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function formatParagraph(text) {
  // O texto do Gutenberg vem quebrado em linhas fixas; junta as linhas do
  // parágrafo para que a largura de leitura escolhida pelo usuário funcione.
  const joined = String(text || '').trim().replace(/[ \t]*\n[ \t]*/g, ' ').replace(/[ \t]{2,}/g, ' ');
  let html = esc(joined);
  html = html.replace(/_([^_]{1,2000})_/g, '<em>$1</em>');
  html = html.replace(/\*\*([^*]{1,2000})\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*]{1,2000})\*/g, '<em>$1</em>');
  return html;
}

function chapterLabel(chapter) {
  return `Capítulo ${chapter.number}${chapter.title ? `: ${chapter.title}` : ''}`;
}

function initialsForBook(book) {
  return initials(book.title);
}

function typeSlug(type) {
  return slugify(type || 'Novel') || 'novel';
}

function typeLabel(type) {
  return TYPE_LABELS[type] || type || 'Obra';
}

function languageLabel(code) {
  const key = String(code || '').toLowerCase();
  return LANGUAGE_LABELS[key] || (key ? key.toUpperCase() : 'Não informado');
}

function isOfficialSourceUrl(provider, sourceUrl) {
  try {
    const url = new URL(sourceUrl);
    if (url.protocol !== 'https:') return false;
    const hosts = PROVIDER_HOSTS[provider] || [];
    const host = url.hostname.toLowerCase();
    return hosts.some(allowed => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

function isOfficialCoverUrl(provider, coverUrl) {
  try {
    const url = new URL(coverUrl);
    if (url.protocol !== 'https:') return false;
    const hosts = COVER_HOSTS[provider] || [];
    const host = url.hostname.toLowerCase();
    return hosts.some(allowed => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* download e cache                                                    */
/* ------------------------------------------------------------------ */

async function fetchBuffer(url, { retries = 3, timeout = 90000 } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: '*/*' },
        signal: AbortSignal.timeout(timeout),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      lastError = error;
      if (attempt < retries) await sleep(1200 * attempt);
    }
  }
  throw new Error(`Falha ao baixar ${url}: ${lastError?.message || lastError}`);
}

async function getBookText(meta) {
  ensureDir(CACHE);
  const file = path.join(CACHE, `pg${meta.gutenbergId}.txt`);
  if (fs.existsSync(file) && fs.statSync(file).size > 1000) return fs.readFileSync(file, 'utf8');
  console.log(`  baixando texto: ${meta.title} (${meta.gutenbergId})`);
  const url = `https://www.gutenberg.org/cache/epub/${meta.gutenbergId}/pg${meta.gutenbergId}.txt`;
  const buffer = await fetchBuffer(url);
  fs.writeFileSync(file, buffer);
  return buffer.toString('utf8');
}

async function getBookCover(meta) {
  ensureDir(COVERS_CACHE);
  const file = path.join(COVERS_CACHE, `${meta.slug}.jpg`);
  if (fs.existsSync(file) && fs.statSync(file).size > 1000) return fs.readFileSync(file);
  const url = `https://www.gutenberg.org/cache/epub/${meta.gutenbergId}/pg${meta.gutenbergId}.cover.medium.jpg`;
  try {
    const buffer = await fetchBuffer(url, { retries: 1, timeout: 45000 });
    if (buffer.length < 1000) return null;
    fs.writeFileSync(file, buffer);
    return buffer;
  } catch (error) {
    console.warn(`  capa indisponível para ${meta.title}: ${error.message}`);
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* dados                                                               */
/* ------------------------------------------------------------------ */

async function loadCatalog() {
  const books = [];
  const seen = new Set();
  for (const meta of BOOK_META) {
    if (!meta || !meta.slug || !meta.title || !meta.author) {
      throw new Error('Entrada de catálogo inválida: slug, título e autor são obrigatórios.');
    }
    if (seen.has(meta.slug)) throw new Error(`Slug duplicado no catálogo: ${meta.slug}`);
    seen.add(meta.slug);

    const externalOnly = !meta.gutenbergId;
    const type = meta.type || 'Novel';
    if (!WORK_TYPES.includes(type)) throw new Error(`Tipo inválido para "${meta.title}": ${type}`);
    const base = {
      ...meta,
      type,
      isAdult: meta.isAdult === true,
      provider: meta.provider || 'Project Gutenberg',
      sourceId: meta.sourceId || `gutenberg:${meta.gutenbergId}`,
      externalOnly,
      chapters: [],
      words: 0,
      cover: null,
      coverUrl: null,
      genreSlugs: (meta.genres || []).map(slugify).filter(Boolean),
    };

    if (externalOnly) {
      if (!isOfficialSourceUrl(base.provider, meta.sourceUrl)) {
        throw new Error(`Link oficial inválido para "${meta.title}" (${base.provider}).`);
      }
      if (!/^(anilist|mangadex|wattpad):/.test(String(base.sourceId || ''))) {
        throw new Error(`sourceId externo inválido para "${meta.title}": ${base.sourceId}`);
      }
      const coverUrl = typeof meta.coverUrl === 'string' ? meta.coverUrl.trim() : '';
      if (coverUrl && !isOfficialCoverUrl(base.provider, coverUrl)) {
        throw new Error(`Capa oficial inválida para "${meta.title}" (${base.provider}).`);
      }
      books.push({ ...base, coverUrl, year: meta.year || null, sourceUrl: meta.sourceUrl });
      console.log(`  ${meta.title}: ficha externa (${typeLabel(type)} · ${base.provider}${base.isAdult ? ' · 18+' : ''}${coverUrl ? ' · capa oficial' : ''})`);
      continue;
    }

    const raw = await getBookText(meta);
    const chapters = splitBookText(raw, {
      startMarker: meta.startMarker,
      startLast: meta.startLast,
    });
    if (!chapters.length) throw new Error(`Não foi possível dividir o texto de ${meta.title}.`);
    const words = chapters.reduce((total, chapter) => total + countWords(chapter.content), 0);
    books.push({
      ...base,
      chapters,
      words,
      cover: null,
      sourceUrl: `https://www.gutenberg.org/ebooks/${meta.gutenbergId}`,
    });
    console.log(`  ${meta.title}: ${chapters.length} capítulos, ${fmt(words)} palavras`);
  }
  return books;
}

function buildGenres(books) {
  const map = new Map();
  for (const book of books) {
    for (const name of book.genres) {
      const slug = slugify(name);
      const entry = map.get(slug) || { slug, name, count: 0 };
      entry.count += 1;
      map.set(slug, entry);
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

function buildTypeStats(books) {
  const counts = new Map();
  for (const book of books) counts.set(book.type, (counts.get(book.type) || 0) + 1);
  return WORK_TYPES
    .filter(type => counts.has(type))
    .map(type => ({ type, label: typeLabel(type), slug: typeSlug(type), count: counts.get(type) }));
}

/* ------------------------------------------------------------------ */
/* layout                                                              */
/* ------------------------------------------------------------------ */

function headerHtml(base) {
  const genreLinks = ALL_GENRES.map(genre =>
    `<a href="${base}catalog/?genre=${genre.slug}">${esc(genre.name)} <span class="genre-count">${genre.count}</span></a>`
  ).join('');
  const adultCount = ALL_ADULT_COUNT || 0;
  const typeLinks = ALL_TYPES.map(type =>
    `<a href="${base}catalog/?type=${encodeURIComponent(type.type)}">${esc(type.label)} <span class="genre-count">${type.count}</span></a>`
  ).join('') + (adultCount ? `<a class="genre-link--adult" href="${base}catalog/?adult=1">Somente +18 <span class="genre-count">${adultCount}</span></a>` : '');
  return `<header class="site-header">
  <div class="container header-inner">
    <button class="nav-toggle" type="button" data-nav-toggle aria-label="Abrir menu" aria-expanded="false" aria-controls="main-nav"><span></span><span></span><span></span></button>
    <a class="brand" href="${base}">
      <span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32" width="32" height="32" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="9" fill="#e25544"/><path d="M5 16c4-5.8 7.7-8.4 11-8.4S23 10.2 27 16c-4 5.8-7.7 8.4-11 8.4S9 21.8 5 16Z" fill="none" stroke="#fff" stroke-width="2"/><circle cx="16" cy="16" r="4" fill="#fff"/><path d="M16 13.5v5" stroke="#e25544" stroke-width="2" stroke-linecap="round"/></svg></span>
      <span class="brand-copy"><span class="brand-name">Evil Novel</span><small>READ SOMETHING REAL</small></span>
    </a>
    <nav class="main-nav" id="main-nav" aria-label="Navegação principal">
      <ul>
        <li><a href="${base}catalog/">Explorar</a></li>
        <li><a href="${base}catalog/?genre=classicos">Clássicos</a></li>
        <li class="dropdown dropdown--wide">
          <a href="#" data-dropdown-toggle aria-expanded="false">Gêneros <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 10l5 5 5-5z"/></svg></a>
          <div class="dropdown-menu genre-grid">${genreLinks}</div>
        </li>
        <li class="dropdown dropdown--wide">
          <a href="#" data-dropdown-toggle aria-expanded="false">Tipos <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 10l5 5 5-5z"/></svg></a>
          <div class="dropdown-menu genre-grid">${typeLinks}</div>
        </li>
        <li><a href="${base}about/">Sobre</a></li>
      </ul>
    </nav>
    <form class="search" action="${base}search/" role="search">
      <div class="search-holder">
        <input type="search" name="q" placeholder="Buscar título ou autor" aria-label="Buscar título ou autor" autocomplete="off">
        <button type="submit" aria-label="Buscar"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg></button>
      </div>
    </form>
    <div class="header-actions">
      <a class="btn btn-outline btn-sm" href="${base}library/">Minha estante <span class="library-count" data-library-count hidden></span></a>
    </div>
  </div>
</header>`;
}

function footerHtml(base) {
  return `<footer class="site-footer">
  <div class="container footer-inner">
    <div class="footer-brand">
      <a class="brand" href="${base}"><span class="brand-mark" aria-hidden="true">EN</span><span class="brand-name">Evil Novel</span></a>
      <p>Um espaço para descobrir histórias reais — clássicos com texto integral e obras contemporâneas com metadados verificados e link oficial — e guardar favoritos no seu navegador.</p>
      <span class="footer-source">Textos e capas dos clássicos: Project Gutenberg · Metadados: AniList, MangaDex e Wattpad · Versão estática: GitHub Pages</span>
    </div>
    <div>
      <strong class="footer-heading">Descobrir</strong>
      <ul class="footer-links">
        <li><a href="${base}catalog/">Todo o acervo</a></li>
        <li><a href="${base}catalog/?type=Manhwa">Mangás e manhwas</a></li>
        <li><a href="${base}catalog/?type=Fanfic">Fanfics</a></li>
        <li><a href="${base}catalog/?type=Light%20Novel">Light novels</a></li>
        <li><a href="${base}catalog/?adult=1">Somente +18</a></li>
      </ul>
    </div>
    <div>
      <strong class="footer-heading">Sua leitura</strong>
      <ul class="footer-links">
        <li><a href="${base}library/">Minha estante</a></li>
        <li><a href="${base}search/">Buscar no acervo</a></li>
        <li><a href="${base}about/">Como funciona</a></li>
      </ul>
    </div>
    <div>
      <strong class="footer-heading">Transparência</strong>
      <ul class="footer-links">
        <li><a href="https://www.gutenberg.org/" target="_blank" rel="noopener noreferrer">Project Gutenberg ↗</a></li>
        <li><a href="https://anilist.co/" target="_blank" rel="noopener noreferrer">AniList ↗</a></li>
        <li><a href="https://mangadex.org/" target="_blank" rel="noopener noreferrer">MangaDex ↗</a></li>
        <li><a href="https://www.wattpad.com/" target="_blank" rel="noopener noreferrer">Wattpad ↗</a></li>
        <li><a href="https://github.com/evilcorpoficial-hue/evil-novel" target="_blank" rel="noopener noreferrer">Código no GitHub ↗</a></li>
      </ul>
    </div>
  </div>
  <div class="footer-base container">
    <span>© ${BUILD_YEAR} Evil Novel — projeto educacional.</span>
    <span>Clássicos em domínio público no Gutenberg; as demais obras exibem metadados, capa oficial carregada da fonte e link para a página oficial. Capas e textos pertencem aos acervos de origem.</span>
  </div>
</footer>`;
}

function layout({ title, description, base, body, fullTitle = false }) {
  const pageTitle = fullTitle ? esc(title) : `${esc(title)} — Evil Novel`;
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${pageTitle}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="theme-color" content="#11100f">
  <meta property="og:site_name" content="Evil Novel">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:type" content="website">
  <link rel="icon" href="${base}assets/img/favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,600;0,700;1,600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="${base}assets/css/style.css">
  <link rel="stylesheet" href="${base}assets/css/reader.css">
  <link rel="stylesheet" href="${base}assets/css/static.css">
  <script>window.LAYISTA_BASE = ${JSON.stringify(base)};</script>
</head>
<body>
  <a class="skip-link" href="#container">Ir para o conteúdo</a>
  <div id="wrapper">
    ${headerHtml(base)}
    <main id="container" tabindex="-1">
${body}
    </main>
    ${footerHtml(base)}
  </div>
  <div class="toast" data-toast role="status" aria-live="polite" hidden></div>
  <script src="${base}assets/js/site.js" defer></script>
</body>
</html>`;
}

/* ------------------------------------------------------------------ */
/* componentes                                                         */
/* ------------------------------------------------------------------ */

function externalCoverFallbackHtml(book, { large = false, hidden = false } = {}) {
  const typeClass = typeSlug(book.type);
  return `<span class="cover-fallback cover-fallback--external cover-fallback--${typeClass}${large ? ' cover-fallback--lg' : ''}" role="img" aria-label="Ficha de ${esc(book.title)} (${esc(typeLabel(book.type))})" data-cover-fallback${hidden ? ' hidden' : ''}>
      <span class="cover-type">${esc(typeLabel(book.type))}</span>
      <span class="cover-initials">${esc(initialsForBook(book))}</span>
      ${book.isAdult ? '<span class="cover-adult">18+</span>' : ''}
      <span class="cover-note">metadados · link oficial</span>
    </span>`;
}

function coverHtml(book, base, { large = false, eager = false } = {}) {
  const loadingAttrs = `${eager ? '' : 'loading="lazy" '}decoding="async"`;
  if (book.cover) {
    return `<img src="${base}${book.cover}" alt="Capa de ${esc(book.title)}" width="240" height="360" ${loadingAttrs}>`;
  }
  if (book.externalOnly && book.coverUrl) {
    return `<img class="cover-external" src="${esc(book.coverUrl)}" alt="Capa de ${esc(book.title)}" width="240" height="360" ${loadingAttrs} referrerpolicy="no-referrer" data-cover-external>
    ${externalCoverFallbackHtml(book, { large, hidden: true })}`;
  }
  if (book.externalOnly) {
    return externalCoverFallbackHtml(book, { large });
  }
  return `<span class="cover-fallback${large ? ' cover-fallback--lg' : ''}">${esc(initialsForBook(book))}</span>`;
}

function cardHtml(book, base) {
  const search = normalizeSearch(`${book.title} ${book.author} ${book.genres.join(' ')} ${book.year || ''} ${book.type} ${typeLabel(book.type)} ${book.provider}`);
  const metaLeft = book.externalOnly ? 'Link oficial' : `${book.chapters.length} cap.`;
  const verified = book.externalOnly ? `✓ ${esc(book.provider)}` : '✓ Domínio público';
  const verifiedTitle = book.externalOnly
    ? `Metadados públicos e link oficial em ${esc(book.provider)}`
    : 'Texto público no Project Gutenberg';
  return `<article class="novel-card${book.isAdult ? ' is-adult' : ''}" data-book="${esc(book.slug)}" data-type="${esc(book.type)}" data-adult="${book.isAdult ? '1' : '0'}" data-genres="${book.genreSlugs.join(' ')}" data-search="${esc(search)}">
  <a class="novel-card-link" href="${base}book/${book.slug}/" title="${esc(book.title)}">
    <div class="novel-cover">
      ${coverHtml(book, base)}
      <span class="cover-action" aria-hidden="true">${book.externalOnly ? 'Ver ficha →' : 'Ver obra →'}</span>
    </div>
    <div class="novel-card-body">
      <h2 class="novel-title">${esc(book.title)}</h2>
      <p class="novel-author">${esc(book.author)}</p>
      <div class="novel-meta">
        <span class="type-chip">${esc(typeLabel(book.type))}</span>
        ${book.isAdult ? '<span class="adult-chip">18+</span>' : ''}
      </div>
      <div class="novel-meta novel-meta--sub">
        <span class="chapter-count">${metaLeft}</span>
        <span class="verified-label" title="${verifiedTitle}">${verified}</span>
      </div>
    </div>
  </a>
</article>`;
}

function gridHtml(books, base, { ranked = false } = {}) {
  return `<div class="card-grid${ranked ? ' card-grid--ranked' : ''}">${books.map(book => cardHtml(book, base)).join('\n')}</div>`;
}

function typeShortcutsHtml(base, books) {
  const adultCount = books.filter(book => book.isAdult).length;
  const pills = ALL_TYPES.map(type =>
    `<a class="type-pill" href="${base}catalog/?type=${encodeURIComponent(type.type)}"><span>${esc(type.label)}</span><small>${type.count}</small></a>`
  ).join('');
  return `<div class="type-shortcuts" aria-label="Explorar por tipo">${pills}<a class="type-pill type-pill--adult" href="${base}catalog/?adult=1"><span>Somente +18</span><small>${adultCount}</small></a></div>`;
}

function genreLinks(book, base) {
  return book.genres.map(name =>
    `<a class="genre-tag" href="${base}catalog/?genre=${slugify(name)}">${esc(name)}</a>`
  ).join('');
}

/* ------------------------------------------------------------------ */
/* páginas                                                             */
/* ------------------------------------------------------------------ */

function buildHome(books) {
  const base = '';
  const classics = books.filter(book => !book.externalOnly);
  const external = books.filter(book => book.externalOnly);
  const featured = books.find(book => book.featured) || classics[0] || books[0];
  const authors = new Set(books.map(book => book.author)).size;
  const chapters = classics.reduce((total, book) => total + book.chapters.length, 0);
  const words = classics.reduce((total, book) => total + book.words, 0);
  const featuredClassics = [...classics]
    .sort((a, b) => (Number(b.featured) || 0) - (Number(a.featured) || 0))
    .slice(0, 2);
  const formatPicks = ['Manhwa', 'Manga', 'Light Novel', 'Fanfic']
    .map(type => external.find(book => book.type === type && book.isAdult) || external.find(book => book.type === type))
    .filter(Boolean);
  const highlights = [...featuredClassics, ...formatPicks].slice(0, 6);
  const showcaseSlugs = [
    'killing-stalking', 'solo-leveling', 'dormant-desires', 'a-new-feeling-draco-malfoy-fanfic',
    'the-beginning-after-the-end', 'come-back-to-me-mafia-romance', 'redo-of-healer-light-novel',
    'chainsaw-man', 'float', 'tamen-de-gushi', 'goth-girl-and-the-jock', 'yakuza-date-night',
  ];
  const showcase = showcaseSlugs.map(slug => external.find(book => book.slug === slug)).filter(Boolean);

  const featuredCover = coverHtml(featured, base, { large: true, eager: true });

  const body = `<section class="hero">
  <div class="container hero-grid">
    <div class="hero-copy">
      <span class="eyebrow"><span class="live-dot"></span> Catálogo multi-fonte no GitHub Pages</span>
      <h1>Histórias <em>reais.</em><br>Leitura do seu jeito.</h1>
      <p class="hero-lead">Clássicos com texto integral e fichas verificadas de novels, light novels, mangás, manhwas, manhuas, fanfics, quadrinhos e obras +18 sinalizadas. Salve favoritos, ajuste a leitura e continue de onde parou — tudo direto no navegador, sem cadastro.</p>
      <form class="hero-search" action="${base}search/" role="search">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
        <input type="search" name="q" placeholder="Título, autor ou tipo — ex.: manhwa" aria-label="Buscar título, autor ou gênero" required minlength="2">
        <button class="btn btn-primary" type="submit">Explorar acervo</button>
      </form>
      <div class="hero-proof">
        <span>✓ Clássicos com texto integral</span><span>✓ Mangás, manhwas, fanfics e +18 com link oficial</span><span>✓ Sem cadastro ou chave de API</span>
      </div>
    </div>
    <div class="hero-showcase">
      <div class="showcase-orbit orbit-one"></div><div class="showcase-orbit orbit-two"></div>
      <a class="featured-book" href="${base}book/${featured.slug}/">
        <span class="featured-kicker">DESTAQUE DO ACERVO</span>
        <div class="featured-cover">${featuredCover}<span class="verified-seal">✓ Domínio público</span></div>
        <div class="featured-info">
          <strong>${esc(featured.title)}</strong>
          <span>${esc(featured.author)}</span>
          <small>Conhecer esta obra <b>→</b></small>
        </div>
      </a>
    </div>
  </div>
  <div class="container hero-stats" aria-label="Números do acervo">
    <div><strong>${fmt(books.length)}</strong><span>obras no acervo</span></div>
    <div><strong>${fmt(authors)}</strong><span>autores no acervo</span></div>
    <div><strong>${fmt(classics.length)}</strong><span>obras com texto integral</span></div>
    <div class="source-stat"><span>FONTES DO CATÁLOGO</span><strong>Project Gutenberg <small>+ AniList · MangaDex · Wattpad</small></strong></div>
  </div>
</section>

<section class="container home-section" data-home-shelf hidden>
  <div class="section-head">
    <div><span class="section-kicker">NESTE NAVEGADOR</span><h2>Continue lendo</h2></div>
    <a class="see-all" href="${base}library/">Ver minha estante →</a>
  </div>
  <div class="continue-strip" data-home-continue></div>
</section>

<section class="container home-section" data-home-signals hidden>
  <div class="section-head">
    <div><span class="section-kicker">NO SEU NAVEGADOR</span><h2>Acessos recorrentes</h2></div>
    <a class="see-all" href="${base}catalog/?sort=access">Ver priorizados →</a>
  </div>
  <p class="signal-note">Prioridade e descobertas calculadas localmente a partir das obras que você abriu, salvou ou leu e das buscas e filtros que usou. Nada é enviado para servidores.</p>
  <div class="card-grid" data-home-signals-grid></div>
</section>

<section class="container home-section" id="destaques">
  <div class="section-head">
    <div><span class="section-kicker">ESCOLHAS PARA COMEÇAR</span><h2><a href="${base}catalog/">Destaques do acervo</a></h2></div>
    <a class="see-all" href="${base}catalog/">Ver todo o acervo →</a>
  </div>
  ${gridHtml(highlights, base)}
</section>

<section class="container home-section" id="formatos">
  <div class="section-head">
    <div><span class="section-kicker">ALÉM DOS CLÁSSICOS</span><h2><a href="${base}catalog/?type=Manhwa">Mangás, manhwas, fanfics e +18</a></h2></div>
    <a class="see-all" href="${base}catalog/">Explorar por tipo →</a>
  </div>
  <p class="signal-note">Fichas com metadados reais e capas oficiais carregadas de AniList, MangaDex e Wattpad, com link para a página oficial. Obras +18 levam o selo 18+; nenhum texto ou arquivo de capa protegido é copiado para este site.</p>
  ${typeShortcutsHtml(base, books)}
  ${gridHtml(showcase, base)}
</section>

<section class="container home-section" id="acervo">
  <div class="section-head">
    <div><span class="section-kicker">BIBLIOTECA COMPLETA</span><h2><a href="${base}catalog/">Todo o acervo</a></h2></div>
    <a class="see-all" href="${base}catalog/">Explorar com filtros →</a>
  </div>
  ${gridHtml(books, base)}
</section>

<section class="container home-section publish-cta">
  <div class="cta-box">
    <span class="section-kicker">LEITURA SEM COMPLICAÇÃO</span>
    <h2>Seu próximo clássico — ou seu próximo manhwa — começa com uma busca.</h2>
    <p>Os textos e capas dos clássicos vêm do <a href="https://www.gutenberg.org/" target="_blank" rel="noopener noreferrer">Project Gutenberg</a>, com catálogo público do <a href="https://gutendex.com/" target="_blank" rel="noopener noreferrer">Gutendex</a>. Mangás, manhwas, manhuas, light novels, fanfics, quadrinhos e obras +18 entram como fichas com metadados reais e capas oficiais carregadas de <a href="https://anilist.co/" target="_blank" rel="noopener noreferrer">AniList</a>, <a href="https://mangadex.org/" target="_blank" rel="noopener noreferrer">MangaDex</a> e <a href="https://www.wattpad.com/" target="_blank" rel="noopener noreferrer">Wattpad</a>, sempre com link para a página oficial. Nenhum título ou trecho é gerado por IA. Seus favoritos e o progresso de leitura ficam salvos apenas neste navegador.</p>
    <div class="cta-actions">
      <a class="btn btn-primary" href="${base}catalog/">Explorar o acervo</a>
      <a class="btn btn-outline" href="${base}library/">Abrir minha estante</a>
    </div>
    <small class="provider-credit">${fmt(classics.length)} clássicos com ${fmt(chapters)} capítulos e ${fmt(words)} palavras · ${fmt(external.length)} fichas externas, sendo ${fmt(ALL_ADULT_COUNT)} obras +18 sinalizadas · site estático no GitHub Pages</small>
  </div>
</section>`;

  return layout({
    title: 'Evil Novel — Clássicos, mangás, manhwas, fanfics e +18',
    description: 'Clássicos em domínio público com texto integral e fichas verificadas de mangás, manhwas, light novels, fanfics, quadrinhos e obras +18 com link oficial. Sem cadastro.',
    base,
    body,
    fullTitle: true,
  });
}

function buildCatalog(books) {
  const base = '../';
  const classicCount = books.filter(book => !book.externalOnly).length;
  const externalCount = books.length - classicCount;
  const options = ALL_GENRES.map(genre =>
    `<option value="${genre.slug}">${esc(genre.name)} (${genre.count})</option>`
  ).join('');
  const typeOptions = ALL_TYPES.map(type =>
    `<option value="${esc(type.type)}">${esc(type.label)} (${type.count})</option>`
  ).join('');
  const body = `<div class="container page" data-catalog-page>
  <nav class="breadcrumb" aria-label="Trilha"><a href="${base}">Início</a><span>/</span><span class="current">Acervo</span></nav>
  <div class="browse-head">
    <span class="section-kicker">ACERVO COMPLETO</span>
    <h1>Todo o acervo</h1>
    <p class="browse-lead">${fmt(books.length)} obras: ${fmt(classicCount)} clássicos em domínio público com texto integral e ${fmt(externalCount)} fichas de mangás, manhwas, manhuas, light novels, web novels, originais, fanfics, quadrinhos e +18 com metadados reais e link oficial. Filtre por título, autor, tipo, gênero ou classificação.</p>
  </div>
  ${typeShortcutsHtml(base, books)}
  <div class="catalog-toolbar">
    <label class="catalog-field catalog-field--grow">
      <span class="sr-only">Filtrar por título, autor ou gênero</span>
      <input type="search" placeholder="Filtrar por título, autor ou gênero" data-catalog-search autocomplete="off">
    </label>
    <label class="catalog-field">
      <span class="sr-only">Tipo de obra</span>
      <select data-catalog-type><option value="">Todos os tipos</option>${typeOptions}</select>
    </label>
    <label class="catalog-field">
      <span class="sr-only">Gênero</span>
      <select data-catalog-genre><option value="">Todos os gêneros</option>${options}</select>
    </label>
    <label class="catalog-field">
      <span class="sr-only">Classificação</span>
      <select data-catalog-audience>
        <option value="">Todos os públicos</option>
        <option value="1">Somente +18</option>
        <option value="0">Sem +18</option>
      </select>
    </label>
    <label class="catalog-field">
      <span class="sr-only">Ordenar</span>
      <select data-catalog-sort>
        <option value="">Ordem do acervo</option>
        <option value="access">Acessos recorrentes (local)</option>
      </select>
    </label>
    <span class="catalog-count" data-catalog-count>${fmt(books.length)} obras</span>
  </div>
  <p class="catalog-filter-empty" data-catalog-empty hidden>Nenhuma obra encontrada com esses filtros. <button type="button" class="linklike" data-catalog-clear>Limpar filtros</button></p>
  <div data-catalog-grid>
    ${gridHtml(books, base)}
  </div>
</div>`;
  return layout({
    title: 'Todo o acervo',
    description: 'Explore clássicos em domínio público, mangás, manhwas, manhuas, light novels, fanfics, quadrinhos e obras +18 do Evil Novel.',
    base,
    body,
  });
}

function buildBook(book, books) {
  const base = '../../';
  const isExternal = Boolean(book.externalOnly);
  const related = books
    .filter(other => other.slug !== book.slug)
    .map(other => {
      let score = 0;
      if (other.author === book.author) score += 2;
      if (other.type === book.type) score += 1;
      for (const genre of other.genreSlugs) if (book.genreSlugs.includes(genre)) score += 1;
      return { other, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(item => item.other);

  const chaptersHtml = book.chapters.map(chapter =>
    `<li><a href="${base}book/${book.slug}/chapter-${chapter.number}/"><span class="archive-bullet" aria-hidden="true"></span><span class="archive-text">${esc(chapterLabel(chapter))}</span></a></li>`
  ).join('');

  const firstGenreSlug = book.genreSlugs[0];
  const firstGenreName = book.genres[0] || 'Acervo';
  const sourceLink = `<a href="${esc(book.sourceUrl)}" target="_blank" rel="noopener noreferrer" data-official-link data-book-slug="${esc(book.slug)}">${esc(book.provider)} ↗</a>`;
  const metaRows = [
    `<li><span class="meta-label">Autor:</span><span>${esc(book.author)}</span></li>`,
    `<li class="genre-row"><span class="meta-label">Gêneros:</span>${genreLinks(book, base)}</li>`,
    `<li><span class="meta-label">Publicação:</span><span>${esc(book.year || 'Não informada')}</span></li>`,
    `<li><span class="meta-label">Idioma:</span><span>${esc(isExternal ? languageLabel(book.language) : 'Inglês (texto original)')}</span></li>`,
    `<li><span class="meta-label">Tipo:</span><span>${esc(typeLabel(book.type))}</span></li>`,
    isExternal
      ? `<li><span class="meta-label">Classificação:</span><span>${book.isAdult ? '<span class="adult-badge">18+</span> Somente para adultos' : 'Livre'}</span></li>`
      : `<li><span class="meta-label">Capítulos:</span><span>${fmt(book.chapters.length)}</span></li>`,
    `<li><span class="meta-label">Fonte:</span>${sourceLink}</li>`,
  ].join('\n            ');

  const rateInfo = isExternal
    ? `<span>${esc(typeLabel(book.type))}</span><span class="meta-sep">•</span>
            <span>${esc(book.year || 'Ano não informado')}</span><span class="meta-sep">•</span>
            <span>${esc(book.provider)}</span><span class="meta-sep">•</span>
            <span>${book.isAdult ? '18+' : 'Livre'}</span>`
    : `<span>${esc(book.year || 'Ano não informado')}</span><span class="meta-sep">•</span>
            <span>${fmt(book.chapters.length)} capítulos</span><span class="meta-sep">•</span>
            <span>${fmt(book.words)} palavras</span>`;

  const actions = isExternal
    ? `<a class="btn btn-primary btn-read" href="${esc(book.sourceUrl)}" target="_blank" rel="noopener noreferrer" data-official-link data-book-slug="${esc(book.slug)}">Ver na fonte oficial (${esc(book.provider)}) ↗</a>
            <button class="btn btn-outline" type="button" data-bookmark="${esc(book.slug)}" aria-pressed="false"><span data-bookmark-label>+ Minha estante</span></button>`
    : `<a class="btn btn-primary btn-read" href="${base}book/${book.slug}/chapter-1/">Ler agora <span>→</span></a>
            <button class="btn btn-outline" type="button" data-bookmark="${esc(book.slug)}" aria-pressed="false"><span data-bookmark-label>+ Minha estante</span></button>
            <a class="btn btn-outline" href="${esc(book.sourceUrl)}" target="_blank" rel="noopener noreferrer" data-official-link data-book-slug="${esc(book.slug)}">Baixar no Gutenberg ↗</a>`;

  const hostingPanel = isExternal
    ? `<div class="hosting-panel">
            <p class="hosting-note"><strong>Ficha de catálogo.</strong> O Evil Novel exibe apenas metadados públicos, a capa carregada da CDN oficial e o link para a página oficial em ${esc(book.provider)}. O texto e as artes completas estão disponíveis somente na fonte de origem — nenhum conteúdo protegido é copiado ou hospedado aqui.</p>
            ${book.isAdult ? '<p class="hosting-note">Obra sinalizada como <strong>+18</strong>. O acesso à fonte oficial é destinado apenas a maiores de 18 anos.</p>' : ''}
            <p class="hosting-note">Salve na sua estante para encontrar depois: os favoritos ficam somente neste navegador. <a href="${base}library/">Abrir minha estante</a>.</p>
          </div>`
    : `<div class="hosting-panel">
            <p class="hosting-note">Este é um site estático: favoritos e progresso ficam salvos somente neste navegador. <a href="${base}library/">Abrir minha estante</a>.</p>
          </div>`;

  const chaptersSection = isExternal
    ? `<section class="book-chapters external-access">
        <div class="section-head">
          <div><span class="section-kicker">ONDE LER</span><h2>Conteúdo na fonte oficial</h2></div>
        </div>
        <p class="external-note">${esc(book.title)} está catalogada em ${esc(book.provider)}. Este site não hospeda capítulos nem imagens desta obra; use o botão abaixo para abrir a página oficial em uma nova aba.</p>
        <div class="book-actions">
          <a class="btn btn-primary" href="${esc(book.sourceUrl)}" target="_blank" rel="noopener noreferrer" data-official-link data-book-slug="${esc(book.slug)}">Abrir em ${esc(book.provider)} ↗</a>
          <button class="btn btn-outline" type="button" data-bookmark="${esc(book.slug)}" aria-pressed="false"><span data-bookmark-label>+ Minha estante</span></button>
        </div>
      </section>`
    : `<section class="book-chapters">
        <div class="section-head">
          <div><span class="section-kicker">LEIA ONLINE</span><h2>Capítulos <small>(${fmt(book.chapters.length)})</small></h2></div>
        </div>
        <ul class="archive-list">${chaptersHtml}</ul>
      </section>`;

  const body = `<div class="container page" data-book-page data-book-slug="${esc(book.slug)}" data-book-type="${esc(book.type)}" data-book-genres="${esc(book.genreSlugs.join(' '))}">
  <nav class="breadcrumb" aria-label="Trilha">
    <a href="${base}">Início</a><span>/</span>
    <a href="${base}catalog/${firstGenreSlug ? `?genre=${firstGenreSlug}` : ''}">${esc(firstGenreName)}</a><span>/</span>
    <span class="current">${esc(book.title)}</span>
  </nav>
  <div class="book-layout">
    <div class="book-main">
      <div class="book-header">
        <div class="book-cover">${coverHtml(book, base, { large: true, eager: true })}</div>
        <div class="book-intro">
          <span class="section-kicker">${isExternal ? `FICHA DE CATÁLOGO · ${esc(book.provider.toUpperCase())}` : 'OBRA EM DOMÍNIO PÚBLICO'}</span>
          <h1>${esc(book.title)}${book.isAdult ? ' <span class="adult-badge">18+</span>' : ''}</h1>
          <p class="alt-title"><em>${esc(book.author)}</em></p>
          <div class="rate-info">
            ${rateInfo}
          </div>
          <ul class="book-meta">
            ${metaRows}
          </ul>
          <div class="book-actions">
            ${actions}
          </div>
          ${hostingPanel}
          <div class="book-share">
            <span>Compartilhar:</span>
            <button class="btn btn-xs btn-outline" type="button" data-share-copy>Copiar link</button>
            <a class="btn btn-xs btn-outline" href="https://github.com/evilcorpoficial-hue/evil-novel" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
          </div>
        </div>
      </div>
      <section class="book-desc">
        <h2>Sinopse</h2>
        <div class="desc-text">${esc(book.description)}</div>
      </section>
      ${chaptersSection}
      <section class="related">
        <h2>Você também pode gostar</h2>
        ${gridHtml(related, base)}
      </section>
    </div>
  </div>
</div>`;

  return layout({
    title: book.title,
    description: book.description,
    base,
    body,
  });
}

function buildChapter(book, chapter, index) {
  const base = '../../../';
  const prev = index > 0 ? book.chapters[index - 1] : null;
  const next = index < book.chapters.length - 1 ? book.chapters[index + 1] : null;
  const title = `Capítulo ${chapter.number}${chapter.title ? `: ${chapter.title}` : ''}`;
  const paragraphs = chapter.content
    .split(/\n{2,}/)
    .map(part => part.trim())
    .filter(Boolean)
    .map(part => `<p>${formatParagraph(part)}</p>`)
    .join('\n');

  const options = book.chapters.map(item =>
    `<option value="${item.number}" data-href="${base}book/${book.slug}/chapter-${item.number}/"${item.number === chapter.number ? ' selected' : ''}>Cap. ${item.number}${item.title ? `: ${esc(item.title)}` : ''}</option>`
  ).join('');

  const prevLink = prev
    ? `<a class="btn btn-sm btn-outline" href="${base}book/${book.slug}/chapter-${prev.number}/" data-chapter-nav="prev">← Anterior</a>`
    : `<span class="btn btn-sm btn-outline is-disabled" aria-disabled="true">← Anterior</span>`;
  const nextLink = next
    ? `<a class="btn btn-sm btn-outline" href="${base}book/${book.slug}/chapter-${next.number}/" data-chapter-nav="next">Próxima →</a>`
    : `<span class="btn btn-sm btn-outline is-disabled" aria-disabled="true">Próxima →</span>`;

  const endPrev = prev
    ? `<a class="btn btn-sm btn-outline" href="${base}book/${book.slug}/chapter-${prev.number}/">← Cap. anterior</a>`
    : '';
  const endNext = next
    ? `<a class="btn btn-sm btn-primary" href="${base}book/${book.slug}/chapter-${next.number}/">Próximo capítulo →</a>`
    : `<span class="end-note">Você chegou ao final desta obra.</span>`;

  const body = `<div class="reader-page" data-reader-page data-book-slug="${book.slug}" data-book-title="${esc(book.title)}" data-book-author="${esc(book.author)}" data-book-type="${esc(book.type)}" data-book-genres="${esc(book.genreSlugs.join(' '))}" data-chapter-number="${chapter.number}" data-chapter-title="${esc(chapter.title || '')}" data-total-chapters="${book.chapters.length}">
  <div class="container reader-head">
    <nav class="breadcrumb" aria-label="Trilha">
      <a href="${base}">Início</a><span>/</span>
      <a href="${base}book/${book.slug}/">${esc(book.title)}</a><span>/</span>
      <span class="current">Capítulo ${chapter.number}</span>
    </nav>
    <h1 class="chapter-title">${esc(title)}</h1>
    <div class="chapter-sub">
      <a href="${base}book/${book.slug}/">${esc(book.title)}</a>
      <span class="meta-sep">•</span>
      <span>${esc(book.author)}</span>
      <span class="meta-sep">•</span>
      <span>${fmt(countWords(chapter.content))} palavras</span>
    </div>
  </div>

  <div class="reader-nav">
    <div class="container reader-nav-inner">
      ${prevLink}
      <div class="chapter-jump">
        <select data-chapter-jump aria-label="Ir para capítulo">${options}</select>
      </div>
      ${nextLink}
    </div>
  </div>

  <div class="reader-body theme-paper" data-reader-body>
    <article class="reader-content width-standard" data-reader-content>
${paragraphs}
    </article>

    <div class="reader-footer container">
      <div class="reader-actions">
        <a class="btn btn-xs btn-outline" href="${base}book/${book.slug}/">Voltar à obra</a>
        <button type="button" class="btn btn-xs btn-outline" data-reader-settings-open>Configurações de leitura</button>
      </div>
      <div class="reader-end-nav">
        ${endPrev}
        ${endNext}
      </div>
      <p class="hotkey-hint">Dica: use as teclas <kbd>A</kbd> e <kbd>D</kbd> para navegar entre capítulos.</p>
    </div>
  </div>
</div>

<div class="reader-settings" data-reader-settings hidden>
  <div class="rs-panel" role="dialog" aria-modal="true" aria-labelledby="rs-title">
    <div class="rs-head">
      <strong id="rs-title">Configurações de leitura</strong>
      <button type="button" class="linklike" data-reader-settings-close aria-label="Fechar">✕</button>
    </div>
    <label class="rs-row"><span>Tema</span>
      <select data-rs="theme">
        <option value="paper">Papel</option>
        <option value="light">Claro</option>
        <option value="sepia">Sépia</option>
        <option value="night">Noturno</option>
      </select>
    </label>
    <label class="rs-row"><span>Tamanho da fonte</span>
      <select data-rs="fontSize">
        <option value="17">Pequeno</option>
        <option value="20" selected>Médio</option>
        <option value="23">Grande</option>
        <option value="26">Muito grande</option>
      </select>
    </label>
    <label class="rs-row"><span>Largura do texto</span>
      <select data-rs="width">
        <option value="width-compact">Estreita</option>
        <option value="width-standard" selected>Padrão</option>
        <option value="width-wide">Larga</option>
      </select>
    </label>
    <label class="rs-row"><span>Justificar texto</span>
      <input type="checkbox" data-rs="justify">
    </label>
    <div class="rs-reset"><button type="button" class="linklike" data-rs-reset>Restaurar padrões</button></div>
  </div>
</div>`;

  return layout({
    title: `${title} — ${book.title}`,
    description: `Leia ${title} de ${book.title}, de ${book.author}, em domínio público no Project Gutenberg.`,
    base,
    body,
  });
}

function buildSearch(books) {
  const base = '../';
  const typeOptions = ALL_TYPES.map(type =>
    `<option value="${esc(type.type)}">${esc(type.label)} (${type.count})</option>`
  ).join('');
  const body = `<div class="container page" data-search-page>
  <nav class="breadcrumb" aria-label="Trilha"><a href="${base}">Início</a><span>/</span><span class="current">Buscar</span></nav>
  <div class="browse-head">
    <span class="section-kicker">BUSCA NO ACERVO</span>
    <h1>Encontrar uma obra</h1>
    <p class="browse-lead">Busque por título, autor, gênero ou tipo — de clássicos a mangás, manhwas, fanfics, quadrinhos e obras +18. A procura é feita no seu navegador e os termos recorrentes ficam apenas neste dispositivo para priorizar resultados.</p>
  </div>
  <form class="search-page-form" action="${base}search/" method="get" role="search" data-search-form>
    <label class="sr-only" for="search-page-input">Buscar título, autor, gênero ou tipo</label>
    <input id="search-page-input" type="search" name="q" placeholder="Ex.: Sherlock Holmes, terror, manhwa, fanfic" autocomplete="off" data-search-input>
    <label class="sr-only" for="search-page-type">Tipo de obra</label>
    <select id="search-page-type" data-search-type aria-label="Filtrar por tipo de obra"><option value="">Todos os tipos</option>${typeOptions}</select>
    <label class="sr-only" for="search-page-audience">Classificação</label>
    <select id="search-page-audience" data-search-audience aria-label="Filtrar por classificação">
      <option value="">Todos os públicos</option>
      <option value="1">Somente +18</option>
      <option value="0">Sem +18</option>
    </select>
    <button class="btn btn-primary" type="submit">Buscar</button>
  </form>
  <div class="search-page-meta">
    <p class="result-count" data-search-count>${fmt(books.length)} obras no acervo</p>
    <a class="btn btn-xs btn-outline" data-gutenberg-search href="https://www.gutenberg.org/ebooks/search/?query=" target="_blank" rel="noopener noreferrer">Buscar clássicos no Project Gutenberg ↗</a>
  </div>
  <p class="catalog-filter-empty" data-search-empty hidden>Nenhuma obra do acervo corresponde à busca. Tente outro termo, ajuste os filtros ou procure diretamente no <a data-gutenberg-search-link href="https://www.gutenberg.org/ebooks/search/?query=" target="_blank" rel="noopener noreferrer">Project Gutenberg</a>. <button type="button" class="linklike" data-search-clear>Limpar busca e filtros</button></p>
  <div data-search-grid>
    ${gridHtml(books, base)}
  </div>
  <noscript><p class="catalog-filter-empty">A busca usa JavaScript; todas as obras estão listadas acima.</p></noscript>
</div>`;
  return layout({
    title: 'Buscar no acervo',
    description: 'Busque por título, autor, gênero ou tipo no catálogo do Evil Novel: clássicos, mangás, manhwas, manhuas, light novels, fanfics, quadrinhos e obras +18.',
    base,
    body,
  });
}

function buildLibrary() {
  const base = '../';
  const body = `<div class="container page" data-library-page>
  <nav class="breadcrumb" aria-label="Trilha"><a href="${base}">Início</a><span>/</span><span class="current">Minha estante</span></nav>
  <div class="browse-head">
    <span class="section-kicker">SALVA NESTE NAVEGADOR</span>
    <h1>Minha estante</h1>
    <p class="browse-lead">Seus favoritos e o ponto de leitura dos clássicos ficam guardados apenas neste navegador. Obras externas aparecem como fichas com link oficial. Nada é enviado para servidores e ninguém mais tem acesso.</p>
  </div>
  <section class="home-section">
    <div class="section-head"><div><span class="section-kicker">DE ONDE VOCÊ PAROU</span><h2>Continuar lendo</h2></div></div>
    <div class="continue-strip" data-library-continue></div>
    <p class="catalog-filter-empty" data-library-empty-continue hidden>Ainda não há uma leitura em andamento. <a href="${base}catalog/">Escolha um clássico para começar.</a></p>
  </section>
  <section class="home-section">
    <div class="section-head"><div><span class="section-kicker">FAVORITOS</span><h2>Obras salvas</h2></div></div>
    <div data-library-bookmarks></div>
    <p class="catalog-filter-empty" data-library-empty-bookmarks hidden>Você ainda não salvou nenhuma obra. Na página de um livro, toque em <strong>+ Minha estante</strong>.</p>
  </section>
  <div class="catalog-empty" data-library-empty>
    <span class="empty-icon" aria-hidden="true">✦</span>
    <div><strong>Sua estante está vazia.</strong><p>As obras que você salvar e o progresso de leitura dos clássicos aparecerão aqui.</p></div>
    <a class="btn btn-sm btn-outline" href="${base}catalog/">Explorar o acervo</a>
  </div>
  <noscript><p class="catalog-filter-empty">A estante local precisa de JavaScript para funcionar.</p></noscript>
</div>`;
  return layout({
    title: 'Minha estante',
    description: 'Seus favoritos e o progresso de leitura salvos no navegador.',
    base,
    body,
  });
}

function buildAbout(books) {
  const base = '../';
  const classics = books.filter(book => !book.externalOnly);
  const external = books.filter(book => book.externalOnly);
  const chapters = classics.reduce((total, book) => total + book.chapters.length, 0);
  const adultCount = books.filter(book => book.isAdult).length;
  const providers = Array.from(new Set(external.map(book => book.provider))).sort();
  const body = `<div class="container page prose-page">
  <nav class="breadcrumb" aria-label="Trilha"><a href="${base}">Início</a><span>/</span><span class="current">Sobre</span></nav>
  <div class="browse-head">
    <span class="section-kicker">TRANSPARÊNCIA</span>
    <h1>Sobre o Evil Novel</h1>
    <p class="browse-lead">Um catálogo de histórias reais — clássicos em domínio público com texto integral e fichas verificadas de mangás, manhwas, fanfics, quadrinhos e obras +18 com link oficial — publicado de graça como site estático no GitHub Pages.</p>
  </div>
  <div class="prose">
    <section>
      <h2>O que você encontra aqui</h2>
      <p>O acervo reúne <strong>${fmt(books.length)} obras reais</strong>: ${fmt(classics.length)} clássicos em domínio público com ${fmt(chapters)} capítulos e texto integral para leitura online, e ${fmt(external.length)} fichas de catálogo de novels, light novels, web novels, originais, mangás, manhwas, manhuas, fanfics e quadrinhos, sendo ${fmt(adultCount)} obras sinalizadas com o selo <strong>18+</strong>. São nove tipos de obra, e todos os títulos, autores e sinopses vêm de fontes públicas verificáveis — nenhum título, autor ou trecho foi inventado por IA.</p>
    </section>
    <section>
      <h2>De onde vêm os textos, metadados e capas</h2>
      <p>Os textos integrais, capas e metadados dos clássicos vêm do <a href="https://www.gutenberg.org/" target="_blank" rel="noopener noreferrer">Project Gutenberg</a>, a mais antiga biblioteca digital de livros de domínio público. O catálogo público é consultado pelo <a href="https://gutendex.com/" target="_blank" rel="noopener noreferrer">Gutendex</a>, uma API aberta sobre o acervo do Gutenberg. Esses clássicos estão disponíveis em inglês, no idioma original em que foram catalogados.</p>
      <p>As fichas das obras contemporâneas usam apenas metadados públicos, capas oficiais carregadas diretamente das CDNs de origem e o link para a página oficial em ${providers.map(name => `<strong>${esc(name)}</strong>`).join(', ')}. Nenhum capítulo, texto integral ou arquivo de capa protegida dessas obras é copiado ou hospedado neste site: as imagens são exibidas a partir da fonte e a leitura acontece na página oficial, em uma nova aba. Para obras +18, o acesso ao conteúdo completo é destinado apenas a maiores de 18 anos.</p>
    </section>
    <section>
      <h2>Como funcionam o selo 18+ e a priorização local</h2>
      <p>Obras +18 recebem um chip <strong>18+</strong> nos cards e um selo na página da obra, sem bloquear a navegação. Você pode filtrar o catálogo e a busca por <em>Somente +18</em> ou <em>Sem +18</em>.</p>
      <p>Para ajudar você a encontrar o que interessa, a versão estática registra de forma anônima, <strong>apenas no localStorage deste navegador</strong>, quais fichas foram abertas, salvas ou lidas e quais termos de busca, tipos e gêneros foram usados. Esses acessos recorrentes ordenam o catálogo e os destaques locais; nada é enviado para servidores e você pode apagar esses dados limpando os dados do site no navegador.</p>
    </section>
    <section>
      <h2>Por que este site é estático</h2>
      <p>O GitHub Pages hospeda apenas arquivos estáticos (HTML, CSS e JavaScript), sem servidor Node, banco de dados ou login. Para caber nesse formato, esta versão não tem contas, comentários nem downloads controlados pelo servidor. Em troca, é gratuita, rápida e não precisa de nenhuma chave de API.</p>
      <p>Seus favoritos e o ponto de leitura ficam salvos no <strong>localStorage</strong> do próprio navegador. Se você trocar de navegador ou apagar os dados do site, essa estante local é perdida. A versão completa do projeto, com cadastro, comentários, biblioteca, sincronização multi-fonte e API de busca, continua no repositório e pode ser executada por conta própria.</p>
    </section>
    <section>
      <h2>Código e licença</h2>
      <p>O código está disponível em <a href="https://github.com/evilcorpoficial-hue/evil-novel" target="_blank" rel="noopener noreferrer">github.com/evilcorpoficial-hue/evil-novel</a>. A cada atualização na branch principal, uma automação do GitHub Actions baixa os textos do Gutenberg, gera as páginas estáticas e publica no GitHub Pages.</p>
      <p>Os textos e capas dos clássicos são de domínio público; os metadados e as obras das demais fontes pertencem aos seus acervos de origem. O código do projeto é aberto para fins educacionais.</p>
    </section>
    <section>
      <h2>O que significa “domínio público”?</h2>
      <p>Obras em domínio público podem ser lidas, copiadas e compartilhadas livremente porque seus direitos autorais expiraram ou nunca existiram. As regras variam por país; este site reúne obras disponibilizadas pelo Project Gutenberg.</p>
    </section>
  </div>
  <div class="cta-actions about-actions">
    <a class="btn btn-primary" href="${base}catalog/">Explorar o acervo</a>
    <a class="btn btn-outline" href="${base}catalog/?adult=1">Ver obras +18</a>
    <a class="btn btn-outline" href="https://github.com/evilcorpoficial-hue/evil-novel" target="_blank" rel="noopener noreferrer">Ver código no GitHub ↗</a>
  </div>
</div>`;
  return layout({
    title: 'Sobre o projeto',
    description: 'Como funciona o Evil Novel: clássicos em domínio público do Project Gutenberg, fichas multi-fonte com metadados e links oficiais, selo 18+ e priorização local no GitHub Pages.',
    base,
    body,
  });
}

function build404() {
  const base = BASE_PATH;
  const body = `<div class="container page">
  <nav class="breadcrumb" aria-label="Trilha"><a href="${base}">Início</a><span>/</span><span class="current">Página não encontrada</span></nav>
  <div class="catalog-empty">
    <span class="empty-icon" aria-hidden="true">404</span>
    <div><strong>Esta página não existe.</strong><p>O endereço pode ter mudado ou a obra não faz parte do acervo.</p></div>
    <a class="btn btn-sm btn-primary" href="${base}catalog/">Voltar ao acervo</a>
  </div>
</div>`;
  return layout({
    title: 'Página não encontrada',
    description: 'Página não encontrada no Evil Novel.',
    base,
    body,
  });
}

/* ------------------------------------------------------------------ */
/* escrita                                                             */
/* ------------------------------------------------------------------ */

function writeRoute(route, html) {
  const dir = route ? path.join(OUT, route) : OUT;
  ensureDir(dir);
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
}

async function main() {
  const startedAt = Date.now();
  console.log('Evil Novel — build estático');
  console.log(`  destino: ${OUT}`);
  if (fs.existsSync(OUT)) fs.rmSync(OUT, { recursive: true, force: true });
  ensureDir(OUT);

  ensureDir(path.join(OUT, 'assets', 'css'));
  ensureDir(path.join(OUT, 'assets', 'js'));
  ensureDir(path.join(OUT, 'assets', 'img'));
  ensureDir(path.join(OUT, 'assets', 'covers'));

  // assets
  fs.copyFileSync(path.join(PUBLIC_DIR, 'css', 'style.css'), path.join(OUT, 'assets', 'css', 'style.css'));
  fs.copyFileSync(path.join(PUBLIC_DIR, 'css', 'reader.css'), path.join(OUT, 'assets', 'css', 'reader.css'));
  fs.copyFileSync(path.join(SRC_DIR, 'static.css'), path.join(OUT, 'assets', 'css', 'static.css'));
  fs.copyFileSync(path.join(SRC_DIR, 'site.js'), path.join(OUT, 'assets', 'js', 'site.js'));
  fs.copyFileSync(path.join(PUBLIC_DIR, 'img', 'favicon.svg'), path.join(OUT, 'assets', 'img', 'favicon.svg'));

  // catálogo
  console.log('\nCarregando catálogo (clássicos do Gutenberg + fichas multi-fonte)...');
  const books = await loadCatalog();
  ALL_GENRES = buildGenres(books);
  ALL_TYPES = buildTypeStats(books);
  ALL_ADULT_COUNT = books.filter(book => book.isAdult).length;

  console.log('\nBaixando capas dos clássicos...');
  for (const book of books) {
    if (book.externalOnly) continue;
    const cover = await getBookCover(book);
    if (cover) {
      const rel = `assets/covers/${book.slug}.jpg`;
      fs.writeFileSync(path.join(OUT, rel), cover);
      book.cover = rel;
    }
  }

  // páginas
  console.log('\nGerando páginas...');
  writeRoute('', buildHome(books));
  writeRoute('catalog', buildCatalog(books));
  writeRoute('search', buildSearch(books));
  writeRoute('library', buildLibrary());
  writeRoute('about', buildAbout(books));
  fs.writeFileSync(path.join(OUT, '404.html'), build404(), 'utf8');

  let pageCount = 6;
  for (const book of books) {
    writeRoute(`book/${book.slug}`, buildBook(book, books));
    pageCount++;
    book.chapters.forEach((chapter, index) => {
      writeRoute(`book/${book.slug}/chapter-${chapter.number}`, buildChapter(book, chapter, index));
      pageCount++;
    });
  }

  // dados para a estante local e priorização por acessos recorrentes
  const catalog = books.map(book => ({
    slug: book.slug,
    title: book.title,
    author: book.author,
    year: book.year,
    type: book.type,
    typeLabel: typeLabel(book.type),
    isAdult: Boolean(book.isAdult),
    provider: book.provider,
    externalOnly: Boolean(book.externalOnly),
    sourceId: book.sourceId,
    language: book.language || 'en',
    genres: book.genres,
    genreSlugs: book.genreSlugs,
    description: book.description,
    cover: book.cover,
    coverUrl: book.coverUrl || null,
    chapters: book.chapters.map(chapter => ({ number: chapter.number, title: chapter.title })),
    words: book.words,
    gutenbergId: book.gutenbergId || null,
    sourceUrl: book.sourceUrl,
  }));
  fs.writeFileSync(path.join(OUT, 'catalog.json'), JSON.stringify(catalog), 'utf8');

  // sitemap / robots
  const urls = ['', 'catalog/', 'search/', 'library/', 'about/'];
  for (const book of books) {
    urls.push(`book/${book.slug}/`);
    for (const chapter of book.chapters) urls.push(`book/${book.slug}/chapter-${chapter.number}/`);
  }
  const lastmod = new Date().toISOString().slice(0, 10);
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(url => `  <url><loc>${SITE_URL}${url}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')}\n</urlset>\n`;
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'), sitemap, 'utf8');
  fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}sitemap.xml\n`, 'utf8');
  fs.writeFileSync(path.join(OUT, '.nojekyll'), '', 'utf8');

  const totalBytes = (function dirSize(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).reduce((sum, entry) => {
      const full = path.join(dir, entry.name);
      return sum + (entry.isDirectory() ? dirSize(full) : fs.statSync(full).size);
    }, 0);
  })(OUT);

  console.log(`\nPronto: ${pageCount} páginas, ${books.length} obras, ${books.reduce((n, b) => n + b.chapters.length, 0)} capítulos.`);
  console.log(`Tamanho de dist/: ${(totalBytes / 1024 / 1024).toFixed(2)} MB`);
  console.log(`Site: ${SITE_URL}`);
  console.log(`Build concluído em ${((Date.now() - startedAt) / 1000).toFixed(1)}s.`);
}

main().catch(error => {
  console.error('\nFalha no build estático:', error);
  process.exitCode = 1;
});
