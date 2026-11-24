(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const language = document.body.dataset.lang || document.documentElement.lang || 'zh-Hant';

  const fallbackCopy = {
    project_count: '{count} projects',
    open_menu: 'Open menu',
    close_menu: 'Close menu',
    play: 'Play',
    pause: 'Pause',
    replay: 'Replay',
    loading: 'Loading…',
    retry: 'Try again',
    resume: 'Resume',
    playing: 'Playing',
    paused: 'Paused',
    ended: 'Playback finished',
    video_error: 'The video is unavailable. The photograph is still visible.',
    video_prompt: 'Select play to watch.'
  };

  let suppliedCopy = {};
  try {
    const parsed = JSON.parse($('#ui-copy')?.textContent || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      suppliedCopy = Object.fromEntries(
        Object.entries(parsed).filter(([, value]) => typeof value === 'string')
      );
    }
  } catch {
    // Keep defaults if embedded JSON is unavailable.
  }
  const ui = Object.freeze({ ...fallbackCopy, ...suppliedCopy });

  // 1. Language Switcher — preserves ?category and #hash across all 42 pages
  $$('a[data-lang-link]').forEach(link => {
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (link.getAttribute('aria-current') === 'true') {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      let destination;
      try {
        const current = new URL(window.location.href);
        destination = new URL(link.getAttribute('href'), current);
        if (current.searchParams.has('category')) {
          destination.searchParams.set('category', current.searchParams.get('category'));
        } else {
          destination.searchParams.delete('category');
        }
        destination.hash = current.hash;
      } catch {
        window.location.assign(link.href);
        return;
      }
      try {
        if (link.dataset.lang) window.localStorage.setItem('matrix-language', link.dataset.lang);
      } catch {
        // Storage optional
      }
      window.location.assign(destination.href);
    });
  });

  const gsap = window.gsap;
  const ScrollTrigger = window.ScrollTrigger;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = window.matchMedia('(min-width: 900px) and (pointer: fine)');
  const dialogFocus = new WeakMap();
  const pageBlocked = () => document.hidden || !!$('dialog[open]');

  if (gsap && ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

  // 2. Mobile Navigation Drawer
  const menu = $('[data-menu]');
  const navigation = $('#navigation');
  function setMenu(open) {
    if (!menu || !navigation) return;
    menu.setAttribute('aria-expanded', String(open));
    navigation.classList.toggle('is-open', open);
    document.body.classList.toggle('menu-open', open);
    menu.setAttribute('aria-label', open ? ui.close_menu : ui.open_menu);
  }
  menu?.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
  $$('a', navigation || document.createElement('div')).forEach(a => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu?.getAttribute('aria-expanded') === 'true') {
      setMenu(false);
      menu.focus();
    }
  });
  window.matchMedia('(min-width: 821px)').addEventListener('change', event => {
    if (event.matches) setMenu(false);
  });

  // 3. Dialog / Lightbox Helper
  function openDialog(dialog, trigger) {
    if (!dialog) return;
    setMenu(false);
    dialogFocus.set(dialog, trigger || document.activeElement);
    if (!dialog.open) dialog.showModal();
    document.body.classList.add('dialog-open');
    syncFilms();
  }
  function closeDialog(dialog) {
    if (dialog?.open) dialog.close();
  }
  $$('dialog').forEach(dialog => {
    dialog.addEventListener('close', () => {
      document.body.classList.toggle('dialog-open', !!$('dialog[open]'));
      const trigger = dialogFocus.get(dialog);
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      syncFilms();
    });
    dialog.addEventListener('click', event => {
      if (event.target === dialog) closeDialog(dialog);
    });
    $$('[data-close]', dialog).forEach(btn => btn.addEventListener('click', () => closeDialog(dialog)));
  });

  // 4. Works Page Category Filtering & Zero-Pillarbox Row Packing
  const workGrid = $('#work-grid');
  const filterButtons = $$('[data-filter]');
  const allTiles = workGrid ? $$('.work-tile', workGrid) : [];
  const tileById = new Map(allTiles.map(tile => [tile.dataset.projectId, tile]));

  const CURATED_ROWS = {
    all: [
      { ids: ['apm-molly', 'shougang'] },
      { ids: ['smurfs', 'molly-anniversary', 'lee-tung-halloween'] },
      { ids: ['battleship'], cls: 'is-cinema' },
      { ids: ['hello-kitty', 'hoy-youniverse'] },
      { ids: ['rail-voyage', 'green-wall'] }
    ],
    ip: [
      { ids: ['apm-molly', 'shougang'] },
      { ids: ['battleship'], cls: 'is-cinema' },
      { ids: ['smurfs', 'molly-anniversary', 'hello-kitty'] }
    ],
    public: [
      { ids: ['green-wall'], cls: 'is-single' }
    ],
    spatial: [
      { ids: ['smurfs', 'molly-anniversary', 'lee-tung-halloween'] },
      { ids: ['hello-kitty', 'hoy-youniverse', 'rail-voyage'] }
    ]
  };

  function renderWorkRows(category) {
    if (!workGrid || !allTiles.length) return 0;
    const plan = CURATED_ROWS[category];
    const fragment = document.createDocumentFragment();
    const placed = new Set();

    if (plan) {
      plan.forEach(spec => {
        const items = spec.ids.map(id => tileById.get(id)).filter(Boolean);
        if (!items.length) return;
        const row = document.createElement('div');
        row.className = 'work-row' + (spec.cls ? ' ' + spec.cls : '');
        items.forEach(tile => {
          tile.hidden = false;
          row.appendChild(tile);
          placed.add(tile);
        });
        fragment.appendChild(row);
      });
    } else {
      const visible = allTiles.filter(tile =>
        category === 'all' || (tile.dataset.categories || '').split(/\s+/).includes(category)
      );
      for (let i = 0; i < visible.length; i += 2) {
        const chunk = visible.slice(i, i + 2);
        const row = document.createElement('div');
        row.className = 'work-row' + (chunk.length === 1 ? ' is-single' : '');
        chunk.forEach(tile => {
          tile.hidden = false;
          row.appendChild(tile);
          placed.add(tile);
        });
        fragment.appendChild(row);
      }
    }

    // Keep hidden tiles in DOM inside a hidden pool so they stay accessible to future filters
    let pool = workGrid.querySelector('.work-hidden-pool');
    if (!pool) {
      pool = document.createElement('div');
      pool.className = 'work-hidden-pool';
      pool.hidden = true;
    }
    allTiles.forEach(tile => {
      if (!placed.has(tile)) {
        tile.hidden = true;
        pool.appendChild(tile);
      }
    });

    workGrid.innerHTML = '';
    workGrid.appendChild(fragment);
    workGrid.appendChild(pool);
    return placed.size;
  }

  function filterWorks(category, updateURL = false) {
    if (!workGrid) return;
    const allowed = filterButtons.map(button => button.dataset.filter);
    const chosen = allowed.includes(category) ? category : 'all';
    const count = renderWorkRows(chosen);

    filterButtons.forEach(button => {
      const selected = button.dataset.filter === chosen;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });

    const output = $('#result-count');
    if (output) {
      output.textContent = ui.project_count.replaceAll('{count}', String(count).padStart(2, '0'));
    }

    if (updateURL) {
      const url = new URL(window.location.href);
      if (chosen === 'all') url.searchParams.delete('category');
      else url.searchParams.set('category', chosen);
      if (url.href !== window.location.href) window.history.pushState({}, '', url);
    }

    ScrollTrigger?.refresh();
  }

  if (workGrid) {
    filterButtons.forEach(btn => btn.addEventListener('click', () => filterWorks(btn.dataset.filter, true)));
    window.addEventListener('popstate', () => {
      filterWorks(new URLSearchParams(location.search).get('category') || 'all');
    });
    const initialCategory = new URLSearchParams(location.search).get('category') || 'all';
    if (initialCategory !== 'all') filterWorks(initialCategory, false);
  }

  // 5. Lightbox Gallery with Preloading & Touch Swipe
  const lightbox = $('#lightbox');
  const galleryLinks = $$('[data-lightbox]');
  let galleryIndex = 0;
  let touchX;
  let touchY;

  function preloadAt(idx) {
    if (!galleryLinks.length) return;
    const target = galleryLinks[(idx + galleryLinks.length) % galleryLinks.length];
    if (!target) return;
    const pre = new Image();
    pre.src = target.href;
  }

  function showGallery(index) {
    if (!galleryLinks.length) return;
    galleryIndex = (index + galleryLinks.length) % galleryLinks.length;
    const link = galleryLinks[galleryIndex];
    const image = $('#lightbox-image');
    const caption = link.dataset.caption || $('img', link)?.alt || '';
    if (image) {
      image.classList.add('is-switching');
      const reveal = () => image.classList.remove('is-switching');
      image.onload = reveal;
      image.onerror = reveal;
      image.src = link.href;
      image.alt = caption;
      if (image.complete) reveal();
    }
    const capEl = $('#lightbox-caption');
    if (capEl) capEl.textContent = caption;
    const countEl = $('#lightbox-count');
    if (countEl) {
      countEl.textContent = `${String(galleryIndex + 1).padStart(2, '0')} / ${String(galleryLinks.length).padStart(2, '0')}`;
    }
    const bar = $('#lightbox-progress-bar');
    if (bar) {
      bar.style.transform = `scaleX(${(galleryIndex + 1) / galleryLinks.length})`;
    }
    preloadAt(galleryIndex + 1);
    preloadAt(galleryIndex - 1);
  }

  galleryLinks.forEach((link, index) => {
    link.addEventListener('click', event => {
      if (!lightbox) return;
      event.preventDefault();
      showGallery(index);
      openDialog(lightbox, link);
    });
  });

  $$('[data-gallery]').forEach(button => {
    button.addEventListener('click', () => {
      showGallery(galleryIndex + (button.dataset.gallery === 'prev' ? -1 : 1));
    });
  });

  lightbox?.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      showGallery(galleryIndex + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });

  lightbox?.addEventListener('touchstart', event => {
    touchX = event.changedTouches[0].clientX;
    touchY = event.changedTouches[0].clientY;
  }, { passive: true });

  lightbox?.addEventListener('touchend', event => {
    if (touchX === undefined) return;
    const dx = event.changedTouches[0].clientX - touchX;
    const dy = event.changedTouches[0].clientY - touchY;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      showGallery(galleryIndex + (dx < 0 ? 1 : -1));
    }
    touchX = undefined;
  }, { passive: true });

  // 6. Homepage Feature Film Controller (muted autoplay loop, respectful pause/resume)
  const filmButtons = $$('[data-film-toggle]');
  function filmIsVisible(video) {
    const rect = video.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < window.innerHeight &&
      rect.right > 0 && rect.left < window.innerWidth;
  }

  const filmStates = $$('[data-feature-film]').map((video, index) => ({
    video,
    button: filmButtons[index] || null,
    label: filmButtons[index]?.querySelector('[data-film-label]'),
    icon: filmButtons[index]?.querySelector('[data-film-icon]'),
    output: index === 0 ? $('#film-state') : null,
    phase: 'poster',
    visible: filmIsVisible(video),
    requested: false,
    sourceAttached: video.hasAttribute('src'),
    manualPaused: false,
    autoBlocked: false,
    token: 0,
    message: ''
  }));

  function renderFilm(state) {
    const active = state.phase === 'playing' || state.phase === 'loading';
    const text = state.phase === 'loading' ? ui.loading
      : state.phase === 'playing' ? ui.pause
        : state.phase === 'ended' ? ui.replay
          : state.phase === 'error' ? ui.retry
            : state.video.currentTime > 0 ? ui.resume : ui.play;

    if (state.label) state.label.textContent = text;
    if (state.icon) state.icon.textContent = active ? '❚❚' : '▶';
    if (state.button) {
      state.button.setAttribute('aria-label', text);
      state.button.setAttribute('aria-pressed', String(active));
      state.button.setAttribute('aria-busy', String(state.phase === 'loading'));
    }
    state.video.dataset.filmState = state.phase;
    state.video.classList.toggle('is-playing', state.phase === 'playing');
    if (state.output) {
      state.output.textContent = state.message || (
        state.phase === 'loading' ? ui.loading
          : state.phase === 'playing' ? ui.playing
            : state.phase === 'ended' ? ui.ended
              : state.phase === 'paused' ? ui.paused
                : ui.video_prompt
      );
    }
  }

  function pauseFilm(state, reason = 'user') {
    if (reason === 'user') state.manualPaused = true;
    if (!state.requested && state.video.paused) return;
    state.token += 1;
    state.requested = false;
    state.video.pause();
    state.phase = state.video.ended ? 'ended' : 'paused';
    state.message = reason === 'hidden' ? ui.paused : '';
    renderFilm(state);
  }

  function failFilm(state) {
    state.token += 1;
    state.requested = false;
    state.phase = 'error';
    state.message = ui.video_error;
    state.video.pause();
    state.video.classList.remove('has-frame');
    state.sourceAttached = false;
    state.video.removeAttribute('src');
    state.video.load();
    renderFilm(state);
  }

  function showFilmFrame(state) {
    state.visible = filmIsVisible(state.video);
    if (state.manualPaused || pageBlocked() || !state.visible) {
      pauseFilm(state, 'hidden');
      return;
    }
    state.requested = true;
    state.phase = 'playing';
    state.message = '';
    state.video.classList.add('has-frame');
    renderFilm(state);
  }

  async function playFilm(state, manual = false) {
    if (pageBlocked() || state.requested) return;
    if (manual) {
      state.manualPaused = false;
      state.autoBlocked = false;
    }
    const source = state.video.dataset.src;
    if (!source) {
      failFilm(state);
      return;
    }
    const token = ++state.token;
    state.requested = true;
    state.message = '';
    const replay = state.phase === 'ended' || state.video.ended;
    state.phase = 'loading';
    state.video.muted = true;
    state.video.loop = state.video.hasAttribute('data-auto-film');
    state.video.playsInline = true;
    if (!state.sourceAttached) {
      state.video.src = source;
      state.video.preload = 'metadata';
      state.sourceAttached = true;
      state.video.load();
    } else if (replay) {
      state.video.currentTime = 0;
    }
    renderFilm(state);
    try {
      await state.video.play();
      if (state.token !== token) return;
      if (!state.requested) state.video.pause();
      else if (!state.video.paused) showFilmFrame(state);
    } catch (error) {
      if (state.token !== token || !state.requested) return;
      if (error.name === 'NotAllowedError' || error.name === 'AbortError') {
        state.requested = false;
        state.autoBlocked = true;
        state.phase = 'paused';
        state.message = manual ? ui.retry : ui.video_prompt;
        renderFilm(state);
      } else {
        failFilm(state);
      }
    }
  }

  function maybeAutoPlayFilm(state) {
    if (
      state.video.hasAttribute('data-auto-film') &&
      !state.manualPaused &&
      !state.autoBlocked &&
      !pageBlocked() &&
      state.visible &&
      !state.requested &&
      (state.phase === 'poster' || state.phase === 'paused')
    ) {
      playFilm(state);
    }
  }

  function syncFilms() {
    filmStates.forEach(state => {
      if (pageBlocked()) pauseFilm(state, 'hidden');
      else maybeAutoPlayFilm(state);
    });
  }

  filmStates.forEach(state => {
    const video = state.video;
    video.loop = video.hasAttribute('data-auto-film');
    video.muted = true;
    video.defaultMuted = true;
    state.button?.addEventListener('click', () => {
      if (state.requested || !video.paused) pauseFilm(state, 'user');
      else playFilm(state, true);
    });
    video.addEventListener('playing', () => showFilmFrame(state));
    video.addEventListener('waiting', () => {
      if (!state.requested) return;
      state.phase = 'loading';
      renderFilm(state);
    });
    video.addEventListener('pause', () => {
      if (!video.paused) return;
      if (state.phase === 'error' || state.phase === 'poster') return;
      state.requested = false;
      state.phase = video.ended ? 'ended' : 'paused';
      renderFilm(state);
    });
    video.addEventListener('ended', () => {
      state.requested = false;
      state.phase = 'ended';
      state.message = '';
      renderFilm(state);
    });
    video.addEventListener('error', () => {
      if (state.sourceAttached) failFilm(state);
    });
    renderFilm(state);
  });

  if (filmStates.length && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        const state = filmStates.find(item => item.video === entry.target);
        if (!state) return;
        state.visible = entry.isIntersecting && entry.intersectionRatio >= 0.08;
        if (!state.visible) pauseFilm(state, 'hidden');
        else maybeAutoPlayFilm(state);
      });
    }, { threshold: [0, 0.08] });
    filmStates.forEach(state => observer.observe(state.video));
  }

  document.addEventListener('visibilitychange', syncFilms);
  window.addEventListener('pageshow', syncFilms);
  syncFilms();

  // 7. Studio Page Scroll-Spy for Sticky Section Index
  const indexLinks = $$('.profile-index a[href^="#"]');
  if (indexLinks.length && 'IntersectionObserver' in window) {
    const targets = indexLinks
      .map(link => ({ link, section: $(link.getAttribute('href')) }))
      .filter(item => item.section);

    const setActive = id => {
      targets.forEach(({ link, section }) => {
        link.classList.toggle('is-current', section.id === id);
      });
    };

    const spy = new IntersectionObserver(entries => {
      const visible = entries
        .filter(entry => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible.length) setActive(visible[0].target.id);
    }, { rootMargin: '-22% 0px -62% 0px', threshold: 0 });

    targets.forEach(({ section }) => spy.observe(section));
    if (targets[0]) setActive(targets[0].section.id);
  }

  // 8. Subtle Editorial Reveals (Desktop + Motion Allowed Only)
  if (gsap && ScrollTrigger && !reduced.matches && desktop.matches) {
    $$('[data-reveal]').forEach(el => {
      if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;
      gsap.fromTo(
        el,
        { autoAlpha: 0, y: 20 },
        {
          autoAlpha: 1,
          y: 0,
          duration: 0.72,
          ease: 'power2.out',
          clearProps: 'transform,opacity,visibility',
          scrollTrigger: {
            trigger: el,
            start: 'top 90%',
            once: true
          }
        }
      );
    });
    window.addEventListener('load', () => ScrollTrigger.refresh(), { once: true });
  }

  Object.defineProperty(window, 'matrixV7', {
    value: Object.freeze({
      status: () => Object.freeze({
        language,
        gsap: !!gsap,
        films: filmStates.map(s => ({
          phase: s.phase,
          paused: s.video.paused,
          muted: s.video.muted,
          loop: s.video.loop,
          hasFrame: s.video.classList.contains('has-frame')
        })),
        openDialog: $('dialog[open]')?.id || null
      })
    }),
    writable: false,
    configurable: false
  });
})();
