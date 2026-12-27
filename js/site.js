/* Vava Effects: front-end behaviour. Plain JavaScript, no libraries. */
(function () {
  'use strict';
  var doc = document, root = doc.documentElement;
  root.classList.add('js');

  /* theme toggle */
  var tbtn = doc.querySelector('[data-theme-toggle]');
  function currentTheme() {
    var t = root.getAttribute('data-theme');
    if (t) return t;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  if (tbtn) tbtn.addEventListener('click', function () {
    var n = currentTheme() === 'light' ? 'dark' : 'light';
    root.setAttribute('data-theme', n);
    try { localStorage.setItem('vava-theme', n); } catch (e) {}
    var m = doc.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', n === 'light' ? '#F7F2E8' : '#0C1623');
  });

  /* mobile menu */
  var burger = doc.querySelector('.burger'), nav = doc.getElementById('nav');
  function closeMenu() { if (!burger) return; nav.classList.remove('open'); burger.setAttribute('aria-expanded', 'false'); burger.setAttribute('aria-label', 'Open menu'); }
  if (burger && nav) {
    burger.addEventListener('click', function () {
      var o = nav.classList.toggle('open');
      burger.setAttribute('aria-expanded', o ? 'true' : 'false');
      burger.setAttribute('aria-label', o ? 'Close menu' : 'Open menu');
    });
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });
    nav.addEventListener('click', function (e) { if (e.target.tagName === 'A') closeMenu(); });
  }

  /* reveal on scroll */
  function initReveal() {
    var els = doc.querySelectorAll('.sec .sec-head, .tile, .posters li, .credit-posters li, .cert-grid li, .testi li, .steps li, .svc li, .statement, .quote-feature, .video-card');
    if (!('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    els.forEach(function (el) { el.classList.add('reveal'); io.observe(el); });
    // safety: never leave anything hidden
    setTimeout(function () { els.forEach(function (el) { el.classList.add('in'); }); }, 2500);
  }

  /* work filters */
  function initFilters() {
    var chips = doc.querySelectorAll('[data-filter]'), grid = doc.querySelector('[data-grid]');
    if (!chips.length || !grid) return;
    var status = doc.querySelector('[data-filter-status]');
    function apply(f, push) {
      var shown = 0;
      grid.querySelectorAll('.tile').forEach(function (t) {
        var ok = f === 'all' || t.getAttribute('data-cat') === f;
        t.hidden = !ok; if (ok) shown++;
      });
      chips.forEach(function (c) { c.setAttribute('aria-pressed', c.getAttribute('data-filter') === f ? 'true' : 'false'); });
      if (status) status.textContent = 'Showing ' + shown + ' photo' + (shown === 1 ? '' : 's');
      if (push) { try { history.replaceState(null, '', f === 'all' ? location.pathname : '#' + f); } catch (e) {} }
    }
    chips.forEach(function (c) { c.addEventListener('click', function () { apply(c.getAttribute('data-filter'), true); }); });
    var h = decodeURIComponent((location.hash || '').slice(1));
    if (h && Array.prototype.some.call(chips, function (c) { return c.getAttribute('data-filter') === h; })) apply(h, false);
  }

  /* lightbox */
  function initLightbox() {
    var box, img, cap, count, idx = 0, list = [], lastFocus;
    function build() {
      box = doc.createElement('div'); box.className = 'lb'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Image viewer');
      box.innerHTML = '<div class="lb-top"><span class="lb-count"></span><button class="lb-btn lb-close" type="button" aria-label="Close">&times;</button></div>' +
        '<div class="lb-stage"><button class="lb-btn lb-prev" type="button" aria-label="Previous image">&#8249;</button><img alt=""><button class="lb-btn lb-next" type="button" aria-label="Next image">&#8250;</button></div>' +
        '<div class="lb-bot"><span class="lb-cap"></span></div>';
      doc.body.appendChild(box);
      img = box.querySelector('img'); cap = box.querySelector('.lb-cap'); count = box.querySelector('.lb-count');
      box.querySelector('.lb-close').addEventListener('click', close);
      box.querySelector('.lb-prev').addEventListener('click', function () { go(-1); });
      box.querySelector('.lb-next').addEventListener('click', function () { go(1); });
      box.addEventListener('click', function (e) { if (e.target === box || e.target.className === 'lb-stage') close(); });
      var sx = null;
      box.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; }, { passive: true });
      box.addEventListener('touchend', function (e) { if (sx === null) return; var dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); sx = null; });
    }
    function show() {
      var a = list[idx], im = a.querySelector('img');
      img.src = a.getAttribute('href'); img.alt = im ? im.alt : '';
      cap.textContent = a.getAttribute('data-caption') || '';
      count.textContent = 'Frame ' + String(idx + 1).padStart(2, '0') + ' / ' + String(list.length).padStart(2, '0');
    }
    function go(d) { idx = (idx + d + list.length) % list.length; show(); }
    function open(a) {
      if (!box) build();
      list = Array.prototype.filter.call(doc.querySelectorAll('[data-lightbox]'), function (x) { return !x.closest('[hidden]'); });
      idx = Math.max(0, list.indexOf(a));
      lastFocus = doc.activeElement; show(); box.classList.add('open'); doc.body.style.overflow = 'hidden';
      box.querySelector('.lb-close').focus();
    }
    function close() { box.classList.remove('open'); doc.body.style.overflow = ''; if (lastFocus) lastFocus.focus(); }
    doc.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('[data-lightbox]');
      if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); open(a); }
    });
    doc.addEventListener('keydown', function (e) {
      if (!box || !box.classList.contains('open')) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'Tab') {
        var f = box.querySelectorAll('button'), first = f[0], last = f[f.length - 1];
        if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
  }

  /* contact form: opens WhatsApp with the message filled in */
  function initForm() {
    var f = doc.querySelector('.wa-form'); if (!f) return;
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var hint = f.querySelector('.form-hint'), name = f.name.value.trim();
      if (!name) { hint.className = 'form-hint err'; hint.textContent = 'Please type your name first.'; f.name.focus(); return; }
      var text = 'Hello Vava Effects, my name is ' + name + '. I am interested in: ' + f.project.value + '.' +
        (f.message.value.trim() ? '\n\n' + f.message.value.trim() : '');
      var url = 'https://wa.me/' + f.getAttribute('data-wa') + '?text=' + encodeURIComponent(text);
      hint.className = 'form-hint'; hint.innerHTML = '';
      var a = doc.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Tap here if WhatsApp did not open';
      hint.appendChild(a);
      var w = null; try { w = window.open(url, '_blank', 'noopener'); } catch (x) {}
    });
  }

  /* if the admin saved newer data than this page was built from, re-render */
  function hydrate() {
    if (!window.VavaRender || !window.fetch || location.protocol === 'file:') return Promise.resolve(false);
    var key = doc.body.getAttribute('data-page'), v = root.getAttribute('data-v');
    return fetch('data/site.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (!d || !d.updated || d.updated === v) return false;
      var html = VavaRender.renderDocument(key, d), m = html.match(/<main id="main">([\s\S]*?)<\/main>/);
      if (!m) return false;
      doc.getElementById('main').innerHTML = m[1];
      root.setAttribute('data-v', d.updated);
      return true;
    }).catch(function () { return false; });
  }

  function start() { initFilters(); initForm(); initReveal(); }
  initLightbox();
  hydrate().then(start);
})();
