/* Evil Novel — versão estática (GitHub Pages)
   Catálogo, busca, estante local e leitor rodam inteiramente no navegador. */
(function () {
  'use strict';

  const BASE = typeof window.LAYISTA_BASE === 'string' ? window.LAYISTA_BASE : '';
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const STORAGE = {
    bookmarks: 'evilnovel_bookmarks_v1',
    progress: 'evilnovel_progress_v1',
    reader: 'evilnovel_reader_v1',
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
  const loadCatalog = () => {
    if (!catalogPromise) {
      catalogPromise = fetch(BASE + 'catalog.json', { cache: 'no-cache' })
        .then((res) => {
          if (!res.ok) throw new Error('Catálogo indisponível');
          return res.json();
        })
        .then(list => (Array.isArray(list) ? list : []))
        .catch(() => []);
    }
    return catalogPromise;
  };

  const coverHtml = (book) => {
    if (book.cover) {
      return `<img src="${escapeHtml(BASE + book.cover)}" alt="Capa de ${escapeHtml(book.title)}" width="240" height="360" loading="lazy">`;
    }
    return `<span class="cover-fallback">${escapeHtml(initials(book.title))}</span>`;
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
    const search = normalize(`${book.title} ${book.author} ${(book.genres || []).join(' ')} ${book.year || ''}`);
    const genres = (book.genreSlugs || []).join(' ');
    return `<article class="novel-card" data-book="${escapeHtml(book.slug)}" data-genres="${escapeHtml(genres)}" data-search="${escapeHtml(search)}">
  <a class="novel-card-link" href="${escapeHtml(BASE)}book/${escapeHtml(book.slug)}/" title="${escapeHtml(book.title)}">
    <div class="novel-cover">
      ${coverHtml(book)}
      <span class="cover-action" aria-hidden="true">Ver obra →</span>
    </div>
    <div class="novel-card-body">
      <h2 class="novel-title">${escapeHtml(book.title)}</h2>
      <p class="novel-author">${escapeHtml(book.author)}</p>
      <div class="novel-meta">
        <span class="chapter-count">${(book.chapters || []).length} cap.</span>
        <span class="verified-label">✓ Domínio público</span>
      </div>
    </div>
  </a>
  <button type="button" class="btn btn-xs btn-outline bookmark-remove" data-bookmark-remove="${escapeHtml(book.slug)}">Remover da estante</button>
</article>`;
  };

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

  /* ---------------- home: continuar lendo ---------------- */
  const homeShelf = $('[data-home-shelf]');
  if (homeShelf) {
    loadCatalog().then((catalog) => {
      const bySlug = new Map(catalog.map(book => [book.slug, book]));
      const entries = Object.values(getProgress())
        .filter(entry => entry && bySlug.has(entry.slug))
        .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
        .slice(0, 3);
      const holder = $('[data-home-continue]', homeShelf);
      if (entries.length && holder) {
        holder.innerHTML = entries.map(entry => continueCard(bySlug.get(entry.slug), entry)).join('');
        homeShelf.hidden = false;
      }
    });
  }

  /* ---------------- catálogo com filtros ---------------- */
  const catalogPage = $('[data-catalog-page]');
  if (catalogPage) {
    const grid = $('[data-catalog-grid]', catalogPage);
    const cards = grid ? $$('.novel-card', grid) : [];
    const searchInput = $('[data-catalog-search]', catalogPage);
    const genreSelect = $('[data-catalog-genre]', catalogPage);
    const countEl = $('[data-catalog-count]', catalogPage);
    const emptyEl = $('[data-catalog-empty]', catalogPage);
    const clearBtn = $('[data-catalog-clear]', catalogPage);

    const applyFilters = (updateUrl) => {
      const tokens = normalize(searchInput?.value).split(/\s+/).filter(Boolean);
      const genre = genreSelect?.value || '';
      let visible = 0;
      cards.forEach((card) => {
        const haystack = card.dataset.search || '';
        const genres = (card.dataset.genres || '').split(/\s+/).filter(Boolean);
        const match = (!genre || genres.includes(genre)) && tokens.every(token => haystack.includes(token));
        card.hidden = !match;
        if (match) visible += 1;
      });
      if (countEl) countEl.textContent = `${fmt(visible)} ${visible === 1 ? 'obra' : 'obras'}`;
      if (emptyEl) emptyEl.hidden = visible !== 0;
      if (updateUrl) {
        const url = new URL(location.href);
        if (genre) url.searchParams.set('genre', genre);
        else url.searchParams.delete('genre');
        history.replaceState(null, '', url);
      }
    };

    const params = new URLSearchParams(location.search);
    const wantedGenre = params.get('genre');
    if (wantedGenre && genreSelect) {
      const exists = $$('option', genreSelect).some(option => option.value === wantedGenre);
      if (exists) genreSelect.value = wantedGenre;
    }
    searchInput?.addEventListener('input', () => applyFilters(true));
    genreSelect?.addEventListener('change', () => applyFilters(true));
    clearBtn?.addEventListener('click', () => {
      if (searchInput) searchInput.value = '';
      if (genreSelect) genreSelect.value = '';
      applyFilters(true);
    });
    applyFilters(false);
  }

  /* ---------------- busca local ---------------- */
  const searchPage = $('[data-search-page]');
  if (searchPage) {
    const input = $('[data-search-input]', searchPage);
    const grid = $('[data-search-grid]', searchPage);
    const cards = grid ? $$('.novel-card', grid) : [];
    const countEl = $('[data-search-count]', searchPage);
    const emptyEl = $('[data-search-empty]', searchPage);
    const gutenbergBtn = $('[data-gutenberg-search]', searchPage);
    const gutenbergLink = $('[data-gutenberg-search-link]', searchPage);

    const applySearch = () => {
      const raw = (input?.value || '').trim();
      const tokens = normalize(raw).split(/\s+/).filter(Boolean);
      let visible = 0;
      cards.forEach((card) => {
        const haystack = card.dataset.search || '';
        const match = tokens.every(token => haystack.includes(token));
        card.hidden = !match;
        if (match) visible += 1;
      });
      const gutenbergUrl = 'https://www.gutenberg.org/ebooks/search/?query=' + encodeURIComponent(raw);
      if (gutenbergBtn) gutenbergBtn.href = gutenbergUrl;
      if (gutenbergLink) gutenbergLink.href = gutenbergUrl;
      if (!tokens.length) {
        if (countEl) countEl.textContent = `${fmt(visible)} obras no acervo`;
        if (emptyEl) emptyEl.hidden = true;
      } else {
        if (countEl) countEl.textContent = `${fmt(visible)} ${visible === 1 ? 'obra encontrada' : 'obras encontradas'} para “${raw}”`;
        if (emptyEl) emptyEl.hidden = visible !== 0;
      }
    };

    const syncUrl = () => {
      const url = new URL(location.href);
      const value = (input?.value || '').trim();
      if (value) url.searchParams.set('q', value);
      else url.searchParams.delete('q');
      history.replaceState(null, '', url);
    };

    const initial = new URLSearchParams(location.search).get('q') || '';
    if (input) input.value = initial;
    let timer = null;
    input?.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { applySearch(); syncUrl(); }, 100);
    });
    applySearch();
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
        .filter(entry => entry && bySlug.has(entry.slug))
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
