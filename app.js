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
    video_prompt: 'Select play to watch.',
    autotour_start: 'Auto-tour',
    autotour_stop: 'Pause tour'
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
    deckController?.pauseTourTemporary();
  }
  function closeDialog(dialog) {
    if (dialog?.open) dialog.close();
  }
  $$('dialog').forEach(dialog => {
    dialog.addEventListener('close', () => {
      document.body.classList.toggle('dialog-open', !!$('dialog[open]'));
      const trigger = dialogFocus.get(dialog);
      if (dialog === lightbox && deckController) {
        deckController.syncFromLightbox(galleryIndex);
      }
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      syncFilms();
      deckController?.resumeTourIfEnabled();
    });
    dialog.addEventListener('click', event => {
      if (event.target === dialog) closeDialog(dialog);
    });
    $$('[data-close]', dialog).forEach(btn => btn.addEventListener('click', () => closeDialog(dialog)));
  });

  // 4. Works Page Category Filtering, Zero-Pillarbox Packing & 3D Micro-Tilt
  const workGrid = $('#work-grid');
  const filterButtons = $$('[data-filter]');
  const allTiles = workGrid ? $$('.work-tile', workGrid) : [];
  const tileById = new Map(allTiles.map(tile => [tile.dataset.projectId, tile]));

  // Read the generated collection so added projects cannot disappear on filtering.
  const CURATED_ROWS = {
    all: workGrid ? $$('.work-row', workGrid).map(row => ({
      ids: $$('.work-tile', row).map(tile => tile.dataset.projectId),
      cls: row.classList.contains('is-cinema') ? 'is-cinema' : ''
    })) : []
  };

  // Architectural restraint: subtle CSS image scale instead of 3D tilt gimmick.
  function bindTileTilt() {}

  allTiles.forEach(bindTileTilt);

  function renderWorkRows(category, animate = false) {
    if (!workGrid || !allTiles.length) return 0;
    const plan = CURATED_ROWS[category];
    const fragment = document.createDocumentFragment();
    const placed = new Set();
    const newRows = [];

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
        newRows.push(row);
      });
    } else {
      const visible = allTiles.filter(tile =>
        category === 'all' || (tile.dataset.categories || '').split(/\s+/).includes(category)
      );
      for (let i = 0; i < visible.length;) {
        const portraits = visible.slice(i, i + 3);
        const count = portraits.length === 3 && portraits.every(tile =>
          parseFloat(tile.style.getPropertyValue('--card-ratio')) < 1
        ) ? 3 : 2;
        const chunk = visible.slice(i, i + count);
        i += chunk.length;
        const row = document.createElement('div');
        const isPortraitPair = chunk.length === 2 && chunk.every(tile =>
          parseFloat(tile.style.getPropertyValue('--card-ratio')) < 1
        );
        row.className = 'work-row' + (chunk.length === 1 ? ' is-single' : isPortraitPair ? ' is-portrait-pair' : '');
        chunk.forEach(tile => {
          tile.hidden = false;
          row.appendChild(tile);
          placed.add(tile);
        });
        fragment.appendChild(row);
        newRows.push(row);
      }
    }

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

    if (animate && gsap && !reduced.matches && newRows.length) {
      gsap.fromTo(
        newRows,
        { autoAlpha: 0, y: 18 },
        {
          autoAlpha: 1,
          y: 0,
          duration: 0.48,
          stagger: 0.06,
          ease: 'power3.out',
          clearProps: 'transform,opacity,visibility'
        }
      );
    }

    return placed.size;
  }

  function filterWorks(category, updateURL = false, animate = false) {
    if (!workGrid) return;
    const allowed = filterButtons.map(button => button.dataset.filter);
    const chosen = allowed.includes(category) ? category : 'all';
    const count = renderWorkRows(chosen, animate);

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
    filterButtons.forEach(btn => btn.addEventListener('click', () => filterWorks(btn.dataset.filter, true, true)));
    window.addEventListener('popstate', () => {
      filterWorks(new URLSearchParams(location.search).get('category') || 'all', false, true);
    });

    // Save active category & scroll position when opening a project
    allTiles.forEach(tile => {
      const link = $('a', tile);
      link?.addEventListener('click', () => {
        try {
          const activeCat = filterButtons.find(b => b.classList.contains('is-active'))?.dataset.filter || 'all';
          window.sessionStorage.setItem('matrix-works-return', JSON.stringify({
            lang: language,
            category: activeCat,
            scrollY: Math.round(window.scrollY),
            projectId: tile.dataset.projectId || '',
            restore: false
          }));
        } catch {}
      });
    });

    let initialCategory = new URLSearchParams(location.search).get('category') || 'all';
    let pendingScrollY = null;
    try {
      const savedRaw = window.sessionStorage.getItem('matrix-works-return');
      if (savedRaw) {
        const saved = JSON.parse(savedRaw);
        if (saved && saved.restore) {
          if (initialCategory === 'all' && saved.category && saved.category !== 'all') {
            initialCategory = saved.category;
            const url = new URL(window.location.href);
            url.searchParams.set('category', initialCategory);
            window.history.replaceState({}, '', url);
          }
          if (typeof saved.scrollY === 'number' && saved.scrollY > 0) {
            pendingScrollY = saved.scrollY;
          }
          saved.restore = false;
          window.sessionStorage.setItem('matrix-works-return', JSON.stringify(saved));
        }
      }
    } catch {}

    if (initialCategory !== 'all') filterWorks(initialCategory, false, false);
    if (pendingScrollY !== null) {
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: pendingScrollY, behavior: 'auto' });
      });
    }
  }

  // Project Detail Back Link — mark return state so Works restores category & scroll position
  const backLink = $('.back-link');
  backLink?.addEventListener('click', () => {
    try {
      const savedRaw = window.sessionStorage.getItem('matrix-works-return');
      if (savedRaw) {
        const saved = JSON.parse(savedRaw);
        if (saved && typeof saved === 'object') {
          saved.restore = true;
          window.sessionStorage.setItem('matrix-works-return', JSON.stringify(saved));
        }
      }
    } catch {}
  });

  // 5. Canonical Gallery Data + Unified Lightbox (shared by both 3D Deck & Full Grid!)
  const lightbox = $('#lightbox');
  let galleryItems = [];
  try {
    const raw = $('#gallery-data')?.textContent;
    if (raw) galleryItems = JSON.parse(raw);
  } catch {
    galleryItems = [];
  }

  let galleryIndex = 0;
  let touchX;
  let touchY;

  function preloadLightbox(idx) {
    if (!galleryItems.length) return;
    const item = galleryItems[(idx + galleryItems.length) % galleryItems.length];
    if (!item?.src) return;
    const img = new Image();
    img.src = item.src;
  }

  function showGallery(index) {
    if (!galleryItems.length) return;
    galleryIndex = (index + galleryItems.length) % galleryItems.length;
    const item = galleryItems[galleryIndex];
    const image = $('#lightbox-image');
    if (image) {
      image.classList.add('is-switching');
      const reveal = () => image.classList.remove('is-switching');
      image.onload = reveal;
      image.onerror = reveal;
      image.src = item.src;
      image.alt = item.caption || '';
      if (image.complete) reveal();
    }
    const capEl = $('#lightbox-caption');
    if (capEl) capEl.textContent = item.caption || '';
    const countEl = $('#lightbox-count');
    if (countEl) {
      countEl.textContent = `${String(galleryIndex + 1).padStart(2, '0')} / ${String(galleryItems.length).padStart(2, '0')}`;
    }
    const bar = $('#lightbox-progress-bar');
    if (bar) {
      bar.style.transform = `scaleX(${(galleryIndex + 1) / galleryItems.length})`;
    }
    preloadLightbox(galleryIndex + 1);
    preloadLightbox(galleryIndex - 1);
  }

  function openLightboxAt(index, trigger) {
    if (!lightbox || !galleryItems.length) return;
    showGallery(index);
    openDialog(lightbox, trigger);
  }

  $$('[data-lightbox-index]').forEach(link => {
    link.addEventListener('click', event => {
      if (!lightbox) return;
      event.preventDefault();
      const idx = Number(link.dataset.lightboxIndex) || 0;
      openLightboxAt(idx, link);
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

  // 6. 3D Spatial Exhibition Deck Controller (Project Detail Pages)
  let deckController = null;
  const deckRoot = $('[data-exhibition-deck]');

  if (deckRoot && galleryItems.length) {
    const viewport = $('[data-deck-viewport]', deckRoot);
    const slides = $$('[data-deck-slide]', deckRoot);
    const thumbs = $$('[data-filmstrip-thumb]', deckRoot);
    const filmstrip = $('[data-deck-filmstrip]', deckRoot);
    const counterEl = $('[data-deck-counter]', deckRoot);
    const kindEl = $('[data-deck-kind]', deckRoot);
    const posFill = $('[data-deck-pos-fill]', deckRoot);
    const autoFill = $('[data-deck-autoplay-fill]', deckRoot);
    const prevBtn = $('[data-deck-prev]', deckRoot);
    const nextBtn = $('[data-deck-next]', deckRoot);
    const autoBtn = $('[data-deck-autoplay]');
    const zoomBtn = $('[data-deck-zoom]');
    const toolbar = $('[data-showcase-toolbar]');
    const modeButtons = $$('[data-showcase-mode]');
    const deckPanel = $('[data-deck-panel]');
    const gridPanel = $('[data-grid-panel]');

    const total = slides.length;
    let active = 0;
    let activeMode = 'deck';
    let tourEnabled = false;
    let tourTween = null;
    let isDragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragStartTime = 0;
    let dragDx = 0;
    let dragLockedAxis = null;
    let wheelCooldown = 0;
    const TOUR_DURATION = 4.6;

    const lastDelta = new Float32Array(total);
    let initialized = false;

    function signedDelta(index, center) {
      let d = index - center;
      const half = total / 2;
      if (d > half) d -= total;
      if (d < -half) d += total;
      return d;
    }

    function slidePose(d) {
      const absD = Math.abs(d);
      const vpWidth = viewport?.clientWidth || window.innerWidth;
      const isCompact = window.innerWidth <= 700;
      const stepPx = Math.round(vpWidth * (isCompact ? 0.78 : 0.44));
      const x = Math.round(d * stepPx);
      const z = Math.round(-Math.min(absD, 2.5) * (isCompact ? 90 : 150));
      const rotY = Math.max(-26, Math.min(26, -d * (isCompact ? 12 : 18)));
      const scale = Math.max(0.66, 1 - absD * 0.145);
      const opacity = absD <= 0.15 ? 1
        : absD <= 1.25 ? Math.max(0.32, 1 - absD * 0.50)
          : absD <= 2.15 ? Math.max(0.08, 0.36 - (absD - 1) * 0.24)
            : 0;
      const zIndex = Math.round(30 - absD * 8);
      return { x, z, rotY, scale, opacity, zIndex, visible: absD <= 2.15 };
    }

    function layoutDeck(dragFraction = 0, immediate = false) {
      const baseDur = immediate || reduced.matches ? 0 : 0.65;
      slides.forEach((slide, idx) => {
        const d = signedDelta(idx, active) + dragFraction;
        const wrappedJump = initialized && Math.abs(d - lastDelta[idx]) > 2.2;
        lastDelta[idx] = d;

        const pose = slidePose(d);
        const isCurrent = idx === active && Math.abs(dragFraction) < 0.2;
        slide.classList.toggle('is-active', isCurrent);
        slide.classList.toggle('is-visible', pose.visible);
        slide.style.zIndex = String(pose.zIndex);
        slide.setAttribute('aria-hidden', String(!isCurrent));

        if (gsap) {
          const props = {
            transformPerspective: 1500,
            x: pose.x,
            y: 0,
            z: pose.z,
            rotationY: pose.rotY,
            scale: pose.scale,
            opacity: pose.opacity,
            force3D: true,
            overwrite: 'auto'
          };
          if (baseDur === 0 || wrappedJump) {
            gsap.set(slide, props);
          } else {
            gsap.to(slide, { ...props, duration: baseDur, ease: 'power3.out' });
          }
        } else {
          slide.style.transform = `perspective(1500px) translate3d(${pose.x}px, 0, ${pose.z}px) rotateY(${pose.rotY}deg) scale(${pose.scale})`;
          slide.style.opacity = String(pose.opacity);
        }
      });
      initialized = true;
    }

    function syncFilmstrip(instant = false) {
      thumbs.forEach((thumb, idx) => {
        const current = idx === active;
        thumb.classList.toggle('is-active', current);
        thumb.setAttribute('aria-current', current ? 'true' : 'false');
      });
      const activeThumb = thumbs[active];
      if (filmstrip && activeThumb) {
        const targetLeft = activeThumb.offsetLeft - (filmstrip.clientWidth - activeThumb.clientWidth) / 2;
        filmstrip.scrollTo({
          left: Math.max(0, targetLeft),
          behavior: instant || reduced.matches ? 'auto' : 'smooth'
        });
      }
    }

    function hydrateImage(img, eager = true) {
      if (!img || !img.dataset.src) return;
      const onReady = () => img.classList.remove('is-deferred');
      img.addEventListener('load', onReady, { once: true });
      img.addEventListener('error', onReady, { once: true });
      if (img.dataset.sizes) img.sizes = img.dataset.sizes;
      if (img.dataset.srcset) img.srcset = img.dataset.srcset;
      img.loading = eager ? 'eager' : 'lazy';
      img.src = img.dataset.src;
      delete img.dataset.src;
      delete img.dataset.srcset;
      delete img.dataset.sizes;
      if (img.complete && img.naturalWidth > 0) onReady();
    }

    function hydrateDeckAround(centerIndex) {
      [-2, -1, 0, 1, 2].forEach(offset => {
        const idx = ((centerIndex + offset) % total + total) % total;
        const img = $('img', slides[idx]);
        if (img && img.dataset.src) hydrateImage(img, Math.abs(offset) <= 1);
      });
    }

    let gridHydrated = false;
    function hydrateGrid() {
      if (gridHydrated || !gridPanel) return;
      gridHydrated = true;
      $$('img[data-src]', gridPanel).forEach((img, idx) => {
        hydrateImage(img, idx < 3);
      });
    }

    function syncMeta() {
      if (counterEl) {
        counterEl.innerHTML = `${String(active + 1).padStart(2, '0')} <span>/ ${String(total).padStart(2, '0')}</span>`;
      }
      if (kindEl) {
        kindEl.textContent = galleryItems[active]?.kindLabel || '';
      }
      if (posFill) {
        posFill.style.transform = `scaleX(${(active + 1) / total})`;
      }
      hydrateDeckAround(active);
    }

    function triggerArriveSheen() {
      if (reduced.matches) return;
      slides.forEach(s => s.classList.remove('is-arriving'));
      const current = slides[active];
      if (!current) return;
      void current.offsetWidth;
      current.classList.add('is-arriving');
    }

    function goTo(index, { immediate = false, resetTour = true } = {}) {
      active = ((index % total) + total) % total;
      layoutDeck(0, immediate);
      syncMeta();
      syncFilmstrip(immediate);
      if (!immediate) triggerArriveSheen();
      if (resetTour && tourEnabled) startTourCycle();
    }

    function stopTourCycle() {
      tourTween?.kill();
      tourTween = null;
      if (autoFill) {
        if (gsap) gsap.set(autoFill, { scaleX: 0 });
        else autoFill.style.transform = 'scaleX(0)';
      }
    }

    function startTourCycle() {
      stopTourCycle();
      if (!tourEnabled || activeMode !== 'deck' || pageBlocked() || reduced.matches) return;
      if (gsap && autoFill) {
        tourTween = gsap.fromTo(
          autoFill,
          { scaleX: 0 },
          {
            scaleX: 1,
            duration: TOUR_DURATION,
            ease: 'none',
            onComplete: () => {
              if (tourEnabled && activeMode === 'deck' && !pageBlocked()) {
                goTo(active + 1, { resetTour: true });
              }
            }
          }
        );
      } else {
        const id = window.setTimeout(() => {
          if (tourEnabled && activeMode === 'deck' && !pageBlocked()) {
            goTo(active + 1, { resetTour: true });
          }
        }, TOUR_DURATION * 1000);
        tourTween = { kill: () => window.clearTimeout(id) };
      }
    }

    function setTourEnabled(on) {
      tourEnabled = on && !reduced.matches;
      if (autoBtn) {
        autoBtn.setAttribute('aria-pressed', String(tourEnabled));
        const label = $('[data-autotour-label]', autoBtn);
        if (label) label.textContent = tourEnabled ? ui.autotour_stop : ui.autotour_start;
      }
      if (tourEnabled) startTourCycle();
      else stopTourCycle();
    }

    prevBtn?.addEventListener('click', () => goTo(active - 1));
    nextBtn?.addEventListener('click', () => goTo(active + 1));
    autoBtn?.addEventListener('click', () => setTourEnabled(!tourEnabled));
    zoomBtn?.addEventListener('click', () => openLightboxAt(active, zoomBtn));

    thumbs.forEach((thumb, idx) => {
      thumb.addEventListener('click', () => goTo(idx));
    });

    // Click or Enter/Space active plate -> Lightbox; side peeking plate -> flip to it
    slides.forEach((slide, idx) => {
      const plate = $('.deck-plate', slide);
      const activate = () => {
        if (Math.abs(dragDx) > 8) return;
        if (idx === active) openLightboxAt(active, plate);
        else goTo(idx);
      };
      plate?.addEventListener('click', activate);
      plate?.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          activate();
        }
      });
    });

    // Real-time 3D Pointer Drag / Swipe on the Exhibition Stage
    if (viewport) {
      viewport.addEventListener('pointerdown', event => {
        if (event.button !== 0 && event.pointerType === 'mouse') return;
        if (event.target.closest('button')) return;
        isDragging = true;
        dragStartX = event.clientX;
        dragStartY = event.clientY;
        dragStartTime = performance.now();
        dragDx = 0;
        dragLockedAxis = null;
        viewport.classList.add('is-dragging');
        // Defer setPointerCapture until actual horizontal drag begins so desktop clicks hit .deck-plate!
        stopTourCycle();
      });

      viewport.addEventListener('pointermove', event => {
        if (!isDragging) return;
        const dx = event.clientX - dragStartX;
        const dy = event.clientY - dragStartY;
        if (!dragLockedAxis) {
          if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
            dragLockedAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
          } else {
            return;
          }
        }
        if (dragLockedAxis !== 'x') return;
        if (!viewport.hasPointerCapture?.(event.pointerId)) {
          viewport.setPointerCapture?.(event.pointerId);
        }
        dragDx = dx;
        const dragFraction = Math.max(-1.15, Math.min(1.15, dx / (viewport.clientWidth * 0.44)));
        layoutDeck(dragFraction, true);
      });

      const endDrag = () => {
        if (!isDragging) return;
        isDragging = false;
        viewport.classList.remove('is-dragging');
        const elapsed = Math.max(1, performance.now() - dragStartTime);
        const velocity = dragDx / elapsed;
        const threshold = Math.min(72, viewport.clientWidth * 0.12);
        if (dragLockedAxis === 'x' && (Math.abs(dragDx) > threshold || Math.abs(velocity) > 0.35)) {
          goTo(active + (dragDx < 0 ? 1 : -1));
        } else {
          layoutDeck(0, false);
          if (tourEnabled) startTourCycle();
        }
        window.setTimeout(() => { dragDx = 0; }, 40);
      };

      viewport.addEventListener('pointerup', endDrag);
      viewport.addEventListener('pointercancel', endDrag);

      // Gentle horizontal trackpad swipe turns one plate
      viewport.addEventListener('wheel', event => {
        if (Math.abs(event.deltaX) > Math.abs(event.deltaY) * 1.4 && Math.abs(event.deltaX) > 18) {
          event.preventDefault();
          const now = performance.now();
          if (now < wheelCooldown) return;
          wheelCooldown = now + 420;
          goTo(active + (event.deltaX > 0 ? 1 : -1));
        }
      }, { passive: false });

      // Pause auto-tour gently while cursor hovers the stage
      viewport.addEventListener('pointerenter', () => { if (tourEnabled) stopTourCycle(); });
      viewport.addEventListener('pointerleave', () => { if (tourEnabled && !isDragging) startTourCycle(); });
    }

    // Keyboard ← / → when in Deck mode
    document.addEventListener('keydown', event => {
      if (activeMode !== 'deck' || pageBlocked()) return;
      if (event.target.closest('input, textarea, select')) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goTo(active - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        goTo(active + 1);
      }
    });

    // Mode Switcher: Exhibition Deck <-> Full Monograph Grid
    function setMode(mode) {
      if (mode === activeMode) return;
      activeMode = mode;
      if (toolbar) toolbar.dataset.activeMode = mode;
      modeButtons.forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.showcaseMode === mode));
      });
      const isDeck = mode === 'deck';
      if (deckPanel) deckPanel.hidden = !isDeck;
      if (gridPanel) gridPanel.hidden = isDeck;

      if (isDeck) {
        layoutDeck(0, true);
        syncFilmstrip(true);
        if (tourEnabled) startTourCycle();
      } else {
        stopTourCycle();
        hydrateGrid();
        if (gsap && !reduced.matches && gridPanel) {
          const rows = $$('.lead-plate-wrap, .gallery-row', gridPanel);
          gsap.fromTo(
            rows,
            { autoAlpha: 0, y: 20 },
            {
              autoAlpha: 1,
              y: 0,
              duration: 0.52,
              stagger: 0.045,
              ease: 'power3.out',
              clearProps: 'transform,opacity,visibility'
            }
          );
        }
      }
      ScrollTrigger?.refresh();
    }

    modeButtons.forEach(btn => {
      btn.addEventListener('click', () => setMode(btn.dataset.showcaseMode));
    });

    window.addEventListener('resize', () => {
      if (activeMode === 'deck') layoutDeck(0, true);
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopTourCycle();
      else if (tourEnabled && activeMode === 'deck' && !pageBlocked()) startTourCycle();
    });

    deckController = {
      pauseTourTemporary: () => stopTourCycle(),
      resumeTourIfEnabled: () => { if (tourEnabled && activeMode === 'deck') startTourCycle(); },
      syncFromLightbox: idx => {
        if (typeof idx === 'number' && idx !== active) {
          goTo(idx, { immediate: true, resetTour: false });
        }
      },
      state: () => ({ active, total, activeMode, tourEnabled })
    };

    // Initialize deck at photo 01
    goTo(0, { immediate: true, resetTour: false });
  }

  // 7. Homepage Feature Film Controller (muted autoplay loop, respectful pause/resume)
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

  // 8. Studio Page Scroll-Spy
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

  // 9. Homepage Entrance Choreography & Scroll Reveals (Motion-Safe, Crisp Editorial Motion)
  if (gsap && !reduced.matches) {
    if (document.body.dataset.page === 'home') {
      const homeParts = $$('.entry-eyebrow, .hero-clause, .entry-intro, .featured-plate-caption, .entry-navigation');
      if (homeParts.length) {
        gsap.from(homeParts, {
          y: 12,
          opacity: 0.82,
          duration: 0.45,
          stagger: 0.04,
          ease: 'power2.out',
          clearProps: 'transform,opacity'
        });
      }
    }

    if (ScrollTrigger && desktop.matches) {
      $$('[data-reveal]').forEach(el => {
        if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;
        gsap.fromTo(
          el,
          { autoAlpha: 0, y: 22 },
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
  }

  Object.defineProperty(window, 'matrixV8', {
    value: Object.freeze({
      status: () => Object.freeze({
        language,
        gsap: !!gsap,
        deck: deckController?.state() || null,
        openDialog: $('dialog[open]')?.id || null
      })
    }),
    writable: false,
    configurable: false
  });
})();
