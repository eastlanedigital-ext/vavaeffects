/* Vava Effects admin. Talks only to api.github.com (see the CSP in index.html).
   Flow: connect -> read data/site.json -> edit -> rebuild all pages in the browser -> ONE commit. */
(function () {
  'use strict';
  var R = window.VavaRender, API = 'https://api.github.com', KEY = 'vava-admin';
  var cfg = null, data = null, origJson = '', tab = 'site';
  var pending = {};      // path -> {b64}  files waiting to be uploaded on the next Save
  var previews = {};     // path -> blob URL, so pictures show before they are published
  var existingUploads = []; // files already in assets/uploads on GitHub
  var dirty = false;

  /* ---------- tiny helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'class') n.className = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== false && attrs[k] != null) n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function slug(s) { return String(s || '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 40) || 'item'; }
  function rnd() { return Math.random().toString(36).slice(2, 6); }
  function say(id, text, cls) { var n = $(id); n.textContent = text; n.className = 'msg' + (id === 'saveMsg' ? ' bar-msg' : '') + (cls ? ' ' + cls : ''); }
  function store(obj, remember) {
    try { sessionStorage.setItem(KEY, JSON.stringify(obj)); if (remember) localStorage.setItem(KEY, JSON.stringify(obj)); } catch (e) {}
  }
  function loadStored() {
    try { return JSON.parse(sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }
  function forget() { try { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); } catch (e) {} }
  function enc(s) { var b = new TextEncoder().encode(s), o = ''; for (var i = 0; i < b.length; i += 8192) o += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(o); }
  function dec(b64) { var s = atob(String(b64).replace(/\s/g, '')), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return new TextDecoder().decode(a); }
  function bufB64(buf) { var b = new Uint8Array(buf), o = ''; for (var i = 0; i < b.length; i += 8192) o += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(o); }
  function markDirty() { dirty = true; $('btnSave').disabled = false; var d = $('dirty'); d.textContent = 'You have unsaved changes'; d.className = 'dirty on'; }
  function markClean() { dirty = false; $('btnSave').disabled = true; var d = $('dirty'); d.textContent = 'All changes are published'; d.className = 'dirty'; }
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------- GitHub API ---------- */
  function gh(method, path, body) {
    return fetch(API + path, {
      method: method,
      headers: { Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
        if (!r.ok) { var err = new Error((j && j.message) || ('HTTP ' + r.status)); err.status = r.status; throw err; }
        return j;
      });
    });
  }
  function friendly(e) {
    if (e.status === 401) return 'GitHub did not accept the token. It may be mistyped, expired or deleted. Please make a new one.';
    if (e.status === 403) return 'The token is not allowed to do this. Check that "Contents" is set to "Read and write" for this repository.';
    if (e.status === 404) return 'Repository, branch or file not found. Check the username, repository name and branch, and that the token was made for this repository.';
    if (e.status === 409 || e.status === 422) return 'GitHub says the website changed while you were editing. Reload this page and try again. (' + e.message + ')';
    if (e instanceof TypeError) return 'Could not reach GitHub. Please check your internet connection and try again.';
    return e.message || 'Something went wrong.';
  }
  var rp = function () { return '/repos/' + encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo); };

  function connect(c, remember) {
    cfg = c; say('connectMsg', 'Connecting...', '');
    return gh('GET', rp() + '/contents/data/site.json?ref=' + encodeURIComponent(cfg.branch)).then(function (f) {
      data = JSON.parse(dec(f.content)); origJson = JSON.stringify(data);
      return gh('GET', rp() + '/git/ref/heads/' + encodeURIComponent(cfg.branch));
    }).then(function (ref) { return gh('GET', rp() + '/git/commits/' + ref.object.sha); })
      .then(function (cm) { return gh('GET', rp() + '/git/trees/' + cm.tree.sha + '?recursive=1'); })
      .then(function (tr) {
        existingUploads = (tr.tree || []).filter(function (t) { return t.type === 'blob' && t.path.indexOf('assets/uploads/') === 0 && !/\.gitkeep$/.test(t.path); }).map(function (t) { return t.path; });
        store(c, remember);
        $('connect').hidden = true; $('editor').hidden = false; $('btnLogout').hidden = false;
        buildTabs(); showTab(tab); markClean(); say('connectMsg', '');
      }).catch(function (e) { cfg = null; forget(); say('connectMsg', friendly(e), 'err'); $('connect').hidden = false; });
  }

  /* ---------- schema ---------- */
  var IMG = function (k, l, o) { o = o || {}; return { k: k, l: l, t: 'image', optional: o.optional, hint: o.hint, plain: o.plain }; };
  var T = function (k, l, o) { o = o || {}; return Object.assign({ k: k, l: l, t: 'text' }, o); };
  var A = function (k, l, o) { return Object.assign({ k: k, l: l, t: 'area' }, o || {}); };
  var seoFields = function (withH1) {
    var f = [T('title', 'Page title (shown in Google)', { max: 60, hint: 'Aim for under 60 characters. Make it different on every page.' }),
      A('description', 'Short description (shown under the title in Google)', { max: 160, hint: 'One or two sentences, about 120 to 160 characters.' })];
    if (withH1) f.push(T('h1', 'Big heading at the top of the page'), A('intro', 'Intro text under the heading'));
    return f;
  };
  var SCHEMA = {
    site: { label: 'Website and address', fields: [
      { t: 'note', text: 'The website address is used for Google, the sitemap and share previews. After you turn on GitHub Pages, paste the real address here (it looks like https://yourname.github.io/your-repository) and press Save.' },
      T('site.url', 'Website address', { hint: 'Starts with https:// and has no slash at the end.', url: true }),
      T('site.name', 'Brand name'), T('site.person', 'Person name'), T('site.tagline', 'Tagline'),
      A('site.description', 'About the site, in one or two sentences (used when sharing)', { max: 200 }),
      T('affiliation', 'Professional membership'),
      IMG('site.ogImage', 'Picture shown when the link is shared on WhatsApp or Facebook', { plain: true, hint: 'Best size: 1200 by 630 pixels.' }),
      T('site.ogImageAlt', 'Describe that share picture')
    ] },
    seo: { label: 'Pages and Google text', fields: [
      { t: 'note', text: 'This is what Google shows for each page. Every page needs its own title and description.' },
      { k: 'pages.home', l: 'Home page', t: 'obj', fields: seoFields(false) },
      { k: 'pages.about', l: 'About page', t: 'obj', fields: seoFields(true) },
      { k: 'pages.work', l: 'Work page', t: 'obj', fields: seoFields(true) },
      { k: 'pages.videos', l: 'Videos page', t: 'obj', fields: seoFields(true) },
      { k: 'pages.services', l: 'Services and credits page', t: 'obj', fields: seoFields(true) },
      { k: 'pages.recognition', l: 'Recognition page', t: 'obj', fields: seoFields(true) },
      { k: 'pages.contact', l: 'Contact page', t: 'obj', fields: seoFields(true) }
    ] },
    home: { label: 'Home page', fields: [
      T('home.kicker', 'Small line above the heading'), T('home.h1', 'Main heading'), A('home.text', 'Intro text'),
      T('home.ctaPrimary', 'First button text'), T('home.ctaSecondary', 'Second button text'),
      IMG('home.heroImage', 'Big picture at the top'), T('home.heroCaption', 'Caption under the big picture'),
      { k: 'home.trust', l: 'Three short facts under the buttons', t: 'strs' },
      { k: 'home.marquee', l: 'Moving banner words', t: 'strs' },
      T('home.featuredHeading', 'Heading above the featured work'),
      { k: 'home.featuredWork', l: 'Featured work on the home page', t: 'ids', hint: 'Pick photos from your Work list. The first one is shown biggest.' },
      T('home.ctaTitle', 'Bottom banner heading'), A('home.ctaText', 'Bottom banner text')
    ] },
    about: { label: 'About', fields: [
      { k: 'about.paragraphs', l: 'About text (one box per paragraph)', t: 'strs', area: true },
      T('about.statementTitle', 'Heading for her own words'),
      { k: 'about.statement', l: 'Her own words (one box per paragraph)', t: 'strs', area: true },
      { k: 'about.facts', l: 'Quick facts', t: 'list', title: 'label', fields: [T('label', 'Label'), T('value', 'Value')], make: function () { return { label: '', value: '' }; } },
      IMG('about.portrait', 'Main portrait'), IMG('about.portrait2', 'Second portrait')
    ] },
    work: { label: 'Work (photos)', fields: [
      { k: 'work.categories', l: 'Categories (used for the filter buttons)', t: 'list', title: 'label', fields: [T('label', 'Category name')], make: function () { return { id: '', label: '' }; } },
      { k: 'work.items', l: 'Photos', t: 'list', title: 'title', thumb: 'image', fields: [
        T('title', 'Title'), { k: 'category', l: 'Category', t: 'select', from: 'work.categories' }, A('caption', 'Caption'),
        IMG('image', 'Photo', { hint: 'Large photos are shrunk automatically.' })
      ], make: function () { return { id: '', category: ((data.work.categories || [])[0] || {}).id || '', title: '', caption: '', image: { src: '', alt: '', w: 0, h: 0 } }; } }
    ] },
    videos: { label: 'Videos', fields: [
      { t: 'note', text: 'The Videos page and its menu link only appear when there is at least one video. Tip: put videos on YouTube and paste the link. Uploaded video files make the website slow and GitHub limits their size.' },
      { k: 'videos', l: 'Videos', t: 'list', title: 'title', fields: [
        T('title', 'Title'), { k: 'kind', l: 'Where is the video?', t: 'select', opts: [['youtube', 'YouTube link'], ['file', 'Upload a video file'], ['link', 'Other website link']] },
        { k: 'url', l: 'Video link or file', t: 'video' }, A('description', 'Short description'),
        T('date', 'Date uploaded (year-month-day, optional)', { hint: 'For example 2026-05-01. Helps Google show the video.' }), IMG('poster', 'Cover picture (optional)', { optional: true })
      ], make: function () { return { title: '', kind: 'youtube', url: '', description: '', date: '' }; } }
    ] },
    services: { label: 'Services and process', fields: [
      { k: 'services', l: 'Services', t: 'list', title: 'title', fields: [T('title', 'Service name'), A('text', 'Description')], make: function () { return { title: '', text: '' }; } },
      { k: 'process', l: 'How she works (steps)', t: 'list', title: 'title', fields: [T('title', 'Step name'), A('text', 'Description')], make: function () { return { title: '', text: '' }; } }
    ] },
    credits: { label: 'Credits', fields: [
      { k: 'credits', l: 'Productions and credits', t: 'list', title: 'title', thumb: 'poster', fields: [
        T('title', 'Title of the production'), T('by', 'Made by / client'), T('role', 'Her role (leave empty if unsure)'),
        IMG('poster', 'Poster (optional)', { optional: true })
      ], make: function () { return { id: '', title: '', by: '', role: '' }; } }
    ] },
    recognition: { label: 'Awards and feedback', fields: [
      { t: 'note', text: 'Only add real awards. If the list of awards is empty, the Awards section is hidden.' },
      { k: 'recognition.awards', l: 'Awards', t: 'list', title: 'title', thumb: 'image', fields: [T('title', 'Award name'), T('issuer', 'Given by'), T('date', 'Date'), IMG('image', 'Picture of the award')], make: function () { return { id: '', title: '', issuer: '', date: '', image: { src: '', alt: '', w: 0, h: 0 } }; } },
      { k: 'recognition.certificates', l: 'Certificates', t: 'list', title: 'title', thumb: 'image', fields: [T('title', 'Certificate name'), T('issuer', 'Given by'), T('date', 'Date'), IMG('image', 'Picture of the certificate')], make: function () { return { id: '', title: '', issuer: '', date: '', image: { src: '', alt: '', w: 0, h: 0 } }; } },
      { k: 'recognition.testimonials', l: 'Client feedback', t: 'list', title: 'who', thumb: 'image', fields: [A('quote', 'The words (copy exactly)'), T('who', 'Who said it (for example "Actor, after a shoot")'), IMG('image', 'Screenshot or picture')], make: function () { return { id: '', quote: '', who: '', image: { src: '', alt: '', w: 0, h: 0 } }; } },
      A('recognition.testimonialNote', 'Small note under the feedback')
    ] },
    contact: { label: 'Contact and social', fields: [
      T('contact.phone', 'Phone number (as people should read it)'), T('contact.whatsapp', 'WhatsApp number (digits only, with country code)', { hint: 'For example 256709791168' }),
      A('contact.whatsappMessage', 'Message that is ready-typed when someone taps WhatsApp'), T('contact.email', 'Email'),
      T('contact.area', 'Area'), T('contact.city', 'City'), T('contact.country', 'Country'), T('contact.countryCode', 'Country code (two letters, for example UG)'),
      { k: 'social', l: 'Social media links', t: 'list', title: 'label', fields: [T('label', 'Name (for example Instagram)'), T('handle', 'Handle (for example @vava_effects)'), T('url', 'Link', { url: true })], make: function () { return { label: '', handle: '', url: '' }; } },
      T('contactPage.bookingTitle', 'Heading for the booking checklist'), { k: 'contactPage.bookingList', l: 'What clients should send', t: 'strs' }
    ] }
  };
  var ORDER = ['site', 'seo', 'home', 'about', 'work', 'videos', 'services', 'credits', 'recognition', 'contact'];

  /* ---------- path access ---------- */
  function getAt(o, p) { return p.split('.').reduce(function (a, k) { return a == null ? a : a[k]; }, o); }
  function setAt(o, p, v) { var ks = p.split('.'), last = ks.pop(), t = ks.reduce(function (a, k) { if (a[k] == null) a[k] = {}; return a[k]; }, o); t[last] = v; }

  /* ---------- tabs ---------- */
  function buildTabs() {
    var nav = $('tabs'); nav.textContent = '';
    ORDER.forEach(function (k) {
      nav.appendChild(el('button', { type: 'button', 'data-tab': k, text: SCHEMA[k].label, onclick: function () { showTab(k); } }));
    });
  }
  function showTab(k) {
    tab = k;
    Array.prototype.forEach.call($('tabs').children, function (b) { b.setAttribute('aria-current', b.getAttribute('data-tab') === k ? 'true' : 'false'); });
    var f = $('form'); f.textContent = '';
    f.appendChild(el('h1', { text: SCHEMA[k].label }));
    renderFields(f, SCHEMA[k].fields, data, null);
  }

  /* ---------- field renderers ---------- */
  // base: object that owns the keys. For top-level schema the keys are full paths, so pathMode is true.
  function renderFields(parent, fields, base, pathMode) {
    fields.forEach(function (f) {
      var get = function () { return f.k.indexOf('.') > -1 || pathMode === null ? getAt(base, f.k) : base[f.k]; };
      var set = function (v) { if (f.k.indexOf('.') > -1 || pathMode === null) setAt(base, f.k, v); else base[f.k] = v; markDirty(); };
      parent.appendChild(buildField(f, get, set, base));
    });
  }
  function buildField(f, get, set, base) {
    var t = f.t;
    if (t === 'note') return el('p', { class: 'warn', text: f.text });
    if (t === 'obj') {
      var g = el('fieldset', { class: 'seo' }, [el('legend', { text: f.l })]);
      var o = get(); if (!o) { o = {}; set(o); }
      f.fields.forEach(function (sf) {
        g.appendChild(buildField(sf, function () { return o[sf.k]; }, function (v) { o[sf.k] = v; markDirty(); }, o));
      });
      return g;
    }
    if (t === 'text' || t === 'area') return textField(f, get, set);
    if (t === 'select') return selectField(f, get, set);
    if (t === 'image') return imageField(f, get, set);
    if (t === 'strs') return strsField(f, get, set);
    if (t === 'ids') return idsField(f, get, set);
    if (t === 'list') return listField(f, get, set);
    if (t === 'video') return videoField(f, get, set, base);
    return el('div');
  }
  function textField(f, get, set) {
    var inp = el(f.t === 'area' ? 'textarea' : 'input', f.t === 'area' ? {} : { type: f.url ? 'url' : 'text' });
    inp.value = get() == null ? '' : get();
    var cnt = f.max ? el('span', { class: 'count' }) : null;
    function upd() { if (cnt) { cnt.textContent = inp.value.length + ' / ' + f.max; cnt.className = 'count' + (inp.value.length > f.max ? ' bad' : ''); } }
    inp.addEventListener('input', function () { set(inp.value); upd(); });
    upd();
    return el('label', {}, [f.l, cnt, f.hint ? el('small', { text: f.hint }) : null, inp]);
  }
  function selectField(f, get, set) {
    var sel = el('select'), opts = f.opts;
    if (f.from) opts = (getAt(data, f.from) || []).map(function (c) { return [c.id, c.label]; });
    opts.forEach(function (o) { sel.appendChild(el('option', { value: o[0], text: o[1] })); });
    sel.value = get(); if (sel.value !== get() && opts.length) { /* stale value */ }
    sel.addEventListener('change', function () { set(sel.value); if (f.k === 'kind') showTab(tab); });
    return el('label', {}, [f.l, sel]);
  }
  function strsField(f, get, set) {
    var wrap = el('div', { class: 'grp' }, [el('h3', { text: f.l })]);
    var arr = get(); if (!Array.isArray(arr)) { arr = []; set(arr); }
    function draw() {
      Array.prototype.slice.call(wrap.querySelectorAll('.srow,.addb')).forEach(function (n) { n.remove(); });
      arr.forEach(function (s, i) {
        var inp = el(f.area ? 'textarea' : 'input', f.area ? {} : { type: 'text' }); inp.value = s;
        inp.setAttribute('aria-label', f.l + ' ' + (i + 1));
        inp.addEventListener('input', function () { arr[i] = inp.value; markDirty(); });
        wrap.appendChild(el('div', { class: 'srow' }, [inp, toolbar(arr, i, draw)]));
      });
      wrap.appendChild(el('button', { type: 'button', class: 'sec addb', text: '+ Add', onclick: function () { arr.push(''); markDirty(); draw(); } }));
    }
    draw(); return wrap;
  }
  function idsField(f, get, set) {
    var wrap = el('div', { class: 'grp' }, [el('h3', { text: f.l }), f.hint ? el('p', { class: 'hint', text: f.hint }) : null]);
    var arr = get(); if (!Array.isArray(arr)) { arr = []; set(arr); }
    function draw() {
      Array.prototype.slice.call(wrap.querySelectorAll('.srow,.addb')).forEach(function (n) { n.remove(); });
      arr.forEach(function (id, i) {
        var sel = el('select', { 'aria-label': 'Featured photo ' + (i + 1) });
        (data.work.items || []).forEach(function (it) { sel.appendChild(el('option', { value: it.id, text: it.title || it.id })); });
        sel.value = id; sel.addEventListener('change', function () { arr[i] = sel.value; markDirty(); });
        wrap.appendChild(el('div', { class: 'srow' }, [sel, toolbar(arr, i, draw)]));
      });
      wrap.appendChild(el('button', { type: 'button', class: 'sec addb', text: '+ Add a photo', onclick: function () { var it = (data.work.items || [])[0]; if (it) { arr.push(it.id); markDirty(); draw(); } } }));
    }
    draw(); return wrap;
  }
  function toolbar(arr, i, redraw) {
    function mv(d) { var j = i + d; if (j < 0 || j >= arr.length) return; var t = arr[i]; arr[i] = arr[j]; arr[j] = t; markDirty(); redraw(); }
    return el('span', { class: 'tools' }, [
      el('button', { type: 'button', class: 'sec', 'aria-label': 'Move up', text: '\u25B2', onclick: function () { mv(-1); } }),
      el('button', { type: 'button', class: 'sec', 'aria-label': 'Move down', text: '\u25BC', onclick: function () { mv(1); } }),
      el('button', { type: 'button', class: 'sec danger', 'aria-label': 'Delete', text: '\u2715', onclick: function () { if (confirm('Delete this?')) { arr.splice(i, 1); markDirty(); redraw(); } } })
    ]);
  }
  function listField(f, get, set) {
    var wrap = el('div', { class: 'grp' }, [el('h3', { text: f.l })]);
    var arr = get(); if (!Array.isArray(arr)) { arr = []; set(arr); }
    var openIdx = -1;
    function draw() {
      Array.prototype.slice.call(wrap.querySelectorAll('.item,.addb,.empty')).forEach(function (n) { n.remove(); });
      if (!arr.length) wrap.appendChild(el('p', { class: 'hint empty', text: 'Nothing here yet.' }));
      arr.forEach(function (it, i) {
        var sum = el('summary', {}, [el('span', { class: 'n', text: String(i + 1) })]);
        var th = f.thumb && it[f.thumb] && it[f.thumb].src ? el('img', { alt: '', src: srcFor(it[f.thumb].src) }) : null;
        if (th) sum.appendChild(th);
        var tt = el('span', { class: 't', text: it[f.title] || '(new item)' }); sum.appendChild(tt);
        sum.appendChild(toolbar(arr, i, draw));
        var d = el('details', { class: 'item' }, [sum]);
        if (i === openIdx) d.open = true;
        d.addEventListener('toggle', function () { if (d.open) openIdx = i; });
        var body = el('div', { class: 'body' });
        f.fields.forEach(function (sf) {
          var s2 = sf;
          body.appendChild(buildField(s2, function () { return it[s2.k]; }, function (v) { it[s2.k] = v; markDirty(); if (s2.k === f.title) tt.textContent = v || '(new item)'; }, it));
        });
        d.appendChild(body); wrap.appendChild(d);
        sum.querySelector('.tools').addEventListener('click', function (e) { e.preventDefault(); });
      });
      wrap.appendChild(el('button', { type: 'button', class: 'sec addb', text: '+ Add new', onclick: function () { arr.push(f.make()); openIdx = arr.length - 1; markDirty(); draw(); } }));
    }
    draw(); return wrap;
  }

  /* ---------- pictures and files ---------- */
  function srcFor(src) { return previews[src] || ('../' + src); }
  function compress(file, plain) {
    return createImageBitmap(file).then(function (bmp) {
      var max = 1400, sc = Math.min(1, max / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * sc), h = Math.round(bmp.height * sc);
      var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      var cx = cv.getContext('2d'); if (plain) { cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); } cx.drawImage(bmp, 0, 0, w, h);
      var type = plain ? 'image/jpeg' : 'image/webp';
      return new Promise(function (res) {
        cv.toBlob(function (b) {
          if (b && b.type === type) return res({ blob: b, w: w, h: h, ext: plain ? 'jpg' : 'webp' });
          cv.toBlob(function (b2) { res({ blob: b2, w: w, h: h, ext: 'jpg' }); }, 'image/jpeg', .85);
        }, type, .82);
      });
    });
  }
  function stage(blob, name, ext) {
    var path = 'assets/uploads/' + Date.now().toString(36) + '-' + slug(name.replace(/\.[^.]+$/, '')) + '.' + ext;
    return blob.arrayBuffer().then(function (buf) { pending[path] = { b64: bufB64(buf) }; previews[path] = URL.createObjectURL(blob); return path; });
  }
  function imageField(f, get, set) {
    var plain = f.plain, val = get();
    var cur = plain ? { src: val || '', alt: '' } : (val || { src: '', alt: '', w: 0, h: 0 });
    var pv = el('img', { alt: '' }); if (cur.src) pv.src = srcFor(cur.src); else pv.hidden = true;
    var msg = el('p', { class: 'hint' });
    var file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': 'Choose a picture for ' + f.l });
    file.addEventListener('change', function () {
      var fl = file.files[0]; if (!fl) return;
      msg.textContent = 'Preparing the picture...';
      compress(fl, plain).then(function (c) { return stage(c.blob, fl.name, c.ext).then(function (p) { return { p: p, c: c }; }); }).then(function (r) {
        if (plain) set(r.p); else { cur = { src: r.p, alt: cur.alt || '', w: r.c.w, h: r.c.h }; set(cur); }
        pv.src = previews[r.p]; pv.hidden = false;
        msg.textContent = 'Picture ready (' + Math.round(pending[r.p].b64.length * 0.75 / 1024) + ' KB). It goes live when you press Save and publish.';
        if (!plain && !cur.alt) alt.focus();
      }).catch(function () { msg.textContent = 'That file could not be read as a picture. Please use a JPG, PNG or WebP picture.'; });
    });
    var kids = [pv];
    var col = el('div', { class: 'col' }, [el('span', { text: f.l }), f.hint ? el('small', { text: f.hint }) : null, file]);
    var alt = null;
    if (!plain) {
      alt = el('input', { type: 'text' }); alt.value = cur.alt || '';
      alt.addEventListener('input', function () { cur.alt = alt.value; set(cur); });
      col.appendChild(el('label', {}, ['Describe the picture', el('small', { text: 'Say what you can see, in one sentence. This helps Google and people who use screen readers.' }), alt]));
    }
    if (f.optional && cur.src) col.appendChild(el('button', { type: 'button', class: 'sec danger', text: 'Remove picture', onclick: function () { set(plain ? '' : undefined); pv.hidden = true; if (!plain) { delete cur.src; } showTab(tab); } }));
    col.appendChild(msg); kids.push(col);
    return el('div', { class: 'imgf' }, kids);
  }
  function videoField(f, get, set, base) {
    if (base.kind === 'file') {
      var msg = el('p', { class: 'hint', text: get() ? 'Current file: ' + get() : '' });
      var file = el('input', { type: 'file', accept: 'video/mp4,video/webm' });
      file.addEventListener('change', function () {
        var fl = file.files[0]; if (!fl) return;
        if (fl.size > 40 * 1024 * 1024) { msg.textContent = 'That video is bigger than 40 MB. Please upload it to YouTube and choose "YouTube link" instead.'; file.value = ''; return; }
        stage(fl, fl.name, fl.name.toLowerCase().endsWith('webm') ? 'webm' : 'mp4').then(function (p) { set(p); msg.textContent = 'Video ready. It goes live when you press Save and publish.'; });
      });
      return el('label', {}, [f.l, el('small', { text: 'MP4 or WebM, up to 40 MB.' }), file, msg]);
    }
    return textField({ k: 'url', l: base.kind === 'youtube' ? 'YouTube link' : 'Link to the video', t: 'text', url: true }, get, set);
  }

  /* ---------- validate, clean, save ---------- */
  function problems(d) {
    var p = [];
    if (!/^https:\/\/[^\s/]+(\/[^\s]*)?$/.test(d.site.url || '') || /YOUR-USERNAME/i.test(d.site.url)) p.push('Please set the real website address on the "Website and address" tab (it starts with https://).');
    if (d.contact.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.contact.email)) p.push('The email address does not look right.');
    if (!String(d.contact.whatsapp || '').replace(/\D/g, '')) p.push('Please add the WhatsApp number.');
    var cats = (d.work.categories || []).map(function (c) { return c.id; });
    (d.work.items || []).forEach(function (it) {
      if (cats.indexOf(it.category) < 0) p.push('The photo "' + (it.title || 'untitled') + '" uses a category that does not exist. Pick another category.');
      if (!it.image || !it.image.src) p.push('The photo "' + (it.title || 'untitled') + '" has no picture yet.');
    });
    (function walk(o, path) {
      if (!o || typeof o !== 'object') return;
      if (typeof o.src === 'string' && 'alt' in o && o.src && !String(o.alt).trim()) p.push('A picture needs a description: ' + path + '.');
      Object.keys(o).forEach(function (k) { walk(o[k], path + (path ? ' > ' : '') + k); });
    })(d, '');
    [['awards', 'award'], ['certificates', 'certificate'], ['testimonials', 'feedback']].forEach(function (g) {
      (d.recognition[g[0]] || []).forEach(function (it) { if (!it.image || !it.image.src) p.push('The ' + g[1] + ' "' + (it.title || it.who || 'untitled') + '" needs a picture.'); });
    });
    (d.videos || []).forEach(function (v) { if (!v.url) p.push('The video "' + (v.title || 'untitled') + '" has no link or file.'); });
    return p.slice(0, 6);
  }
  function cleaned() {
    var d = JSON.parse(JSON.stringify(data));
    function ensureIds(arr, from) {
      var seen = {};
      (arr || []).forEach(function (it) {
        if (!it.id) it.id = slug(it[from]);
        var b = it.id, n = 2; while (seen[it.id]) it.id = b + '-' + (n++);
        seen[it.id] = 1;
      });
    }
    (d.work.categories || []).forEach(function (c) { if (!c.id) c.id = slug(c.label); });
    ensureIds(d.work.categories, 'label'); ensureIds(d.work.items, 'title'); ensureIds(d.credits, 'title');
    ensureIds(d.recognition.awards, 'title'); ensureIds(d.recognition.certificates, 'title'); ensureIds(d.recognition.testimonials, 'who');
    var ids = (d.work.items || []).map(function (i) { return i.id; });
    d.home.featuredWork = (d.home.featuredWork || []).filter(function (id) { return ids.indexOf(id) > -1; });
    d.site.url = d.site.url.trim().replace(/\/+$/, '');
    d.contact.whatsapp = String(d.contact.whatsapp).replace(/\D/g, '');
    d.updated = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    return d;
  }
  function save() {
    var d = cleaned(), pr = problems(d);
    if (pr.length) { say('saveMsg', 'Please fix this first: ' + pr.join(' '), 'err'); return; }
    $('btnSave').disabled = true; say('saveMsg', 'Publishing... please wait.', '');
    var files = R.allPages(d); files['data/site.json'] = JSON.stringify(d, null, 2) + '\n';
    var json = files['data/site.json'], uploads = Object.keys(pending).filter(function (p) { return json.indexOf(p) > -1; });
    var orphans = existingUploads.filter(function (p) { return json.indexOf(p) < 0; });
    var head, treeEntries = [];
    return gh('GET', rp() + '/git/ref/heads/' + encodeURIComponent(cfg.branch)).then(function (ref) {
      head = ref.object.sha; return gh('GET', rp() + '/git/commits/' + head);
    }).then(function (cm) {
      head = { commit: head, tree: cm.tree.sha };
      var jobs = Object.keys(files).map(function (path) {
        return gh('POST', rp() + '/git/blobs', { content: files[path], encoding: 'utf-8' }).then(function (b) { treeEntries.push({ path: path, mode: '100644', type: 'blob', sha: b.sha }); });
      }).concat(uploads.map(function (path) {
        return gh('POST', rp() + '/git/blobs', { content: pending[path].b64, encoding: 'base64' }).then(function (b) { treeEntries.push({ path: path, mode: '100644', type: 'blob', sha: b.sha }); });
      }));
      return Promise.all(jobs);
    }).then(function () {
      orphans.forEach(function (p) { treeEntries.push({ path: p, mode: '100644', type: 'blob', sha: null }); });
      return gh('POST', rp() + '/git/trees', { base_tree: head.tree, tree: treeEntries });
    }).then(function (tr) {
      return gh('POST', rp() + '/git/commits', { message: 'Update website content from admin', tree: tr.sha, parents: [head.commit] });
    }).then(function (cm) {
      return gh('PATCH', rp() + '/git/refs/heads/' + encodeURIComponent(cfg.branch), { sha: cm.sha });
    }).then(function () {
      uploads.forEach(function (p) { delete pending[p]; if (existingUploads.indexOf(p) < 0) existingUploads.push(p); });
      existingUploads = existingUploads.filter(function (p) { return orphans.indexOf(p) < 0; });
      data = d; origJson = JSON.stringify(d); markClean(); showTab(tab);
      say('saveMsg', 'Published! GitHub needs about one to two minutes to show the changes on your website.', 'ok');
    }).catch(function (e) { $('btnSave').disabled = false; say('saveMsg', 'Could not publish: ' + friendly(e), 'err'); });
  }

  /* ---------- start ---------- */
  $('connectForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var c = { owner: $('fOwner').value.trim(), repo: $('fRepo').value.trim().replace(/\.git$/, ''), branch: $('fBranch').value.trim() || 'main', token: $('fToken').value.trim() };
    connect(c, $('fRemember').checked);
  });
  $('btnSave').addEventListener('click', save);
  $('btnLogout').addEventListener('click', function () { forget(); location.reload(); });
  var s = loadStored();
  if (s) { $('fOwner').value = s.owner; $('fRepo').value = s.repo; $('fBranch').value = s.branch; connect(s, false); }
})();
