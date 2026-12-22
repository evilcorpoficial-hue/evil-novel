/* Evil Novel — versão estática (GitHub Pages)
   Catálogo, busca, estante local, priorização por acessos recorrentes e leitor
   rodam inteiramente no navegador. Nada é enviado para servidores. */
(function () {
  'use strict';

  const BASE = typeof window.LAYISTA_BASE === 'string' ? window.LAYISTA_BASE : '';
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const STORAGE = {
    bookmarks: 'evilnovel_bookmarks_v1',
    progress: 'evilnovel_progress_v1',
    reader: 'evilnovel_reader_v1',
    access: 'evilnovel_access_v1',
  };

  const readJson = (key, fallback) => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  };
  const writeJson = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch { return false; }
  };

  const showToast = (message) => {
    const toast = $('[data-toast]');
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => { toast.hidden = true; }, 3500);
  };

  const escapeHtml = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const normalize = (value) => String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  const fmt = (number) => new Intl.NumberFormat('pt-BR').format(Number(number) || 0);

  const initials = (title) => {
    const words = String(title || '')
      .replace(/^(the|a|an)\s+/i, '')
      .replace(/[^\p{L}\p{N} ]/gu, ' ')
      .split(/\s+/)
      .filter(Boolean);
    if (!words.length) return 'EN';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  };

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
  const typeLabel = (type) => TYPE_LABELS[type] || type || 'Obra';
  const typeSlug = (type) => normalize(type || 'Novel').replace(/\s+/g, '-') || 'novel';

  /* ---------------- acessos recorrentes (locais e anônimos) ---------------- */
  const ACCESS_WEIGHTS = { open: 1, view: 2, read: 3, outbound: 4, bookmark: 5 };
  const emptyAccess = () => ({ works: {}, types: {}, genres: {}, queries: {}, audiences: {}, updatedAt: 0 });

  const sanitizeBucket = (raw) => {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [key, value] of Object.entries(raw)) {
      if (!key || typeof key !== 'string' || key.length > 120 || !value || typeof value !== 'object') continue;
      const hits = Math.max(0, Math.min(99999, Math.floor(Number(value.hits) || 0)));
      const score = Math.max(0, Math.min(99999, Number(value.score) || 0));
      if (!hits && !score) continue;
      out[key] = { hits, score, lastAt: Number(value.lastAt) || 0 };
    }
    return out;
  };

  const sanitizeAccess = (raw) => {
    const source = raw && typeof raw === 'object' ? raw : {};
    return {
      works: sanitizeBucket(source.works),
      types: sanitizeBucket(source.types),
      genres: sanitizeBucket(source.genres),
      queries: sanitizeBucket(source.queries),
      audiences: sanitizeBucket(source.audiences),
      updatedAt: Number(source.updatedAt) || 0,
    };
  };

  let accessCache = null;
  const getAccessState = () => {
    if (!accessCache) accessCache = sanitizeAccess(readJson(STORAGE.access, null));
    return accessCache;
  };
  const saveAccessState = (state) => {
    state.updatedAt = Date.now();
    accessCache = state;
    writeJson(STORAGE.access, state);
  };

  const bumpBucket = (bucket, key, weight, options = {}) => {
    const cleanKey = String(key || '').trim();
    if (!cleanKey) return false;
    const now = Date.now();
    const previous = bucket[cleanKey];
    if (previous && options.dedupeMs && now - (previous.lastAt || 0) < options.dedupeMs) return false;
    const hits = (previous?.hits || 0) + 1;
    const score = Math.min(99999, (previous?.score || 0) + (Number(weight) || 1));
    bucket[cleanKey] = { hits, score, lastAt: now };
    return true;
  };

  const recordWorkAccess = (slug, kind = 'view', meta = {}) => {
    if (!slug) return;
    const state = getAccessState();
    const weight = ACCESS_WEIGHTS[kind] || 1;
    const changed = bumpBucket(state.works, slug, weight);
    if (meta && meta.type) bumpBucket(state.types, normalize(meta.type), 1);
    if (meta && meta.genres) {
      const genres = Array.isArray(meta.genres) ? meta.genres : String(meta.genres).split(/\s+/);
      for (const genre of genres) {
        if (genre) bumpBucket(state.genres, normalize(genre), 1);
      }
    }
    if (changed) saveAccessState(state);
  };

  const recordFilterSignal = (bucketName, value) => {
    if (!['types', 'genres', 'audiences'].includes(bucketName)) return false;
    const key = normalize(value);
    if (!key) return false;
    const state = getAccessState();
    const changed = bumpBucket(state[bucketName], key, 1, { dedupeMs: 60000 });
    if (changed) saveAccessState(state);
    return changed;
  };

  const recordSearchSignal = (rawQuery) => {
    const query = normalize(rawQuery).slice(0, 120);
    if (query.length < 2) return false;
    const state = getAccessState();
    const changed = bumpBucket(state.queries, query, 1, { dedupeMs: 60000 });
    if (changed) saveAccessState(state);
    return changed;
  };

  const recordAudienceSignal = (value) => {
    if (value === '1') recordFilterSignal('audiences', 'adulto');
    else if (value === '0') recordFilterSignal('audiences', 'livre');
  };

  const haystackForBook = (book) => normalize([
    book.title, book.author, (book.genres || []).join(' '), book.year || '',
    book.type || '', typeLabel(book.type), book.provider || '',
  ].join(' '));

  const accessScore = (data, state) => {
    const slug = data.slug || '';
    const typeKey = normalize(data.type || 'Novel');
    const genres = Array.isArray(data.genres)
      ? data.genres
      : String(data.genres || '').split(/\s+/).filter(Boolean);
    const haystack = data.haystack || '';
    let score = 0;

    const work = state.works[slug];
    if (work) score += (work.score || 0) * 8 + (work.hits || 0) * 2;

    const typeStats = state.types[typeKey];
    if (typeStats) score += (typeStats.score || 0) * 4 + (typeStats.hits || 0) * 2;

    if (state.audiences) {
      const audienceStats = data.isAdult ? state.audiences.adulto : state.audiences.livre;
      if (audienceStats) score += (audienceStats.score || 0) * 2 + (audienceStats.hits || 0);
    }

    for (const genre of genres) {
      const genreStats = state.genres[normalize(genre)];
      if (genreStats) score += (genreStats.score || 0) * 1.5 + (genreStats.hits || 0);
    }

    if (haystack) {
      for (const [query, stats] of Object.entries(state.queries)) {
        const tokens = query.split(/\s+/).filter(Boolean);
        if (!tokens.length) continue;
        let matched = 0;
        for (const token of tokens) if (haystack.includes(token)) matched += 1;
        if (matched === tokens.length) score += (stats.score || 1) * 3 + (stats.hits || 1) * 2;
        else if (matched > 0) score += (stats.score || 1) * (matched / tokens.length) * 1.5;
      }
    }
    return score;
  };

  const scoreCardElement = (card, state) => accessScore({
    slug: card.dataset.book || '',
    type: card.dataset.type || '',
    genres: (card.dataset.genres || '').split(/\s+/).filter(Boolean),
    haystack: card.dataset.search || '',
    isAdult: card.dataset.adult === '1',
  }, state);

  /* ---------------- estante local ---------------- */
  const getBookmarks = () => {
    const list = readJson(STORAGE.bookmarks, []);
    return Array.isArray(list) ? list.filter(item => typeof item === 'string') : [];
  };
  const saveBookmarks = (list) => writeJson(STORAGE.bookmarks, Array.from(new Set(list)));
  const isBookmarked = (slug) => getBookmarks().includes(slug);

  const getProgress = () => {
    const data = readJson(STORAGE.progress, {});
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  };
  const saveProgressEntry = (entry) => {
    const all = getProgress();
    all[entry.slug] = entry;
    writeJson(STORAGE.progress, all);
  };

  const updateHeaderCount = () => {
    const count = getBookmarks().length;
    $$('[data-library-count]').forEach(el => {
      el.textContent = String(count);
      el.hidden = count === 0;
    });
  };

  /* ---------------- catálogo local (catalog.json) ---------------- */
  let catalogPromise = null;
  let catalogCache = [];
  let catalogBySlug = new Map();
  const loadCatalog = () => {
    if (!catalogPromise) {
      catalogPromise = fetch(BASE + 'catalog.json', { cache: 'no-cache' })
        .then((res) => {
          if (!res.ok) throw new Error('Catálogo indisponível');
          return res.json();
        })
        .then((list) => (Array.isArray(list) ? list : []))
        .then((list) => {
          catalogCache = list;
          catalogBySlug = new Map(list.map(book => [book.slug, book]));
          return list;
        })
        .catch(() => []);
    }
    return catalogPromise;
  };

  const externalFallbackHtml = (book, { hidden = false } = {}) => {
    const type = book.type || 'Novel';
    return `<span class="cover-fallback cover-fallback--external cover-fallback--${escapeHtml(typeSlug(type))}" role="img" aria-label="Ficha de ${escapeHtml(book.title)} (${escapeHtml(typeLabel(type))})" data-cover-fallback${hidden ? ' hidden' : ''}>
        <span class="cover-type">${escapeHtml(typeLabel(type))}</span>
        <span class="cover-initials">${escapeHtml(initials(book.title))}</span>
        ${book.isAdult ? '<span class="cover-adult">18+</span>' : ''}
        <span class="cover-note">metadados · link oficial</span>
      </span>`;
  };

  const coverHtml = (book) => {
    if (book.cover) {
      return `<img src="${escapeHtml(BASE + book.cover)}" alt="Capa de ${escapeHtml(book.title)}" width="240" height="360" loading="lazy">`;
    }
    if (book.externalOnly && typeof book.coverUrl === 'string' && /^https:\/\//.test(book.coverUrl)) {
      return `<img class="cover-external" src="${escapeHtml(book.coverUrl)}" alt="Capa de ${escapeHtml(book.title)}" width="240" height="360" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-cover-external>
    ${externalFallbackHtml(book, { hidden: true })}`;
    }
    if (book.externalOnly) return externalFallbackHtml(book);
    return `<span class="cover-fallback">${escapeHtml(initials(book.title))}</span>`;
  };

  /* Se a CDN oficial recusar a imagem, troca pelo fallback tipográfico. */
  const showCoverFallback = (img) => {
    if (!(img instanceof HTMLImageElement) || !img.matches('img[data-cover-external]')) return;
    const fallback = img.nextElementSibling;
    if (!fallback || !fallback.matches('[data-cover-fallback]')) return;
    img.hidden = true;
    fallback.hidden = false;
  };
  document.addEventListener('error', (event) => showCoverFallback(event.target), true);
  $$('img[data-cover-external]').forEach((img) => {
    if (img.complete && img.naturalWidth === 0) showCoverFallback(img);
  });

  const cardHtml = (book) => {
    const external = Boolean(book.externalOnly);
    const chapters = Array.isArray(book.chapters) ? book.chapters.length : 0;
    const type = book.type || 'Novel';
    const search = haystackForBook(book);
    const metaLeft = external ? 'Link oficial' : `${chapters} cap.`;
    const verified = external ? `✓ ${escapeHtml(book.provider || 'Fonte oficial')}` : '✓ Domínio público';
    const verifiedTitle = external
      ? `Metadados públicos e link oficial em ${escapeHtml(book.provider || 'fonte oficial')}`
      : 'Texto público no Project Gutenberg';
    return `<article class="novel-card${book.isAdult ? ' is-adult' : ''}" data-book="${escapeHtml(book.slug)}" data-type="${escapeHtml(type)}" data-adult="${book.isAdult ? '1' : '0'}" data-genres="${escapeHtml((book.genreSlugs || []).join(' '))}" data-search="${escapeHtml(search)}">
  <a class="novel-card-link" href="${escapeHtml(BASE)}book/${escapeHtml(book.slug)}/" title="${escapeHtml(book.title)}">
    <div class="novel-cover">
      ${coverHtml(book)}
      <span class="cover-action" aria-hidden="true">${external ? 'Ver ficha →' : 'Ver obra →'}</span>
    </div>
    <div class="novel-card-body">
      <h2 class="novel-title">${escapeHtml(book.title)}</h2>
      <p class="novel-author">${escapeHtml(book.author)}</p>
      <div class="novel-meta">
        <span class="type-chip">${escapeHtml(typeLabel(type))}</span>
        ${book.isAdult ? '<span class="adult-chip">18+</span>' : ''}
      </div>
      <div class="novel-meta novel-meta--sub">
        <span class="chapter-count">${escapeHtml(metaLeft)}</span>
        <span class="verified-label" title="${verifiedTitle}">${verified}</span>
      </div>
    </div>
  </a>
</article>`;
  };

  const continueCard = (book, entry) => {
    const chapters = Array.isArray(book.chapters) ? book.chapters : [];
    const total = chapters.length || Number(entry.totalChapters) || 0;
    const chapterNumber = Number(entry.chapter) || 1;
    const chapterInfo = chapters.find(item => Number(item.number) === chapterNumber);
    const chapterTitle = String(entry.chapterTitle || chapterInfo?.title || '').trim();
    const percent = total > 0 ? Math.min(100, Math.round((chapterNumber / total) * 100)) : 0;
    const chapterLabel = `Capítulo ${chapterNumber}${chapterTitle ? `: ${chapterTitle}` : ''}`;
    return `<a class="continue-card" href="${escapeHtml(BASE)}book/${escapeHtml(book.slug)}/chapter-${chapterNumber}/">
  <span class="continue-cover">${coverHtml(book)}</span>
  <span class="continue-card-body">
    <strong>${escapeHtml(book.title)}</strong>
    <small>${escapeHtml(book.author)}</small>
    <small class="continue-meta">${escapeHtml(chapterLabel)} · ${percent}%</small>
    <span class="continue-bar" aria-hidden="true"><span style="width:${percent}%"></span></span>
  </span>
  <span class="continue-arrow" aria-hidden="true">→</span>
</a>`;
  };

  const bookmarkCard = (book) => {
    const external = Boolean(book.externalOnly);
    const type = book.type || 'Novel';
    const search = haystackForBook(book);
    const genres = (book.genreSlugs || []).join(' ');
    const metaLeft = external ? 'Link oficial' : `${(book.chapters || []).length} cap.`;
    const verified = external
      ? `✓ ${escapeHtml(book.provider || 'Fonte oficial')}`
      : '✓ Domínio público';
    return `<article class="novel-card${book.isAdult ? ' is-adult' : ''}" data-book="${escapeHtml(book.slug)}" data-type="${escapeHtml(type)}" data-adult="${book.isAdult ? '1' : '0'}" data-genres="${escapeHtml(genres)}" data-search="${escapeHtml(search)}">
  <a class="novel-card-link" href="${escapeHtml(BASE)}book/${escapeHtml(book.slug)}/" title="${escapeHtml(book.title)}">
    <div class="novel-cover">
      ${coverHtml(book)}
      <span class="cover-action" aria-hidden="true">${external ? 'Ver ficha →' : 'Ver obra →'}</span>
    </div>
    <div class="novel-card-body">
      <h2 class="novel-title">${escapeHtml(book.title)}</h2>
      <p class="novel-author">${escapeHtml(book.author)}</p>
      <div class="novel-meta">
        <span class="type-chip">${escapeHtml(typeLabel(type))}</span>
        ${book.isAdult ? '<span class="adult-chip">18+</span>' : ''}
      </div>
      <div class="novel-meta novel-meta--sub">
        <span class="chapter-count">${metaLeft}</span>
        <span class="verified-label">${verified}</span>
      </div>
    </div>
  </a>
  <button type="button" class="btn btn-xs btn-outline bookmark-remove" data-bookmark-remove="${escapeHtml(book.slug)}">Remover da estante</button>
</article>`;
  };

  /* ---------------- página da obra / leitor: metadados da página ---------------- */
  const bookPage = $('[data-book-page]');
  const pageBookMeta = bookPage ? () => ({
    type: bookPage.dataset.bookType || '',
    genres: bookPage.dataset.bookGenres || '',
  }) : () => ({});

  if (bookPage?.dataset.bookSlug) {
    recordWorkAccess(bookPage.dataset.bookSlug, 'view', pageBookMeta());
  }

  /* ---------------- navegação (dropdown e menu mobile) ---------------- */
  document.addEventListener('click', (e) => {
    const toggle = e.target.closest('[data-dropdown-toggle]');
    if (toggle) {
      e.preventDefault();
      const dd = toggle.closest('.dropdown');
      if (!dd) return;
      const wasOpen = dd.classList.contains('open');
      $$('.dropdown.open').forEach(other => {
        other.classList.remove('open');
        $('[data-dropdown-toggle]', other)?.setAttribute('aria-expanded', 'false');
      });
      if (!wasOpen) {
        dd.classList.add('open');
        toggle.setAttribute('aria-expanded', 'true');
      }
      return;
    }
    if (!e.target.closest('.dropdown')) {
      $$('.dropdown.open').forEach(dd => {
        dd.classList.remove('open');
        $('[data-dropdown-toggle]', dd)?.setAttribute('aria-expanded', 'false');
      });
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    $$('.dropdown.open').forEach(dd => {
      dd.classList.remove('open');
      $('[data-dropdown-toggle]', dd)?.setAttribute('aria-expanded', 'false');
    });
  });

  const navToggle = $('[data-nav-toggle]');
  if (navToggle) {
    navToggle.addEventListener('click', () => {
      const nav = $('#main-nav');
      if (!nav) return;
      const open = nav.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', String(open));
    });
    $$('#main-nav a').forEach(link => link.addEventListener('click', () => {
      if (link.matches('[data-dropdown-toggle]')) return;
      $('#main-nav')?.classList.remove('open');
      navToggle.setAttribute('aria-expanded', 'false');
    }));
  }

  /* ---------------- cliques em cards e links oficiais (sinais locais) ---------------- */
  document.addEventListener('click', (e) => {
    const official = e.target.closest('[data-official-link]');
    if (official) {
      const slug = official.dataset.bookSlug || bookPage?.dataset.bookSlug || '';
      if (slug) {
        const meta = bookPage && bookPage.dataset.bookSlug === slug ? pageBookMeta() : {};
        recordWorkAccess(slug, 'outbound', meta);
      }
    }
    const cardLink = e.target.closest('.novel-card-link');
    if (cardLink) {
      const card = cardLink.closest('.novel-card');
      if (card?.dataset.book) {
        recordWorkAccess(card.dataset.book, 'open', {
          type: card.dataset.type || '',
          genres: card.dataset.genres || '',
        });
      }
    }
  });

  /* ---------------- favoritos (botões da página da obra) ---------------- */
  const bookmarkButtons = $$('[data-bookmark]');
  const syncBookmarkButtons = () => {
    bookmarkButtons.forEach((btn) => {
      const on = isBookmarked(btn.dataset.bookmark);
      btn.setAttribute('aria-pressed', String(on));
      btn.classList.toggle('btn-success', on);
      btn.classList.toggle('btn-outline', !on);
      const label = $('[data-bookmark-label]', btn);
      if (label) label.textContent = on ? '✓ Na estante' : '+ Minha estante';
    });
  };
  if (bookmarkButtons.length) {
    bookmarkButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const slug = btn.dataset.bookmark;
        const list = getBookmarks();
        const on = !list.includes(slug);
        saveBookmarks(on ? [...list, slug] : list.filter(item => item !== slug));
        if (on) {
          const meta = bookPage && bookPage.dataset.bookSlug === slug ? pageBookMeta() : (catalogBySlug.get(slug) || {});
          recordWorkAccess(slug, 'bookmark', {
            type: meta.type || '',
            genres: meta.genreSlugs || meta.genres || '',
          });
        }
        updateHeaderCount();
        syncBookmarkButtons();
        showToast(on ? 'Obra salva na sua estante.' : 'Obra removida da estante.');
      });
    });
    syncBookmarkButtons();
  }
  updateHeaderCount();

  /* ---------------- compartilhar ---------------- */
  const copyText = async (text) => {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
    const field = document.createElement('textarea');
    field.value = text;
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    const ok = document.execCommand('copy');
    field.remove();
    if (!ok) throw new Error('copy failed');
  };
  $$('[data-share-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await copyText(location.href);
        const old = btn.textContent;
        btn.textContent = 'Link copiado!';
        setTimeout(() => { btn.textContent = old; }, 1600);
      } catch {
        showToast('Não foi possível copiar. Copie o endereço pela barra do navegador.');
      }
    });
  });

  /* ---------------- home: continuar lendo + acessos recorrentes ---------------- */
  const homeShelf = $('[data-home-shelf]');
  const homeSignals = $('[data-home-signals]');
  if (homeShelf || homeSignals) {
    loadCatalog().then((catalog) => {
      const bySlug = new Map(catalog.map(book => [book.slug, book]));
      if (homeShelf) {
        const entries = Object.values(getProgress())
          .filter(entry => {
            if (!entry || !bySlug.has(entry.slug)) return false;
            const book = bySlug.get(entry.slug);
            return !book.externalOnly && Array.isArray(book.chapters) && book.chapters.length > 0;
          })
          .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
          .slice(0, 3);
        const holder = $('[data-home-continue]', homeShelf);
        if (entries.length && holder) {
          holder.innerHTML = entries.map(entry => continueCard(bySlug.get(entry.slug), entry)).join('');
          homeShelf.hidden = false;
        }
      }
      if (homeSignals) {
        const state = getAccessState();
        const scored = catalog
          .map((book, index) => ({
            book,
            index,
            score: accessScore({
              slug: book.slug,
              type: book.type,
              genres: book.genreSlugs || [],
              haystack: haystackForBook(book),
              isAdult: Boolean(book.isAdult),
            }, state),
          }))
          .filter(item => item.score > 0)
          .sort((a, b) => b.score - a.score || a.index - b.index)
          .slice(0, 6);
        const holder = $('[data-home-signals-grid]', homeSignals);
        if (scored.length && holder) {
          holder.innerHTML = scored.map(item => cardHtml(item.book)).join('');
          homeSignals.hidden = false;
        }
      }
    });
  }

  /* ---------------- catálogo com filtros e ordenação local ---------------- */
  const catalogPage = $('[data-catalog-page]');
  if (catalogPage) {
    const grid = $('[data-catalog-grid] .card-grid', catalogPage);
    const cards = grid ? $$('.novel-card', grid) : [];
    const searchInput = $('[data-catalog-search]', catalogPage);
    const typeSelect = $('[data-catalog-type]', catalogPage);
    const genreSelect = $('[data-catalog-genre]', catalogPage);
    const audienceSelect = $('[data-catalog-audience]', catalogPage);
    const sortSelect = $('[data-catalog-sort]', catalogPage);
    const countEl = $('[data-catalog-count]', catalogPage);
    const emptyEl = $('[data-catalog-empty]', catalogPage);
    const clearBtn = $('[data-catalog-clear]', catalogPage);

    const setSelectValue = (select, value) => {
      if (!select || value == null) return false;
      const valid = $$('option', select).some(option => option.value === value);
      if (valid) select.value = value;
      return valid;
    };

    let searchTimer = null;

    const applyFilters = ({ updateUrl = false } = {}) => {
      const raw = (searchInput?.value || '').trim();
      const tokens = normalize(raw).split(/\s+/).filter(Boolean);
      const type = typeSelect?.value || '';
      const genre = genreSelect?.value || '';
      const audience = audienceSelect?.value || '';
      const sort = sortSelect?.value || '';
      let visible = 0;

      cards.forEach((card) => {
        const haystack = card.dataset.search || '';
        const genres = (card.dataset.genres || '').split(/\s+/).filter(Boolean);
        const typeOk = !type || card.dataset.type === type;
        const adultOk = !audience || (audience === '1' ? card.dataset.adult === '1' : card.dataset.adult !== '1');
        const genreOk = !genre || genres.includes(genre);
        const match = typeOk && adultOk && genreOk && tokens.every(token => haystack.includes(token));
        card.hidden = !match;
        if (match) visible += 1;
      });

      if (grid) {
        const state = getAccessState();
        const originalIndex = new Map(cards.map((card, index) => [card, index]));
        const ordered = sort === 'access'
          ? [...cards].sort((a, b) =>
            scoreCardElement(b, state) - scoreCardElement(a, state) || originalIndex.get(a) - originalIndex.get(b))
          : cards;
        ordered.forEach(card => grid.appendChild(card));
      }

      if (countEl) countEl.textContent = `${fmt(visible)} ${visible === 1 ? 'obra' : 'obras'}`;
      if (emptyEl) emptyEl.hidden = visible !== 0;

      if (updateUrl) {
        const url = new URL(location.href);
        const params = url.searchParams;
        const setOrDelete = (key, value) => {
          if (value) params.set(key, value);
          else params.delete(key);
        };
        setOrDelete('q', raw);
        setOrDelete('type', type);
        setOrDelete('genre', genre);
        setOrDelete('adult', audience);
        setOrDelete('sort', sort);
        const qs = params.toString();
        history.replaceState(null, '', url.pathname + (qs ? `?${qs}` : '') + url.hash);
      }
    };

    const params = new URLSearchParams(location.search);
    if (searchInput && params.get('q')) searchInput.value = params.get('q');
    const initialType = setSelectValue(typeSelect, params.get('type'));
    const initialGenre = setSelectValue(genreSelect, params.get('genre'));
    const initialAudience = setSelectValue(audienceSelect, params.get('adult'));
    setSelectValue(sortSelect, params.get('sort'));
    // Links externos para filtros (ex.: ?type=Manhwa ou ?adult=1) também contam como interesse.
    if (initialType) recordFilterSignal('types', typeSelect.value);
    if (initialGenre) recordFilterSignal('genres', genreSelect.value);
    if (params.get('q') && String(params.get('q')).trim().length >= 2) recordSearchSignal(params.get('q'));
    if (initialAudience) recordAudienceSignal(audienceSelect.value);

    searchInput?.addEventListener('input', () => {
      applyFilters({ updateUrl: true });
      clearTimeout(searchTimer);
      const value = (searchInput.value || '').trim();
      if (value.length >= 2) {
        searchTimer = setTimeout(() => {
          recordSearchSignal(value);
          if (sortSelect?.value === 'access') applyFilters({ updateUrl: false });
        }, 650);
      }
    });
    typeSelect?.addEventListener('change', () => {
      if (typeSelect.value) recordFilterSignal('types', typeSelect.value);
      applyFilters({ updateUrl: true });
    });
    genreSelect?.addEventListener('change', () => {
      if (genreSelect.value) recordFilterSignal('genres', genreSelect.value);
      applyFilters({ updateUrl: true });
    });
    audienceSelect?.addEventListener('change', () => {
      recordAudienceSignal(audienceSelect.value);
      applyFilters({ updateUrl: true });
    });
    sortSelect?.addEventListener('change', () => applyFilters({ updateUrl: true }));
    clearBtn?.addEventListener('click', () => {
      if (searchInput) searchInput.value = '';
      if (typeSelect) typeSelect.value = '';
      if (genreSelect) genreSelect.value = '';
      if (audienceSelect) audienceSelect.value = '';
      if (sortSelect) sortSelect.value = '';
      applyFilters({ updateUrl: true });
    });
    applyFilters({ updateUrl: false });
  }

  /* ---------------- busca local ---------------- */
  const searchPage = $('[data-search-page]');
  if (searchPage) {
    const form = $('[data-search-form]', searchPage);
    const input = $('[data-search-input]', searchPage);
    const typeSelect = $('[data-search-type]', searchPage);
    const audienceSelect = $('[data-search-audience]', searchPage);
    const grid = $('[data-search-grid] .card-grid', searchPage);
    const cards = grid ? $$('.novel-card', grid) : [];
    const countEl = $('[data-search-count]', searchPage);
    const emptyEl = $('[data-search-empty]', searchPage);
    const clearBtn = $('[data-search-clear]', searchPage);
    const gutenbergBtn = $('[data-gutenberg-search]', searchPage);
    const gutenbergLink = $('[data-gutenberg-search-link]', searchPage);

    const setSelectValue = (select, value) => {
      if (!select || value == null) return false;
      const valid = $$('option', select).some(option => option.value === value);
      if (valid) select.value = value;
      return valid;
    };

    let searchTimer = null;

    const applySearch = ({ updateUrl = false } = {}) => {
      const raw = (input?.value || '').trim();
      const tokens = normalize(raw).split(/\s+/).filter(Boolean);
      const type = typeSelect?.value || '';
      const audience = audienceSelect?.value || '';
      const hasFilters = tokens.length > 0 || Boolean(type) || Boolean(audience);
      let visible = 0;

      cards.forEach((card) => {
        const haystack = card.dataset.search || '';
        const typeOk = !type || card.dataset.type === type;
        const adultOk = !audience || (audience === '1' ? card.dataset.adult === '1' : card.dataset.adult !== '1');
        const match = typeOk && adultOk && tokens.every(token => haystack.includes(token));
        card.hidden = !match;
        if (match) visible += 1;
      });

      if (grid) {
        const state = getAccessState();
        const originalIndex = new Map(cards.map((card, index) => [card, index]));
        const ordered = [...cards].sort((a, b) =>
          scoreCardElement(b, state) - scoreCardElement(a, state) || originalIndex.get(a) - originalIndex.get(b));
        ordered.forEach(card => grid.appendChild(card));
      }

      const gutenbergUrl = 'https://www.gutenberg.org/ebooks/search/?query=' + encodeURIComponent(raw);
      if (gutenbergBtn) gutenbergBtn.href = gutenbergUrl;
      if (gutenbergLink) gutenbergLink.href = gutenbergUrl;

      if (countEl) {
        if (!hasFilters) {
          countEl.textContent = `${fmt(visible)} obras no acervo`;
        } else {
          const parts = [`${fmt(visible)} ${visible === 1 ? 'obra encontrada' : 'obras encontradas'}`];
          if (tokens.length) parts.push(`para “${raw}”`);
          if (type) parts.push(`· ${typeLabel(type)}`);
          countEl.textContent = parts.join(' ');
        }
      }
      if (emptyEl) emptyEl.hidden = !(hasFilters && visible === 0);

      if (updateUrl) {
        const url = new URL(location.href);
        const params = url.searchParams;
        const setOrDelete = (key, value) => {
          if (value) params.set(key, value);
          else params.delete(key);
        };
        setOrDelete('q', raw);
        setOrDelete('type', type);
        setOrDelete('adult', audience);
        const qs = params.toString();
        history.replaceState(null, '', url.pathname + (qs ? `?${qs}` : '') + url.hash);
      }
    };

    const params = new URLSearchParams(location.search);
    if (input && params.get('q')) input.value = params.get('q');
    const initialType = setSelectValue(typeSelect, params.get('type'));
    const initialAudience = setSelectValue(audienceSelect, params.get('adult'));
    if (initialType) recordFilterSignal('types', typeSelect.value);
    if (params.get('q') && String(params.get('q')).trim().length >= 2) recordSearchSignal(params.get('q'));
    if (initialAudience) recordAudienceSignal(audienceSelect.value);
    applySearch({ updateUrl: false });

    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = (input?.value || '').trim();
      if (raw.length >= 2) recordSearchSignal(raw);
      if (typeSelect?.value) recordFilterSignal('types', typeSelect.value);
      if (audienceSelect?.value) recordAudienceSignal(audienceSelect.value);
      applySearch({ updateUrl: true });
      input?.blur();
    });

    input?.addEventListener('input', () => {
      applySearch({ updateUrl: true });
      clearTimeout(searchTimer);
      const raw = (input.value || '').trim();
      if (raw.length >= 2) {
        searchTimer = setTimeout(() => {
          recordSearchSignal(raw);
          applySearch({ updateUrl: false });
        }, 650);
      }
    });
    typeSelect?.addEventListener('change', () => {
      if (typeSelect.value) recordFilterSignal('types', typeSelect.value);
      applySearch({ updateUrl: true });
    });
    audienceSelect?.addEventListener('change', () => {
      recordAudienceSignal(audienceSelect.value);
      applySearch({ updateUrl: true });
    });
    clearBtn?.addEventListener('click', () => {
      if (input) input.value = '';
      if (typeSelect) typeSelect.value = '';
      if (audienceSelect) audienceSelect.value = '';
      applySearch({ updateUrl: true });
      input?.focus();
    });
  }

  /* ---------------- minha estante ---------------- */
  const libraryPage = $('[data-library-page]');
  if (libraryPage) {
    const continueHolder = $('[data-library-continue]', libraryPage);
    const continueEmpty = $('[data-library-empty-continue]', libraryPage);
    const bookmarksHolder = $('[data-library-bookmarks]', libraryPage);
    const bookmarksEmpty = $('[data-library-empty-bookmarks]', libraryPage);
    const emptyAll = $('[data-library-empty]', libraryPage);

    const renderLibrary = async () => {
      const savedSlugs = getBookmarks();
      const catalog = await loadCatalog();
      const bySlug = new Map(catalog.map(book => [book.slug, book]));
      const entries = Object.values(getProgress())
        .filter(entry => {
          if (!entry || !bySlug.has(entry.slug)) return false;
          const book = bySlug.get(entry.slug);
          return !book.externalOnly && Array.isArray(book.chapters) && book.chapters.length > 0;
        })
        .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));

      if (continueHolder) {
        if (entries.length) {
          continueHolder.innerHTML = entries.map(entry => continueCard(bySlug.get(entry.slug), entry)).join('');
        } else {
          continueHolder.innerHTML = '';
        }
      }
      if (continueEmpty) continueEmpty.hidden = entries.length > 0;

      const savedBooks = savedSlugs.map(slug => bySlug.get(slug)).filter(Boolean);
      if (bookmarksHolder) {
        if (savedBooks.length) {
          bookmarksHolder.innerHTML = `<div class="card-grid">${savedBooks.map(bookmarkCard).join('')}</div>`;
        } else {
          bookmarksHolder.innerHTML = '';
        }
      }
      if (bookmarksEmpty) bookmarksEmpty.hidden = savedBooks.length > 0;
      if (emptyAll) emptyAll.hidden = !(entries.length === 0 && savedBooks.length === 0);
    };

    libraryPage.addEventListener('click', (e) => {
      const remove = e.target.closest('[data-bookmark-remove]');
      if (!remove) return;
      const slug = remove.dataset.bookmarkRemove;
      saveBookmarks(getBookmarks().filter(item => item !== slug));
      updateHeaderCount();
      syncBookmarkButtons();
      showToast('Obra removida da estante.');
      renderLibrary();
    });

    renderLibrary();
  }

  /* ---------------- leitor ---------------- */
  const readerPage = $('[data-reader-page]');
  if (readerPage) {
    const readerBody = $('[data-reader-body]', readerPage);
    const content = $('[data-reader-content]', readerPage);
    const slug = readerPage.dataset.bookSlug;
    const chapterNumber = Number(readerPage.dataset.chapterNumber);
    const totalChapters = Number(readerPage.dataset.totalChapters) || 0;

    if (slug && chapterNumber) {
      recordWorkAccess(slug, 'read', {
        type: readerPage.dataset.bookType || '',
        genres: readerPage.dataset.bookGenres || '',
      });
      saveProgressEntry({
        slug,
        chapter: chapterNumber,
        title: readerPage.dataset.bookTitle || '',
        chapterTitle: readerPage.dataset.chapterTitle || '',
        totalChapters,
        updatedAt: Date.now(),
      });
    }

    const jump = $('[data-chapter-jump]', readerPage);
    if (jump) {
      jump.addEventListener('change', () => {
        const option = jump.options[jump.selectedIndex];
        const href = option?.dataset.href;
        if (href) location.href = href;
      });
    }

    /* atalhos A/D — anterior/próximo */
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const target = e.target;
      if (target instanceof Element && target.matches('input, textarea, select, button, [contenteditable="true"]')) return;
      const key = e.key.toLowerCase();
      if (key !== 'a' && key !== 'd') return;
      const nav = $(`[data-chapter-nav="${key === 'a' ? 'prev' : 'next'}"]`, readerPage);
      if (nav && nav.tagName === 'A' && nav.href) location.href = nav.href;
    });

    /* configurações de leitura persistentes */
    const DEFAULT_SETTINGS = { theme: 'paper', fontSize: '20', width: 'width-standard', justify: false };
    const stored = readJson(STORAGE.reader, null);
    let settings = stored && typeof stored === 'object' ? { ...DEFAULT_SETTINGS, ...stored } : { ...DEFAULT_SETTINGS };

    const applySettings = () => {
      if (!readerBody || !content) return;
      readerBody.classList.remove('theme-paper', 'theme-light', 'theme-sepia', 'theme-night');
      const theme = ['paper', 'light', 'sepia', 'night'].includes(settings.theme) ? settings.theme : 'paper';
      readerBody.classList.add('theme-' + theme);
      const size = parseInt(settings.fontSize, 10);
      content.style.fontSize = `${Number.isFinite(size) ? Math.min(40, Math.max(14, size)) : 20}px`;
      content.classList.remove('width-compact', 'width-standard', 'width-wide');
      const width = ['width-compact', 'width-standard', 'width-wide'].includes(settings.width) ? settings.width : 'width-standard';
      content.classList.add(width);
      content.classList.toggle('align-justify', Boolean(settings.justify));
    };
    applySettings();

    const panel = $('[data-reader-settings]');
    const openBtn = $('[data-reader-settings-open]', readerPage);
    const closeBtn = $('[data-reader-settings-close]', panel || document);
    const resetBtn = $('[data-rs-reset]', panel || document);

    const syncPanel = () => {
      if (!panel) return;
      $$('[data-rs]', panel).forEach((input) => {
        const key = input.dataset.rs;
        if (input.type === 'checkbox') input.checked = Boolean(settings[key]);
        else input.value = String(settings[key] ?? '');
      });
    };

    const closePanel = () => {
      if (!panel || panel.hidden) return;
      panel.hidden = true;
      if (openBtn) openBtn.focus();
    };

    if (panel && openBtn) {
      openBtn.addEventListener('click', () => {
        syncPanel();
        panel.hidden = false;
        closeBtn?.focus();
      });
      closeBtn?.addEventListener('click', closePanel);
      panel.addEventListener('click', (e) => { if (e.target === panel) closePanel(); });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !panel.hidden) closePanel();
      });
      $$('[data-rs]', panel).forEach((input) => {
        input.addEventListener('change', () => {
          const key = input.dataset.rs;
          settings[key] = input.type === 'checkbox' ? input.checked : input.value;
          writeJson(STORAGE.reader, settings);
          applySettings();
        });
      });
      resetBtn?.addEventListener('click', () => {
        settings = { ...DEFAULT_SETTINGS };
        writeJson(STORAGE.reader, settings);
        applySettings();
        syncPanel();
        showToast('Configurações de leitura restauradas.');
      });
    }
  }
})();
