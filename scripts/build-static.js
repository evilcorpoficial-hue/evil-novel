'use strict';

/**
 * Gera a versão estática pública do Evil Novel para o GitHub Pages.
 *
 * - Textos, capas e metadados vêm do Project Gutenberg (domínio público).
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

let ALL_GENRES = [];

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
  for (const meta of BOOK_META) {
    const raw = await getBookText(meta);
    const chapters = splitBookText(raw, {
      startMarker: meta.startMarker,
      startLast: meta.startLast,
    });
    if (!chapters.length) throw new Error(`Não foi possível dividir o texto de ${meta.title}.`);
    const words = chapters.reduce((total, chapter) => total + countWords(chapter.content), 0);
    books.push({
      ...meta,
      chapters,
      words,
      cover: null,
      genreSlugs: meta.genres.map(slugify),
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

/* ------------------------------------------------------------------ */
/* layout                                                              */
/* ------------------------------------------------------------------ */

function headerHtml(base) {
  const genreLinks = ALL_GENRES.map(genre =>
    `<a href="${base}catalog/?genre=${genre.slug}">${esc(genre.name)} <span class="genre-count">${genre.count}</span></a>`
  ).join('');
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
      <p>Um espaço para descobrir histórias reais, guardar favoritos e ler no seu ritmo — com transparência sobre a origem de cada obra.</p>
      <span class="footer-source">Textos e capas: Project Gutenberg · Catálogo: Gutendex · Versão estática: GitHub Pages</span>
    </div>
    <div>
      <strong class="footer-heading">Descobrir</strong>
      <ul class="footer-links">
        <li><a href="${base}catalog/">Todo o acervo</a></li>
        <li><a href="${base}catalog/?genre=classicos">Clássicos</a></li>
        <li><a href="${base}catalog/?genre=terror">Terror</a></li>
        <li><a href="${base}catalog/?genre=infantojuvenil">Infantojuvenil</a></li>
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
        <li><a href="https://gutendex.com/" target="_blank" rel="noopener noreferrer">Gutendex ↗</a></li>
        <li><a href="https://github.com/evilcorpoficial-hue/evil-novel" target="_blank" rel="noopener noreferrer">Código no GitHub ↗</a></li>
      </ul>
    </div>
  </div>
  <div class="footer-base container">
    <span>© ${BUILD_YEAR} Evil Novel — projeto educacional.</span>
    <span>Obras em domínio público; textos e capas pertencem aos seus acervos de origem.</span>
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

function coverHtml(book, base, { large = false, eager = false } = {}) {
  if (book.cover) {
    return `<img src="${base}${book.cover}" alt="Capa de ${esc(book.title)}" width="240" height="360" ${eager ? '' : 'loading="lazy"'}>`;
  }
  return `<span class="cover-fallback${large ? ' cover-fallback--lg' : ''}">${esc(initialsForBook(book))}</span>`;
}

function cardHtml(book, base) {
  const search = normalizeSearch(`${book.title} ${book.author} ${book.genres.join(' ')} ${book.year}`);
  return `<article class="novel-card" data-book="${book.slug}" data-genres="${book.genreSlugs.join(' ')}" data-search="${esc(search)}">
  <a class="novel-card-link" href="${base}book/${book.slug}/" title="${esc(book.title)}">
    <div class="novel-cover">
      ${coverHtml(book, base)}
      <span class="cover-action" aria-hidden="true">Ver obra →</span>
    </div>
    <div class="novel-card-body">
      <h2 class="novel-title">${esc(book.title)}</h2>
      <p class="novel-author">${esc(book.author)}</p>
      <div class="novel-meta">
        <span class="chapter-count">${book.chapters.length} cap.</span>
        <span class="verified-label" title="Texto público no Project Gutenberg">✓ Domínio público</span>
      </div>
    </div>
  </a>
</article>`;
}

function gridHtml(books, base, { ranked = false } = {}) {
  return `<div class="card-grid${ranked ? ' card-grid--ranked' : ''}">${books.map(book => cardHtml(book, base)).join('\n')}</div>`;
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
  const featured = books.find(book => book.featured) || books[0];
  const highlights = [...books]
    .sort((a, b) => (Number(b.featured) || 0) - (Number(a.featured) || 0))
    .slice(0, 6);
  const authors = new Set(books.map(book => book.author)).size;
  const chapters = books.reduce((total, book) => total + book.chapters.length, 0);
  const words = books.reduce((total, book) => total + book.words, 0);

  const featuredCover = featured.cover
    ? `<img src="${base}${featured.cover}" alt="Capa de ${esc(featured.title)}" width="285" height="392">`
    : `<span class="cover-fallback cover-fallback--lg">${esc(initialsForBook(featured))}</span>`;

  const body = `<section class="hero">
  <div class="container hero-grid">
    <div class="hero-copy">
      <span class="eyebrow"><span class="live-dot"></span> Acervo de domínio público no GitHub Pages</span>
      <h1>Histórias <em>reais.</em><br>Leitura do seu jeito.</h1>
      <p class="hero-lead">Descubra clássicos com texto integral, autoria e origem verificáveis. Salve favoritos, ajuste a leitura e continue de onde parou — tudo direto no navegador, sem cadastro.</p>
      <form class="hero-search" action="${base}search/" role="search">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
        <input type="search" name="q" placeholder="Título ou autor — ex.: Jane Austen" aria-label="Buscar título ou autor" required minlength="2">
        <button class="btn btn-primary" type="submit">Explorar acervo</button>
      </form>
      <div class="hero-proof">
        <span>✓ Textos do Project Gutenberg</span><span>✓ Sem cadastro ou chave de API</span><span>✓ Leitura personalizável</span>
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
    <div><strong>${fmt(books.length)}</strong><span>obras para ler</span></div>
    <div><strong>${fmt(authors)}</strong><span>autores no acervo</span></div>
    <div><strong>${fmt(chapters)}</strong><span>capítulos disponíveis</span></div>
    <div class="source-stat"><span>FONTE DOS TEXTOS</span><strong>Project Gutenberg <small>+ Gutendex</small></strong></div>
  </div>
</section>

<section class="container home-section" data-home-shelf hidden>
  <div class="section-head">
    <div><span class="section-kicker">NESTE NAVEGADOR</span><h2>Continue lendo</h2></div>
    <a class="see-all" href="${base}library/">Ver minha estante →</a>
  </div>
  <div class="continue-strip" data-home-continue></div>
</section>

<section class="container home-section" id="destaques">
  <div class="section-head">
    <div><span class="section-kicker">ESCOLHAS PARA COMEÇAR</span><h2><a href="${base}catalog/">Destaques do acervo</a></h2></div>
    <a class="see-all" href="${base}catalog/">Ver todo o acervo →</a>
  </div>
  ${gridHtml(highlights, base)}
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
    <h2>Seu próximo clássico começa com uma busca.</h2>
    <p>Os textos, capas e metadados vêm do <a href="https://www.gutenberg.org/" target="_blank" rel="noopener noreferrer">Project Gutenberg</a>, com catálogo público do <a href="https://gutendex.com/" target="_blank" rel="noopener noreferrer">Gutendex</a>. Nenhum título ou trecho é gerado por IA. Seus favoritos e o progresso de leitura ficam salvos apenas neste navegador.</p>
    <div class="cta-actions">
      <a class="btn btn-primary" href="${base}catalog/">Explorar o acervo</a>
      <a class="btn btn-outline" href="${base}library/">Abrir minha estante</a>
    </div>
    <small class="provider-credit">${fmt(words)} palavras em ${fmt(books.length)} obras de domínio público · site estático publicado pelo GitHub Pages</small>
  </div>
</section>`;

  return layout({
    title: 'Evil Novel — Clássicos reais para ler online',
    description: 'Leia clássicos em domínio público do Project Gutenberg com texto integral, favoritos locais e leitura personalizável. Sem cadastro.',
    base,
    body,
    fullTitle: true,
  });
}

function buildCatalog(books) {
  const base = '../';
  const options = ALL_GENRES.map(genre =>
    `<option value="${genre.slug}">${esc(genre.name)} (${genre.count})</option>`
  ).join('');
  const body = `<div class="container page" data-catalog-page>
  <nav class="breadcrumb" aria-label="Trilha"><a href="${base}">Início</a><span>/</span><span class="current">Acervo</span></nav>
  <div class="browse-head">
    <span class="section-kicker">ACERVO COMPLETO</span>
    <h1>Todo o acervo</h1>
    <p class="browse-lead">${fmt(books.length)} obras em domínio público com texto integral. Filtre por título, autor ou gênero.</p>
  </div>
  <div class="catalog-toolbar">
    <label class="catalog-field">
      <span class="sr-only">Filtrar por título ou autor</span>
      <input type="search" placeholder="Filtrar por título ou autor" data-catalog-search autocomplete="off">
    </label>
    <label class="catalog-field">
      <span class="sr-only">Gênero</span>
      <select data-catalog-genre><option value="">Todos os gêneros</option>${options}</select>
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
    description: 'Explore todos os clássicos em domínio público disponíveis para leitura no Evil Novel.',
    base,
    body,
  });
}

function buildBook(book, books) {
  const base = '../../';
  const related = books
    .filter(other => other.slug !== book.slug)
    .map(other => {
      let score = 0;
      if (other.author === book.author) score += 2;
      for (const genre of other.genreSlugs) if (book.genreSlugs.includes(genre)) score += 1;
      return { other, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(item => item.other);

  const chaptersHtml = book.chapters.map(chapter =>
    `<li><a href="${base}book/${book.slug}/chapter-${chapter.number}/"><span class="archive-bullet" aria-hidden="true"></span><span class="archive-text">${esc(chapterLabel(chapter))}</span></a></li>`
  ).join('');

  const body = `<div class="container page">
  <nav class="breadcrumb" aria-label="Trilha">
    <a href="${base}">Início</a><span>/</span>
    <a href="${base}catalog/?genre=${book.genreSlugs[0]}">${esc(book.genres[0])}</a><span>/</span>
    <span class="current">${esc(book.title)}</span>
  </nav>
  <div class="book-layout">
    <div class="book-main">
      <div class="book-header">
        <div class="book-cover">${coverHtml(book, base, { large: true, eager: true })}</div>
        <div class="book-intro">
          <span class="section-kicker">OBRA EM DOMÍNIO PÚBLICO</span>
          <h1>${esc(book.title)}</h1>
          <p class="alt-title"><em>${esc(book.author)}</em></p>
          <div class="rate-info">
            <span>${book.year}</span><span class="meta-sep">•</span>
            <span>${fmt(book.chapters.length)} capítulos</span><span class="meta-sep">•</span>
            <span>${fmt(book.words)} palavras</span>
          </div>
          <ul class="book-meta">
            <li><span class="meta-label">Autor:</span><span>${esc(book.author)}</span></li>
            <li class="genre-row"><span class="meta-label">Gêneros:</span>${genreLinks(book, base)}</li>
            <li><span class="meta-label">Publicação:</span><span>${book.year}</span></li>
            <li><span class="meta-label">Idioma:</span><span>Inglês (texto original)</span></li>
            <li><span class="meta-label">Capítulos:</span><span>${fmt(book.chapters.length)}</span></li>
            <li><span class="meta-label">Fonte:</span><a href="${book.sourceUrl}" target="_blank" rel="noopener noreferrer">Project Gutenberg ↗</a></li>
          </ul>
          <div class="book-actions">
            <a class="btn btn-primary btn-read" href="${base}book/${book.slug}/chapter-1/">Ler agora <span>→</span></a>
            <button class="btn btn-outline" type="button" data-bookmark="${book.slug}" aria-pressed="false"><span data-bookmark-label>+ Minha estante</span></button>
            <a class="btn btn-outline" href="${book.sourceUrl}" target="_blank" rel="noopener noreferrer">Baixar no Gutenberg ↗</a>
          </div>
          <div class="hosting-panel">
            <p class="hosting-note">Este é um site estático: favoritos e progresso ficam salvos somente neste navegador. <a href="${base}library/">Abrir minha estante</a>.</p>
          </div>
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
      <section class="book-chapters">
        <div class="section-head">
          <div><span class="section-kicker">LEIA ONLINE</span><h2>Capítulos <small>(${fmt(book.chapters.length)})</small></h2></div>
        </div>
        <ul class="archive-list">${chaptersHtml}</ul>
      </section>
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

  const body = `<div class="reader-page" data-reader-page data-book-slug="${book.slug}" data-book-title="${esc(book.title)}" data-book-author="${esc(book.author)}" data-chapter-number="${chapter.number}" data-chapter-title="${esc(chapter.title || '')}" data-total-chapters="${book.chapters.length}">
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
  const body = `<div class="container page" data-search-page>
  <nav class="breadcrumb" aria-label="Trilha"><a href="${base}">Início</a><span>/</span><span class="current">Buscar</span></nav>
  <div class="browse-head">
    <span class="section-kicker">BUSCA NO ACERVO</span>
    <h1>Encontrar uma obra</h1>
    <p class="browse-lead">Busque por título, autor ou gênero. A procura é feita no seu navegador, sem enviar dados para servidores.</p>
  </div>
  <form class="search-page-form" action="${base}search/" method="get" role="search" data-search-form>
    <label class="sr-only" for="search-page-input">Buscar título ou autor</label>
    <input id="search-page-input" type="search" name="q" placeholder="Ex.: Sherlock Holmes, terror, Jane Austen" autocomplete="off" data-search-input>
    <button class="btn btn-primary" type="submit">Buscar</button>
  </form>
  <div class="search-page-meta">
    <p class="result-count" data-search-count>${fmt(books.length)} obras no acervo</p>
    <a class="btn btn-xs btn-outline" data-gutenberg-search href="https://www.gutenberg.org/ebooks/search/?query=" target="_blank" rel="noopener noreferrer">Buscar também no Project Gutenberg ↗</a>
  </div>
  <p class="catalog-filter-empty" data-search-empty hidden>Nenhuma obra do acervo corresponde à busca. Tente outro termo ou procure diretamente no <a data-gutenberg-search-link href="https://www.gutenberg.org/ebooks/search/?query=" target="_blank" rel="noopener noreferrer">Project Gutenberg</a>.</p>
  <div data-search-grid>
    ${gridHtml(books, base)}
  </div>
  <noscript><p class="catalog-filter-empty">A busca usa JavaScript; todas as obras estão listadas acima.</p></noscript>
</div>`;
  return layout({
    title: 'Buscar no acervo',
    description: 'Busque por título, autor ou gênero no catálogo de clássicos em domínio público do Evil Novel.',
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
    <p class="browse-lead">Seus favoritos e o ponto de leitura ficam guardados apenas neste navegador. Nada é enviado para servidores e ninguém mais tem acesso.</p>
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
    <div><strong>Sua estante está vazia.</strong><p>As obras que você salvar e o progresso de leitura aparecerão aqui.</p></div>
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
  const chapters = books.reduce((total, book) => total + book.chapters.length, 0);
  const body = `<div class="container page prose-page">
  <nav class="breadcrumb" aria-label="Trilha"><a href="${base}">Início</a><span>/</span><span class="current">Sobre</span></nav>
  <div class="browse-head">
    <span class="section-kicker">TRANSPARÊNCIA</span>
    <h1>Sobre o Evil Novel</h1>
    <p class="browse-lead">Um catálogo e leitor de clássicos em domínio público, publicado de graça como site estático no GitHub Pages.</p>
  </div>
  <div class="prose">
    <section>
      <h2>O que você encontra aqui</h2>
      <p>O acervo reúne ${fmt(books.length)} obras em domínio público, com ${fmt(chapters)} capítulos e texto integral para leitura online. Os títulos e autores são reais e vieram de fontes bibliográficas públicas; nenhum título, autor ou trecho foi inventado por IA.</p>
    </section>
    <section>
      <h2>De onde vêm os textos e as capas</h2>
      <p>Os textos, capas e metadados vêm do <a href="https://www.gutenberg.org/" target="_blank" rel="noopener noreferrer">Project Gutenberg</a>, a mais antiga biblioteca digital de livros de domínio público. O catálogo público é consultado pelo <a href="https://gutendex.com/" target="_blank" rel="noopener noreferrer">Gutendex</a>, uma API aberta sobre o acervo do Gutenberg. As obras estão disponíveis em inglês, no idioma original em que foram catalogadas.</p>
    </section>
    <section>
      <h2>Por que este site é estático</h2>
      <p>O GitHub Pages hospeda apenas arquivos estáticos (HTML, CSS e JavaScript), sem servidor Node, banco de dados ou login. Para caber nesse formato, esta versão não tem contas, comentários nem downloads controlados pelo servidor. Em troca, é gratuita, rápida e não precisa de nenhuma chave de API.</p>
      <p>Seus favoritos e o ponto de leitura ficam salvos no <strong>localStorage</strong> do próprio navegador. Se você trocar de navegador ou apagar os dados do site, essa estante local é perdida. A versão completa do projeto, com cadastro, comentários, biblioteca e sincronização, continua no repositório e pode ser executada por conta própria.</p>
    </section>
    <section>
      <h2>Código e licença</h2>
      <p>O código está disponível em <a href="https://github.com/evilcorpoficial-hue/evil-novel" target="_blank" rel="noopener noreferrer">github.com/evilcorpoficial-hue/evil-novel</a>. A cada atualização na branch principal, uma automação do GitHub Actions baixa os textos do Gutenberg, gera as páginas estáticas e publica no GitHub Pages.</p>
      <p>Os textos e capas são de domínio público ou pertencem aos seus acervos de origem. O código do projeto é aberto para fins educacionais.</p>
    </section>
    <section>
      <h2>O que significa “domínio público”?</h2>
      <p>Obras em domínio público podem ser lidas, copiadas e compartilhadas livremente porque seus direitos autorais expiraram ou nunca existiram. As regras variam por país; este site reúne obras disponibilizadas pelo Project Gutenberg.</p>
    </section>
  </div>
  <div class="cta-actions about-actions">
    <a class="btn btn-primary" href="${base}catalog/">Explorar o acervo</a>
    <a class="btn btn-outline" href="https://github.com/evilcorpoficial-hue/evil-novel" target="_blank" rel="noopener noreferrer">Ver código no GitHub ↗</a>
  </div>
</div>`;
  return layout({
    title: 'Sobre o projeto',
    description: 'Como funciona o Evil Novel: clássicos em domínio público do Project Gutenberg em um site estático no GitHub Pages.',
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
  console.log('\nBaixando e dividindo os textos do Project Gutenberg...');
  const books = await loadCatalog();
  ALL_GENRES = buildGenres(books);

  console.log('\nBaixando capas...');
  for (const book of books) {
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

  // dados para a estante local
  const catalog = books.map(book => ({
    slug: book.slug,
    title: book.title,
    author: book.author,
    year: book.year,
    genres: book.genres,
    genreSlugs: book.genreSlugs,
    description: book.description,
    cover: book.cover,
    chapters: book.chapters.map(chapter => ({ number: chapter.number, title: chapter.title })),
    words: book.words,
    gutenbergId: book.gutenbergId,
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
