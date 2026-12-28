/* Evil Novel — comportamentos do cliente (original) */
(function () {
  'use strict';
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const showToast = (message) => {
    const toast = $('[data-toast]');
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => { toast.hidden = true; }, 3500);
  };

  /* Fallback de capas e tabelas responsivas */
  const coverFallbackFor = (img) => {
    const label = (img.getAttribute('data-cover-title') || img.alt || 'Livro').replace(/^Capa de\s*/i, '');
    const fallback = document.createElement('span');
    fallback.className = 'cover-fallback';
    fallback.textContent = label.slice(0, 2).toUpperCase() || 'EN';
    img.replaceWith(fallback);
  };
  const handleCoverError = (img) => {
    if (img.dataset.coverFailed === '1') return;
    const fallbackSrc = img.getAttribute('data-cover-fallback');
    if (fallbackSrc && img.getAttribute('data-cover-fallback-tried') !== '1') {
      const absolute = new URL(fallbackSrc, location.href).href;
      if (img.src !== absolute) {
        img.setAttribute('data-cover-fallback-tried', '1');
        img.src = fallbackSrc;
        return;
      }
    }
    img.dataset.coverFailed = '1';
    coverFallbackFor(img);
  };
  document.addEventListener('error', (event) => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement)) return;
    if (!img.matches('img[data-cover-image], .continue-card img, .library-cover img')) return;
    handleCoverError(img);
  }, true);
  $$('img[data-cover-image], .continue-card img, .library-cover img').forEach(img => {
    if (img.complete && img.naturalWidth === 0) handleCoverError(img);
  });
  $$('table.data-table').forEach(table => {
    const wrapper = document.createElement('div');
    wrapper.className = 'table-scroll';
    table.before(wrapper);
    wrapper.appendChild(table);
  });

  /* ---------------- dropdowns ---------------- */
  document.addEventListener('click', (e) => {
    const toggle = e.target.closest('[data-dropdown-toggle]');
    if (toggle) {
      e.preventDefault();
      const dd = toggle.closest('.dropdown');
      const wasOpen = dd.classList.contains('open');
      $$('.dropdown.open').forEach(d => {
        d.classList.remove('open');
        $('[data-dropdown-toggle]', d)?.setAttribute('aria-expanded', 'false');
      });
      if (!wasOpen) {
        dd.classList.add('open');
        toggle.setAttribute('aria-expanded', 'true');
      }
      return;
    }
    if (!e.target.closest('.dropdown')) $$('.dropdown.open').forEach(d => {
      d.classList.remove('open');
      $('[data-dropdown-toggle]', d)?.setAttribute('aria-expanded', 'false');
    });
  });

  /* menu mobile */
  const navToggle = $('[data-nav-toggle]');
  if (navToggle) {
    navToggle.addEventListener('click', () => {
      const nav = $('#main-nav');
      const open = nav.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', String(open));
    });
  }

  /* voltar ao topo */
  const backtop = $('[data-backtop]');
  if (backtop) {
    window.addEventListener('scroll', () => backtop.classList.toggle('visible', window.scrollY > 500), { passive: true });
  }

  /* confirmações */
  document.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-confirm]');
    if (form && !confirm(form.dataset.confirm)) e.preventDefault();
  });

  /* ---------------- busca instantânea ---------------- */
  const searchInput = $('[data-live-search] input');
  const searchResults = $('[data-search-results]');
  if (searchInput && searchResults) {
    let timer = null, lastQ = '';
    const close = () => { searchResults.hidden = true; };
    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim();
      clearTimeout(timer);
      if (q.length < 2) { close(); return; }
      timer = setTimeout(async () => {
        if (q === lastQ) return;
        lastQ = q;
        try {
          const res = await fetch('/ajax/search?keyword=' + encodeURIComponent(q));
          if (!res.ok) throw new Error('Falha na busca');
          const html = await res.text();
          if (searchInput.value.trim() !== q) return;
          searchResults.innerHTML = html;
          searchResults.hidden = false;
        } catch { searchResults.hidden = true; }
      }, 180);
    });
    searchInput.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    document.addEventListener('click', (e) => { if (!e.target.closest('[data-live-search]')) close(); });
  }

  /* ---------------- filtros de gênero da home ---------------- */
  $$('select[data-genre-filter]').forEach((sel) => {
    sel.addEventListener('change', async () => {
      const target = $(sel.dataset.target);
      if (!target) return;
      target.style.opacity = '.5';
      try {
        const res = await fetch(sel.dataset.genreFilter + '?genre=' + encodeURIComponent(sel.value));
        target.innerHTML = await res.text();
      } finally { target.style.opacity = ''; }
    });
  });

  /* ---------------- biblioteca (bookmark) ---------------- */
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-bookmark]');
    if (!btn) return;
    const label = $('[data-bookmark-label]', btn);
    const on = btn.dataset.bookmarked === '1';
    try {
      const res = await fetch('/ajax/bookmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ novelId: Number(btn.dataset.novelId) }),
      });
      if (res.status === 401) { showToast('Conta é opcional: entre apenas para salvar favoritos. A leitura continua livre.'); return; }
      const data = await res.json();
      btn.dataset.bookmarked = data.bookmarked ? '1' : '0';
      btn.classList.toggle('btn-success', data.bookmarked);
      btn.classList.toggle('btn-outline', !data.bookmarked);
      if (label) label.textContent = data.bookmarked ? '✓ Na biblioteca' : '+ Minha biblioteca';
      if (btn.dataset.reloadOnToggle === '1') location.reload();
    } catch { /* ignora */ }
  });

  /* ---------------- avaliação (1–10) ---------------- */
  const rateWidget = $('[data-rate-widget]');
  if (rateWidget) {
    const novelId = Number(rateWidget.dataset.novelId);
    const fill = $('[data-stars-fill]', rateWidget);
    const text = $('[data-rate-text]', rateWidget);
    const setFill = (v) => { if (fill) fill.style.width = (v / 10) * 100 + '%'; };
    $$('[data-star]', rateWidget).forEach((star) => {
      star.addEventListener('click', async () => {
        const value = Number(star.dataset.star);
        try {
          const res = await fetch('/ajax/rate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ novelId, value }),
          });
          if (res.status === 401) { showToast('Conta é opcional: entre apenas para avaliar obras.'); return; }
          const s = await res.json();
          setFill(s.ratingAvg);
          if (text) text.innerHTML = `<strong>${s.ratingAvg || '—'}</strong>/10 · ${s.ratingCount} avaliações`;
        } catch { /* ignora */ }
      });
    });
  }

  /* ---------------- compartilhar (copiar link) ---------------- */
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-share-copy]');
    if (!btn) return;
    const url = new URL(btn.dataset.shareUrl, location.origin).href;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
      else {
        const field = document.createElement('textarea');
        field.value = url; field.style.position = 'fixed'; field.style.opacity = '0';
        document.body.appendChild(field); field.select(); document.execCommand('copy'); field.remove();
      }
      const old = btn.textContent;
      btn.textContent = 'Link copiado!';
      setTimeout(() => { btn.textContent = old; }, 1600);
    } catch { showToast('Não foi possível copiar. Copie o endereço pela barra do navegador.'); }
  });

  /* ---------------- sinopse: expandir/recolher ---------------- */
  const desc = $('[data-desc]');
  if (desc && desc.textContent.length > 480) {
    desc.classList.add('clamped');
    const btn = document.createElement('button');
    btn.className = 'linklike';
    btn.textContent = ' …mostrar mais';
    btn.addEventListener('click', () => {
      const clamped = desc.classList.toggle('clamped');
      btn.textContent = clamped ? ' …mostrar mais' : ' …mostrar menos';
    });
    desc.after(btn);
  }

  /* ---------------- comentários ---------------- */
  const section = $('[data-comments]');
  if (section) {
    const target = section.dataset.target;
    const targetId = section.dataset.targetId;
    const list = $('[data-comment-list]', section);
    const totalEl = $('[data-comment-total]', section);
    let sort = 'latest';

    const load = async () => {
      try {
        const res = await fetch(`/ajax/comments?target=${target}&id=${targetId}&sort=${sort}`);
        const data = await res.json();
        list.innerHTML = data.html;
        if (totalEl) totalEl.textContent = `(${data.total})`;
      } catch { list.innerHTML = '<p class="empty-note">Não foi possível carregar os comentários.</p>'; }
    };

    $$('.sort-pill', section).forEach((pill) => {
      pill.addEventListener('click', () => {
        sort = pill.dataset.sortValue;
        $$('.sort-pill', section).forEach(p => {
          p.classList.toggle('is-active', p === pill);
          p.setAttribute('aria-pressed', String(p === pill));
        });
        load();
      });
    });

    const composer = $('[data-comment-composer]', section);
    if (composer) {
      const ta = $('textarea', composer);
      const counter = $('[data-char-count]', composer);
      ta.addEventListener('input', () => { counter.textContent = `${ta.value.length} / 10000`; });
      composer.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = ta.value.trim();
        if (!body) return;
        const res = await fetch('/ajax/comments', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ target, id: Number(targetId), body }),
        });
        if (res.ok) { ta.value = ''; counter.textContent = '0 / 10000'; load(); }
      });
    }

    list.addEventListener('click', async (e) => {
      const like = e.target.closest('[data-like-comment]');
      if (like) {
        const comment = like.closest('[data-comment-id]');
        const res = await fetch(`/ajax/comments/${comment.dataset.commentId}/like`, { method: 'POST' });
        if (res.status === 401) { showToast('Conta é opcional: entre apenas para curtir comentários.'); return; }
        const data = await res.json();
        like.dataset.liked = data.liked ? '1' : '0';
        like.style.color = data.liked ? 'var(--primary)' : '';
        $('[data-like-count]', like).textContent = data.likes;
        return;
      }
      const replyBtn = e.target.closest('[data-reply-toggle]');
      if (replyBtn) {
        const id = replyBtn.dataset.commentId;
        const form = $(`[data-reply-form][data-parent="${id}"]`, list);
        if (form) form.hidden = !form.hidden;
      }
    });

    list.addEventListener('submit', async (e) => {
      const form = e.target.closest('[data-reply-form]');
      if (!form) return;
      e.preventDefault();
      const body = $('textarea', form).value.trim();
      if (!body) return;
      const res = await fetch('/ajax/comments', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target, id: Number(targetId), parentId: Number(form.dataset.parent), body }),
      });
      if (res.ok) load();
    });

    load();
  }

  /* ---------------- presença (leitores ativos) ---------------- */
  const readersEl = $('[data-readers-now]');
  if (readersEl) {
    const novelId = Number(readersEl.dataset.novelId);
    const beat = async () => {
      try {
        const res = await fetch('/ajax/presence', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ novelId }),
        });
        const data = await res.json();
        const all = $$('[data-readers-now]');
        all.forEach(el => {
          el.textContent = data.readers > 0 ? `· ${data.readers} lendo agora` : '';
          el.hidden = !(data.readers > 0);
        });
      } catch { /* ignora */ }
    };
    beat();
    setInterval(beat, 45_000);
  }

  /* ---------------- arquivo completo de capítulos ---------------- */
  const archiveToggle = $('[data-archive-toggle]');
  if (archiveToggle) {
    let loaded = false;
    archiveToggle.addEventListener('click', async () => {
      const container = $('[data-archive-container]');
      if (!container) return;
      const order = archiveToggle.dataset.order === 'desc' ? 'asc' : 'desc';
      if (!loaded) {
        const res = await fetch(`/ajax/chapter-archive/${archiveToggle.dataset.novelSlug}?order=desc`);
        container.innerHTML = await res.text();
        loaded = true;
      }
      const visible = !container.hidden;
      container.hidden = visible;
      archiveToggle.dataset.order = order;
      archiveToggle.textContent = visible
        ? `Mostrar todos (${order === 'desc' ? 'recentes primeiro' : 'antigos primeiro'})`
        : 'Ocultar lista completa';
    });
  }

  /* ---------------- navegação e denúncia de capítulos ---------------- */
  const chapterJump = $('[data-chapter-jump]');
  if (chapterJump) {
    chapterJump.addEventListener('change', () => {
      const slug = location.pathname.match(/^\/book\/([^/]+)\/chapter-/)?.[1];
      if (slug && chapterJump.value) location.href = `/book/${slug}/chapter-${encodeURIComponent(chapterJump.value)}`;
    });
  }
  document.addEventListener('click', async (e) => {
    const report = e.target.closest('[data-report-chapter]');
    if (!report) return;
    const reason = window.prompt('Descreva o problema encontrado neste capítulo (mínimo 5 caracteres):');
    if (reason === null) return;
    if (reason.trim().length < 5) { showToast('Descreva o problema com pelo menos 5 caracteres.'); return; }
    report.disabled = true;
    try {
      const res = await fetch('/ajax/report', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chapterId: Number(report.dataset.chapterId), reason: reason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao enviar.');
      showToast('Denúncia enviada. Obrigado por ajudar a melhorar o acervo.');
    } catch (error) { showToast(error.message || 'Não foi possível enviar a denúncia.'); }
    finally { report.disabled = false; }
  });

  /* ---------------- leitor ---------------- */
  const readerPage = $('[data-reader-page]');
  if (readerPage) {
    const body = $('[data-reader-body]');
    const content = $('[data-reader-content]');
    const KEY = 'layista_reader_settings';
    const DEFAULTS = {
      theme: 'classic', fontFamily: 'serif', fontSize: '20px', lineHeight: '170%',
      pageWidth: 'standard', paragraphSpacing: 'wide', textAlign: 'left', indent: 'no', autoload: 'no',
    };
    const FONTS = {
      serif: "Georgia, 'Times New Roman', serif",
      sans: "'Segoe UI', system-ui, Arial, sans-serif",
      dyslexic: "'Comic Sans MS', Verdana, sans-serif",
      mono: "Consolas, 'Courier New', monospace",
    };

    const get = () => {
      try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
      catch { return { ...DEFAULTS }; }
    };
    const apply = (s) => {
      body.className = 'reader-body theme-' + s.theme;
      content.style.fontFamily = FONTS[s.fontFamily] || FONTS.serif;
      content.style.fontSize = s.fontSize;
      content.style.lineHeight = parseInt(s.lineHeight, 10) / 100 || 1.7;
      content.className = `reader-content width-${s.pageWidth} align-${s.textAlign === 'justify' ? 'justify' : 'left'} indent-${s.indent} spacing-${s.paragraphSpacing}`;
    };
    let settings = get();
    apply(settings);

    const panel = $('[data-reader-settings]');
    const open = $('[data-rs-open]');
    const close = $('[data-rs-close]');
    if (panel && open && close) {
      const closePanel = () => { panel.hidden = true; open.focus(); };
      open.addEventListener('click', () => {
        $$('[data-rs]', panel).forEach(sel => { sel.value = settings[sel.dataset.rs] ?? ''; });
        panel.hidden = false;
        close.focus();
      });
      close.addEventListener('click', closePanel);
      panel.addEventListener('click', (e) => { if (e.target === panel) closePanel(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) closePanel(); });
      $$('[data-rs]', panel).forEach((sel) => {
        sel.addEventListener('change', () => {
          settings[sel.dataset.rs] = sel.value;
          localStorage.setItem(KEY, JSON.stringify(settings));
          apply(settings);
        });
      });
      $$('[data-font-step]', panel).forEach((btn) => {
        btn.addEventListener('click', () => {
          const px = parseInt(settings.fontSize, 10) + Number(btn.dataset.fontStep) * 2;
          settings.fontSize = Math.min(40, Math.max(16, px)) + 'px';
          localStorage.setItem(KEY, JSON.stringify(settings));
          apply(settings);
          const sel = $('[data-rs="fontSize"]', panel);
          if (sel) sel.value = settings.fontSize;
        });
      });
      const reset = $('[data-rs-reset]', panel);
      if (reset) reset.addEventListener('click', () => {
        settings = { ...DEFAULTS };
        localStorage.setItem(KEY, JSON.stringify(settings));
        apply(settings);
        $$('[data-rs]', panel).forEach(sel => { sel.value = settings[sel.dataset.rs]; });
      });
    }

    /* atalhos A/D — anterior/próximo */
    document.addEventListener('keydown', (e) => {
      if (e.target.matches('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'a' || k === 'd') {
        const nav = $(`[data-chapter-nav="${k === 'a' ? 'prev' : 'next'}"]`);
        if (nav && !nav.classList.contains('is-disabled')) nav.click();
      }
    });

    /* próximo capítulo automaticamente ao chegar ao fim */
    if (settings.autoload === 'yes') {
      const next = $('[data-chapter-nav="next"]');
      if (next && !next.classList.contains('is-disabled')) {
        const io = new IntersectionObserver((entries) => {
          entries.forEach((en) => { if (en.isIntersecting) location.href = next.href; });
        }, { rootMargin: '10px' });
        io.observe($('.reader-end-nav') || document.body);
      }
    }
  }

  /* ---------------- capa (upload local -> dataURL) ---------------- */
  const coverFile = $('[data-cover-file]');
  if (coverFile) {
    coverFile.addEventListener('change', () => {
      const file = coverFile.files[0];
      if (!file) return;
      if (file.size > 3 * 1024 * 1024) { alert('Imagem maior que 3 MB.'); coverFile.value = ''; return; }
      const fr = new FileReader();
      fr.onload = () => {
        $('[data-cover-data]').value = fr.result;
        const preview = $('[data-cover-preview]');
        preview.src = fr.result;
        preview.hidden = false;
      };
      fr.readAsDataURL(file);
    });
  }

  /* ---------------- conteúdo +18: sempre visível ---------------- */
  /* Sem verificação de idade: obras +18 são exibidas normalmente no catálogo,
     marcadas apenas com o chip "18+" (informativo). A preferência em
     /preferences controla apenas as recomendações do perfil. */

  /* ---------------- download hospedado (obra) ---------------- */
  document.addEventListener('click', async (e) => {
    const dlBtn = e.target.closest('[data-download]');
    if (dlBtn) {
      const label = $('[data-download-label]', dlBtn);
      dlBtn.disabled = true;
      if (label) label.textContent = 'Hospedando…';
      try {
        const res = await fetch('/ajax/download', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ novelId: Number(dlBtn.dataset.novelId) }),
        });
        if (res.status === 401) {
          showToast('Conta é opcional: entre apenas para guardar uma cópia privada. A leitura pública continua sem cadastro.');
          dlBtn.disabled = false;
          if (label) label.textContent = '⬇ Baixar para leitura hospedada';
          return;
        }
        const data = await res.json();
        if (!data.ok) { alert(data.error || 'Falha ao hospedar.'); dlBtn.disabled = false; if (label) label.textContent = '⬇ Baixar para leitura hospedada'; return; }
        location.reload();
      } catch {
        dlBtn.disabled = false;
        if (label) label.textContent = '⬇ Baixar para leitura hospedada';
      }
      return;
    }

    const finBtn = e.target.closest('[data-finish-download]');
    if (finBtn) {
      if (!confirm('Concluir a leitura e excluir a cópia hospedada para liberar espaço?')) return;
      finBtn.disabled = true;
      try {
        const res = await fetch('/ajax/download/finish', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ novelId: Number(finBtn.dataset.novelId) }),
        });
        const data = await res.json();
        if (data.ok) {
          if (finBtn.dataset.reload === '1') location.reload();
          else location.href = '/downloads';
        } else { finBtn.disabled = false; alert(data.error || 'Falha ao concluir.'); }
      } catch { finBtn.disabled = false; }
      return;
    }

    const syncBtn = e.target.closest('[data-user-sync]');
    if (syncBtn) {
      syncBtn.disabled = true;
      const old = syncBtn.textContent;
      syncBtn.textContent = 'Consultando a API…';
      try {
        const res = await fetch('/ajax/user-sync', { method: 'POST' });
        const data = await res.json();
        if (!res.ok || !data.ok) showToast(data.error || 'Não foi possível atualizar agora.');
        else { showToast(`Recomendações atualizadas — ${data.added} obra(s) nova(s) no catálogo.`); setTimeout(() => location.reload(), 700); }
      } catch { showToast('A API não respondeu. Verifique sua conexão e tente novamente.'); }
      syncBtn.textContent = old;
      syncBtn.disabled = false;
    }
  });

})();
