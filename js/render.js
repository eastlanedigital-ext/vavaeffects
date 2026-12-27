/* Vava Effects: shared page renderer.
   Used three ways: (1) by the build script to make the first set of pages,
   (2) by the admin page to rebuild every page when the client saves,
   (3) by site.js in the browser if data/site.json is newer than the page.
   Everything is plain strings, no framework. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VavaRender = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PAGES = [
    { key: 'home', file: 'index.html', nav: 'Home', type: 'WebPage' },
    { key: 'about', file: 'about.html', nav: 'About', type: 'AboutPage' },
    { key: 'work', file: 'work.html', nav: 'Work', type: 'CollectionPage' },
    { key: 'videos', file: 'videos.html', nav: 'Videos', type: 'CollectionPage', optional: true },
    { key: 'services', file: 'services.html', nav: 'Services', type: 'WebPage' },
    { key: 'recognition', file: 'recognition.html', nav: 'Recognition', type: 'WebPage' },
    { key: 'contact', file: 'contact.html', nav: 'Contact', type: 'ContactPage' }
  ];

  /* ---------- small helpers ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function rich(s) { return esc(s).replace(/\n/g, '<br>'); }
  function safeUrl(u) {
    u = String(u || '').trim();
    if (/^(https?:\/\/|mailto:|tel:)/i.test(u)) return u;
    if (/^[a-z0-9_\-./#?=&%]+$/i.test(u)) return u;
    return '#';
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function hasVideos(d) { return (d.videos || []).length > 0; }
  function navPages(d) { return PAGES.filter(function (p) { return !p.optional || hasVideos(d); }); }
  function pageDef(key) { return PAGES.filter(function (p) { return p.key === key; })[0]; }
  function baseUrl(d) { return String(d.site.url || '').replace(/\/+$/, ''); }
  function abs(d, path) { return baseUrl(d) + '/' + String(path || '').replace(/^\/+/, ''); }
  function digits(s) { return String(s || '').replace(/\D+/g, ''); }
  function waLink(d, text) {
    return 'https://wa.me/' + digits(d.contact.whatsapp) + '?text=' + encodeURIComponent(text || d.contact.whatsappMessage || '');
  }
  function ytId(u) {
    var m = String(u || '').match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : '';
  }
  function img(im, o) {
    if (!im || !im.src) return '';
    o = o || {};
    return '<img src="' + esc(im.src) + '" alt="' + esc(im.alt || '') + '"' +
      (im.w ? ' width="' + im.w + '"' : '') + (im.h ? ' height="' + im.h + '"' : '') +
      (o.cls ? ' class="' + o.cls + '"' : '') +
      (o.sizes ? ' sizes="' + o.sizes + '"' : '') +
      (o.eager ? ' fetchpriority="high" decoding="async"' : ' loading="lazy" decoding="async"') + '>';
  }
  function catLabel(d, id) {
    var c = (d.work.categories || []).filter(function (x) { return x.id === id; })[0];
    return c ? c.label : '';
  }
  function slate(parts) {
    return '<p class="slate">' + parts.map(function (p) { return '<span>' + esc(p) + '</span>'; }).join('') + '</p>';
  }
  var ICON = {
    wa: '<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" focusable="false"><path fill="currentColor" d="M16.04 3C9.4 3 4 8.38 4 15.02c0 2.12.55 4.19 1.6 6.01L4 29l8.13-1.55a12 12 0 0 0 3.9.65h.01C22.69 28.1 28 22.72 28 16.08 28 9.4 22.68 3 16.04 3Zm0 22.07h-.01a10 10 0 0 1-3.4-.6l-.24-.1-4.83.92.95-4.7-.16-.25a9.9 9.9 0 0 1-1.54-5.3c0-5.5 4.5-9.97 10.04-9.97 5.54 0 10.04 4.47 10.04 9.97 0 5.5-4.5 10.03-10.04 10.03Zm5.5-7.5c-.3-.15-1.78-.88-2.06-.98-.28-.1-.48-.15-.68.15-.2.3-.78.98-.95 1.18-.18.2-.35.22-.65.07-.3-.15-1.27-.47-2.42-1.5-.9-.8-1.5-1.78-1.67-2.08-.18-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.38-.02-.53-.08-.15-.68-1.64-.93-2.25-.25-.6-.5-.5-.68-.5h-.58c-.2 0-.53.08-.8.38-.28.3-1.05 1.03-1.05 2.5s1.08 2.9 1.23 3.1c.15.2 2.12 3.23 5.13 4.53.72.3 1.28.5 1.72.64.72.23 1.37.2 1.89.12.58-.09 1.78-.73 2.03-1.43.25-.7.25-1.3.18-1.43-.08-.12-.28-.2-.58-.35Z"/></svg>',
    sun: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    moon: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M4 12h15m-6-6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  /* ---------- shared chrome ---------- */
  function header(d, key) {
    var nav = navPages(d).map(function (p) {
      return '<a href="' + p.file + '"' + (p.key === key ? ' aria-current="page"' : '') + '>' + esc(p.nav) + '</a>';
    }).join('');
    return '<a class="skip" href="#main">Skip to content</a>' +
      '<header class="site-header" id="top"><div class="wrap bar">' +
      '<a class="brand" href="index.html" aria-label="' + esc(d.site.name) + ', home">' +
      '<span class="brand-mark"><img src="assets/img/mark.webp" alt="" width="46" height="46"></span>' +
      '<span class="brand-text"><span class="brand-name">' + esc(d.site.name).toUpperCase() + '</span>' +
      '<span class="brand-sub">SFX &middot; Hair &middot; Beauty</span></span></a>' +
      '<nav class="nav" id="nav" aria-label="Main">' + nav + '</nav>' +
      '<div class="bar-actions">' +
      '<button class="icon-btn theme-btn" type="button" data-theme-toggle aria-label="Switch colour mode">' +
      '<span class="ic-sun">' + ICON.sun + '</span><span class="ic-moon">' + ICON.moon + '</span></button>' +
      '<a class="btn btn-gold btn-sm" href="contact.html"><span class="long">Book / Contact</span><span class="short">Book</span></a>' +
      '<button class="icon-btn burger" type="button" aria-expanded="false" aria-controls="nav" aria-label="Open menu"><span></span><span></span><span></span></button>' +
      '</div></div></header>';
  }

  function footer(d) {
    var c = d.contact;
    var links = navPages(d).map(function (p) { return '<li><a href="' + p.file + '">' + esc(p.nav) + '</a></li>'; }).join('');
    var soc = (d.social || []).filter(function (s) { return s.url; }).map(function (s) {
      return '<li><a href="' + esc(safeUrl(s.url)) + '" target="_blank" rel="noopener me">' + esc(s.label) + (s.handle ? ' <span class="dim">' + esc(s.handle) + '</span>' : '') + '</a></li>';
    }).join('');
    var year = new Date().getFullYear();
    return '<footer class="site-footer"><div class="wrap f-grid">' +
      '<div class="f-brand"><a class="brand" href="index.html"><span class="brand-mark"><img src="assets/img/mark.webp" alt="" width="46" height="46" loading="lazy"></span>' +
      '<span class="brand-text"><span class="brand-name">' + esc(d.site.name).toUpperCase() + '</span><span class="brand-sub">' + esc(d.site.person) + '</span></span></a>' +
      '<p class="f-tag">' + esc(d.site.tagline) + '</p>' +
      '<p class="dim">' + esc(c.area ? c.area + ', ' : '') + esc(c.city) + ', ' + esc(c.country) + '</p></div>' +
      '<nav aria-label="Footer"><h2 class="f-h">Pages</h2><ul class="f-list">' + links + '</ul></nav>' +
      '<div><h2 class="f-h">Contact</h2><ul class="f-list">' +
      '<li><a href="' + esc(waLink(d)) + '" target="_blank" rel="noopener">WhatsApp ' + esc(c.phone) + '</a></li>' +
      '<li><a href="tel:' + esc(String(c.phone).replace(/\s+/g, '')) + '">Call ' + esc(c.phone) + '</a></li>' +
      '<li><a href="mailto:' + esc(c.email) + '">' + esc(c.email) + '</a></li>' + soc + '</ul></div>' +
      '</div><div class="wrap f-bottom"><span>&copy; ' + year + ' ' + esc(d.site.name) + '. All rights reserved.</span>' +
      '<a href="admin/" class="f-admin">Admin</a>' +
      '<a class="credit" href="https://eastlanedigital.agency" target="_blank" rel="noopener">Website by <span>eastlanedigital.agency</span></a>' +
      '</div></footer>' +
      '<a class="wa-float" href="' + esc(waLink(d)) + '" target="_blank" rel="noopener" aria-label="Chat with ' + esc(d.site.name) + ' on WhatsApp">' + ICON.wa + '<span class="wa-label">WhatsApp</span></a>';
  }

  function pageHead(d, key, num) {
    var pg = d.pages[key];
    return '<section class="page-head"><div class="clapper" aria-hidden="true"></div><div class="wrap">' +
      slate(['Sc. ' + pad2(num), (pageDef(key).nav).toUpperCase(), 'Take 1']) +
      '<h1>' + esc(pg.h1) + '</h1>' + (pg.intro ? '<p class="lead">' + esc(pg.intro) + '</p>' : '') +
      '</div></section>';
  }
  function sectionHead(n, label, title, href, linkText) {
    return '<div class="sec-head"><div>' + slate([n, label]) + '<h2>' + esc(title) + '</h2></div>' +
      (href ? '<a class="more" href="' + href + '">' + esc(linkText) + ' ' + ICON.arrow + '</a>' : '') + '</div>';
  }
  function cta(d, title, text) {
    return '<section class="cta-band"><div class="wrap cta-in"><div><h2>' + esc(title) + '</h2><p>' + esc(text) + '</p></div>' +
      '<div class="cta-row"><a class="btn btn-gold" href="contact.html">Book / Contact</a>' +
      '<a class="btn btn-ghost" href="' + esc(waLink(d)) + '" target="_blank" rel="noopener">Message on WhatsApp</a></div></div></section>';
  }
  function tile(d, it, extra) {
    var im = it.image;
    return '<li class="tile' + (extra || '') + '" data-cat="' + esc(it.category) + '" id="' + esc(it.id) + '">' +
      '<a class="vf" href="' + esc(im.src) + '" data-lightbox data-caption="' + esc(it.caption || it.title) + '">' +
      img(im, { sizes: '(min-width: 900px) 33vw, (min-width: 560px) 50vw, 100vw' }) +
      '<span class="tile-cap"><b>' + esc(it.title) + '</b><i>' + esc(catLabel(d, it.category)) + '</i></span></a></li>';
  }

  /* ---------- page bodies ---------- */
  function bodyHome(d) {
    var h = d.home, byId = {};
    (d.work.items || []).forEach(function (i) { byId[i.id] = i; });
    var feat = (h.featuredWork || []).map(function (id) { return byId[id]; }).filter(Boolean);
    var posters = (d.credits || []).filter(function (c) { return c.poster; }).slice(0, 3);
    var t = (d.recognition.testimonials || [])[0];
    var out = '';
    out += '<section class="hero"><div class="wrap hero-grid"><div class="hero-copy">' +
      slate(['Sc. 01', h.kicker]) +
      '<h1>' + esc(h.h1) + '</h1><p class="lead">' + esc(h.text) + '</p>' +
      '<div class="cta-row"><a class="btn btn-gold" href="contact.html">' + esc(h.ctaPrimary) + '</a>' +
      '<a class="btn btn-ghost" href="work.html">' + esc(h.ctaSecondary) + '</a></div>' +
      '<ul class="trust">' + (h.trust || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' +
      '<figure class="hero-fig vf">' + img(h.heroImage, { eager: true, sizes: '(min-width: 900px) 44vw, 92vw' }) +
      '<figcaption class="slate"><span>Take 1</span><span>' + esc(h.heroCaption) + '</span></figcaption></figure></div></section>';
    var tick = (h.marquee || []).map(function (m) { return '<span>' + esc(m) + '</span>'; }).join('');
    out += '<div class="ticker" aria-hidden="true"><div class="ticker-track">' + tick + tick + tick + tick + '</div></div>';
    out += '<section class="sec"><div class="wrap">' + sectionHead('01', 'Selected work', h.featuredHeading, 'work.html', 'All work') +
      '<ul class="bento">' + feat.map(function (it, i) { return tile(d, it, i === 0 ? ' big' : ''); }).join('') + '</ul></div></section>';
    if (posters.length) {
      out += '<section class="sec filmstrip"><div class="wrap">' + sectionHead('02', 'On screen', 'Productions she has worked on', 'services.html#credits', 'All credits') +
        '<ul class="posters">' + posters.map(function (c) {
          return '<li><a class="vf" href="services.html#credits">' + img(c.poster, { sizes: '(min-width: 700px) 30vw, 80vw' }) + '</a>' +
            '<h3>' + esc(c.title) + '</h3><p>' + esc(c.role || c.by) + '</p></li>';
        }).join('') + '</ul></div></section>';
    }
    out += '<section class="sec"><div class="wrap">' + sectionHead('03', 'Process', 'How she works') +
      '<ol class="steps">' + (d.process || []).map(function (s, i) {
        return '<li><span class="step-n">' + pad2(i + 1) + '</span><div><h3>' + esc(s.title) + '</h3><p>' + esc(s.text) + '</p></div></li>';
      }).join('') + '</ol></div></section>';
    if (t) {
      out += '<section class="sec"><div class="wrap quote-feature">' +
        '<figure class="vf q-pic"><a href="' + esc(t.image.src) + '" data-lightbox data-caption="' + esc(t.who) + '">' + img(t.image, { sizes: '(min-width: 800px) 40vw, 90vw' }) + '</a></figure>' +
        '<blockquote><p>&ldquo;' + esc(t.quote) + '&rdquo;</p><footer>' + esc(t.who) + '</footer>' +
        '<a class="more" href="recognition.html">More feedback ' + ICON.arrow + '</a></blockquote></div></section>';
    }
    out += cta(d, h.ctaTitle, h.ctaText);
    return out;
  }

  function bodyAbout(d) {
    var a = d.about;
    var out = pageHead(d, 'about', 2);
    out += '<section class="sec"><div class="wrap about-grid"><div class="prose">' +
      a.paragraphs.map(function (p) { return '<p>' + rich(p) + '</p>'; }).join('') + '</div>' +
      '<aside class="about-side"><figure class="vf">' + img(a.portrait, { sizes: '(min-width: 900px) 30vw, 80vw' }) + '</figure>' +
      '<dl class="facts">' + a.facts.map(function (f) { return '<div><dt>' + esc(f.label) + '</dt><dd>' + esc(f.value) + '</dd></div>'; }).join('') + '</dl></aside></div></section>';
    out += '<section class="sec alt"><div class="wrap statement"><figure class="vf">' + img(a.portrait2, { sizes: '(min-width: 900px) 28vw, 70vw' }) + '</figure>' +
      '<div>' + slate(['Statement']) + '<h2>' + esc(a.statementTitle) + '</h2>' +
      a.statement.map(function (p) { return '<p class="stmt">' + rich(p) + '</p>'; }).join('') +
      '<p class="sign">' + esc(d.site.person) + '</p></div></div></section>';
    out += '<section class="sec"><div class="wrap brand-card"><img src="assets/img/logo-full.webp" alt="' + esc(d.site.name) + ' logo" width="' + 1445 + '" height="' + 420 + '" loading="lazy" decoding="async">' +
      '<p>' + esc(d.site.tagline) + '</p></div></section>';
    out += cta(d, d.home.ctaTitle, d.home.ctaText);
    return out;
  }

  function bodyWork(d) {
    var cats = d.work.categories || [], items = d.work.items || [];
    var used = cats.filter(function (c) { return items.some(function (i) { return i.category === c.id; }); });
    var out = pageHead(d, 'work', 3);
    out += '<section class="sec"><div class="wrap">' +
      '<div class="filters" role="group" aria-label="Filter the work by category">' +
      '<button type="button" class="chip" data-filter="all" aria-pressed="true">All <small>' + items.length + '</small></button>' +
      used.map(function (c) {
        var n = items.filter(function (i) { return i.category === c.id; }).length;
        return '<button type="button" class="chip" data-filter="' + esc(c.id) + '" aria-pressed="false">' + esc(c.label) + ' <small>' + n + '</small></button>';
      }).join('') + '</div>' +
      '<p class="visually-hidden" role="status" aria-live="polite" data-filter-status></p>' +
      '<ul class="masonry" data-grid>' + items.map(function (it) { return tile(d, it); }).join('') + '</ul></div></section>';
    out += cta(d, d.home.ctaTitle, d.home.ctaText);
    return out;
  }

  function bodyVideos(d) {
    var v = d.videos || [];
    var out = pageHead(d, 'videos', 4);
    if (!v.length) {
      return out + '<section class="sec"><div class="wrap"><p class="lead">No videos yet. Please check back soon, or <a href="contact.html">get in touch</a>.</p></div></section>';
    }
    out += '<section class="sec"><div class="wrap"><ul class="videos">' + v.map(function (x) {
      var media = '';
      if (x.kind === 'youtube' && ytId(x.url)) {
        media = '<div class="video-box"><iframe src="https://www.youtube-nocookie.com/embed/' + ytId(x.url) + '" title="' + esc(x.title) + '" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>';
      } else if (x.kind === 'file') {
        media = '<div class="video-box"><video controls preload="none" playsinline' + (x.poster && x.poster.src ? ' poster="' + esc(x.poster.src) + '"' : '') + '><source src="' + esc(x.url) + '"></video></div>';
      } else {
        media = '<a class="video-box link" href="' + esc(safeUrl(x.url)) + '" target="_blank" rel="noopener">' + (x.poster && x.poster.src ? img(x.poster, {}) : '') + '<span class="btn btn-gold">Watch video</span></a>';
      }
      return '<li class="video-card">' + media + '<h2>' + esc(x.title) + '</h2>' + (x.description ? '<p>' + esc(x.description) + '</p>' : '') + '</li>';
    }).join('') + '</ul></div></section>';
    out += cta(d, d.home.ctaTitle, d.home.ctaText);
    return out;
  }

  function bodyServices(d) {
    var cr = d.credits || [], withP = cr.filter(function (c) { return c.poster; }), noP = cr.filter(function (c) { return !c.poster; });
    var out = pageHead(d, 'services', hasVideos(d) ? 5 : 4);
    out += '<section class="sec"><div class="wrap">' + sectionHead('01', 'Services', 'What Vanessa does on set') +
      '<ul class="svc">' + d.services.map(function (s, i) {
        return '<li><span class="svc-n">' + pad2(i + 1) + '</span><h3>' + esc(s.title) + '</h3><p>' + esc(s.text) + '</p></li>';
      }).join('') + '</ul></div></section>';
    out += '<section class="sec alt" id="credits"><div class="wrap">' + sectionHead('02', 'Credits', 'Selected productions') +
      '<ul class="credit-posters">' + withP.map(function (c) {
        return '<li><figure class="vf"><a href="' + esc(c.poster.src) + '" data-lightbox data-caption="' + esc(c.title) + '">' + img(c.poster, { sizes: '(min-width: 800px) 28vw, 80vw' }) + '</a></figure>' +
          '<h3>' + esc(c.title) + '</h3><p class="by">' + esc(c.by) + '</p>' + (c.role ? '<p class="role">' + esc(c.role) + '</p>' : '') + '</li>';
      }).join('') + '</ul>' +
      (noP.length ? '<h3 class="sub-h">Other credits and engagements</h3><ul class="credit-list">' + noP.map(function (c) {
        return '<li><b>' + esc(c.title) + '</b><span>' + esc(c.by) + (c.role ? ' &middot; ' + esc(c.role) : '') + '</span></li>';
      }).join('') + '</ul>' : '') +
      '<p class="note">Credits are shown as supplied by the artist.</p></div></section>';
    out += '<section class="sec"><div class="wrap">' + sectionHead('03', 'Process', 'How she works') +
      '<ol class="steps">' + (d.process || []).map(function (s, i) {
        return '<li><span class="step-n">' + pad2(i + 1) + '</span><div><h3>' + esc(s.title) + '</h3><p>' + esc(s.text) + '</p></div></li>';
      }).join('') + '</ol></div></section>';
    out += cta(d, d.home.ctaTitle, d.home.ctaText);
    return out;
  }

  function bodyRecognition(d) {
    var r = d.recognition, out = pageHead(d, 'recognition', hasVideos(d) ? 6 : 5), n = 0;
    function num() { n++; return pad2(n); }
    if ((r.awards || []).length) {
      out += '<section class="sec"><div class="wrap">' + sectionHead(num(), 'Awards', 'Awards and nominations') +
        '<ul class="cert-grid">' + r.awards.map(function (a) {
          return '<li><figure class="vf"><a href="' + esc(a.image.src) + '" data-lightbox data-caption="' + esc(a.title) + '">' + img(a.image, { sizes: '(min-width: 800px) 40vw, 90vw' }) + '</a></figure>' +
            '<h3>' + esc(a.title) + '</h3><p class="by">' + esc(a.issuer || '') + '</p><p class="role">' + esc(a.date || '') + '</p></li>';
        }).join('') + '</ul></div></section>';
    }
    out += '<section class="sec"><div class="wrap">' + sectionHead(num(), 'Training', 'Certificates') +
      '<ul class="cert-grid">' + (r.certificates || []).map(function (c) {
        return '<li><figure class="vf"><a href="' + esc(c.image.src) + '" data-lightbox data-caption="' + esc(c.title) + '">' + img(c.image, { sizes: '(min-width: 800px) 44vw, 92vw' }) + '</a></figure>' +
          '<h3>' + esc(c.title) + '</h3><p class="by">' + esc(c.issuer) + '</p><p class="role">' + esc(c.date) + '</p></li>';
      }).join('') + '</ul>' +
      '<p class="member"><b>Professional affiliation:</b> ' + esc(d.affiliation) + '</p></div></section>';
    out += '<section class="sec alt"><div class="wrap">' + sectionHead(num(), 'Feedback', 'Client feedback') +
      '<ul class="testi">' + (r.testimonials || []).map(function (t) {
        return '<li><figure class="vf"><a href="' + esc(t.image.src) + '" data-lightbox data-caption="' + esc(t.who) + '">' + img(t.image, { sizes: '(min-width: 800px) 30vw, 90vw' }) + '</a></figure>' +
          '<blockquote><p>&ldquo;' + esc(t.quote) + '&rdquo;</p><footer>' + esc(t.who) + '</footer></blockquote></li>';
      }).join('') + '</ul>' + (r.testimonialNote ? '<p class="note">' + esc(r.testimonialNote) + '</p>' : '') + '</div></section>';
    out += cta(d, d.home.ctaTitle, d.home.ctaText);
    return out;
  }

  function bodyContact(d) {
    var c = d.contact, cp = d.contactPage || {};
    var out = pageHead(d, 'contact', navPages(d).length);
    var soc = (d.social || []).filter(function (s) { return s.url; }).map(function (s) {
      return '<li><span class="k">' + esc(s.label) + '</span><a href="' + esc(safeUrl(s.url)) + '" target="_blank" rel="noopener me">' + esc(s.handle || s.url) + '</a></li>';
    }).join('');
    var opts = (d.services || []).map(function (s) { return '<option>' + esc(s.title) + '</option>'; }).join('');
    out += '<section class="sec"><div class="wrap contact-grid"><div>' +
      '<a class="wa-big" href="' + esc(waLink(d)) + '" target="_blank" rel="noopener">' + ICON.wa + '<span><b>Message on WhatsApp</b><small>' + esc(c.phone) + '</small></span></a>' +
      '<ul class="contact-list">' +
      '<li><span class="k">Phone</span><a href="tel:' + esc(String(c.phone).replace(/\s+/g, '')) + '">' + esc(c.phone) + '</a></li>' +
      '<li><span class="k">Email</span><a href="mailto:' + esc(c.email) + '">' + esc(c.email) + '</a></li>' +
      '<li><span class="k">Location</span><span>' + esc((c.area ? c.area + ', ' : '') + c.city + ', ' + c.country) + '</span></li>' + soc + '</ul>' +
      '<h2 class="sub-h">' + esc(cp.bookingTitle || 'What to send when you book') + '</h2><ul class="tick">' + (cp.bookingList || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' +
      '<form class="wa-form" data-wa="' + esc(digits(c.whatsapp)) + '" data-email="' + esc(c.email) + '" novalidate>' +
      '<h2>Send a quick message</h2><p class="dim">This opens WhatsApp with your message ready to send.</p>' +
      '<label>Your name<input name="name" autocomplete="name" required></label>' +
      '<label>What do you need?<select name="project">' + opts + '<option>Something else</option></select></label>' +
      '<label>Tell us about the project<textarea name="message" rows="5" placeholder="Production name, dates, location, number of effects needed"></textarea></label>' +
      '<button class="btn btn-gold" type="submit">Open WhatsApp</button><p class="form-hint" role="status" aria-live="polite"></p></form></div></section>';
    return out;
  }

  function body404(d) {
    return '<section class="page-head nf"><div class="clapper" aria-hidden="true"></div><div class="wrap">' + slate(['Sc. 404', 'Cut!']) +
      '<h1>This scene is not on the schedule.</h1><p class="lead">The page you wanted does not exist, or it has moved. Let us get you back on set.</p>' +
      '<div class="cta-row"><a class="btn btn-gold" href="index.html">Back to the home page</a><a class="btn btn-ghost" href="work.html">See the work</a><a class="btn btn-ghost" href="contact.html">Contact</a></div></div></section>';
  }

  /* ---------- SEO ---------- */
  function jsonLd(d, key) {
    var base = baseUrl(d), c = d.contact, def = pageDef(key);
    var same = (d.social || []).filter(function (s) { return s.url; }).map(function (s) { return s.url; });
    var founder = {
      '@type': 'Person', '@id': base + '/#founder', name: d.site.person, jobTitle: 'Makeup and special effects artist',
      worksFor: { '@id': base + '/#org' }, memberOf: { '@type': 'Organization', name: d.affiliation },
      hasCredential: (d.recognition.certificates || []).map(function (x) {
        return { '@type': 'EducationalOccupationalCredential', name: x.title, credentialCategory: 'certificate', recognizedBy: { '@type': 'Organization', name: x.issuer } };
      })
    };
    var org = {
      '@type': 'Organization', '@id': base + '/#org', name: d.site.name, url: base + '/', logo: abs(d, 'icon-512.png'),
      image: abs(d, d.site.ogImage), description: d.site.description, slogan: d.site.tagline,
      telephone: c.phone, email: c.email,
      address: { '@type': 'PostalAddress', addressLocality: c.city, addressRegion: c.area || undefined, addressCountry: c.countryCode || c.country },
      areaServed: c.city, founder: { '@id': base + '/#founder' }, sameAs: same,
      knowsAbout: (d.services || []).map(function (s) { return s.title; }),
      hasOfferCatalog: {
        '@type': 'OfferCatalog', name: 'Services',
        itemListElement: (d.services || []).map(function (s) {
          return { '@type': 'Offer', itemOffered: { '@type': 'Service', name: s.title, description: s.text, provider: { '@id': base + '/#org' } } };
        })
      }
    };
    var awards = (d.recognition.awards || []).map(function (a) { return a.title; });
    if (awards.length) org.award = awards;
    var graph = [org, founder, { '@type': 'WebSite', '@id': base + '/#site', url: base + '/', name: d.site.name, publisher: { '@id': base + '/#org' }, inLanguage: 'en' }];
    if (def) {
      var pg = d.pages[key];
      var url = abs(d, def.file === 'index.html' ? '' : def.file);
      graph.push({ '@type': def.type, '@id': url + '#page', url: url, name: pg.title, description: pg.description, isPartOf: { '@id': base + '/#site' }, about: { '@id': base + '/#org' }, primaryImageOfPage: abs(d, d.site.ogImage), inLanguage: 'en' });
      if (key !== 'home') {
        graph.push({ '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: base + '/' },
          { '@type': 'ListItem', position: 2, name: def.nav, item: url }
        ] });
      }
      if (key === 'videos') {
        (d.videos || []).forEach(function (v) {
          if (v.date && v.kind === 'youtube' && ytId(v.url)) {
            graph.push({ '@type': 'VideoObject', name: v.title, description: v.description || v.title, uploadDate: v.date,
              thumbnailUrl: 'https://i.ytimg.com/vi/' + ytId(v.url) + '/hqdefault.jpg', embedUrl: 'https://www.youtube-nocookie.com/embed/' + ytId(v.url) });
          }
        });
      }
    }
    return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
  }

  function renderPage(key, d) {
    var def = pageDef(key), body, title, desc, robots = 'index,follow,max-image-preview:large', file = def ? def.file : '404.html';
    if (key === 'home') body = bodyHome(d);
    else if (key === 'about') body = bodyAbout(d);
    else if (key === 'work') body = bodyWork(d);
    else if (key === 'videos') { body = bodyVideos(d); if (!hasVideos(d)) robots = 'noindex,follow'; }
    else if (key === 'services') body = bodyServices(d);
    else if (key === 'recognition') body = bodyRecognition(d);
    else if (key === 'contact') body = bodyContact(d);
    else { body = body404(d); robots = 'noindex,follow'; }
    if (key === 'notfound') { title = 'Page not found | ' + d.site.name; desc = 'This page could not be found.'; }
    else { title = d.pages[key].title; desc = d.pages[key].description; }
    return { key: key, file: file, title: title, description: desc, robots: robots, body: body };
  }

  function renderDocument(key, d, opts) {
    opts = opts || {};
    var r = renderPage(key, d), def = pageDef(key);
    var canonical = abs(d, def ? (def.file === 'index.html' ? '' : def.file) : '404.html');
    var ogImg = abs(d, d.site.ogImage);
    var base = '';
    if (key === 'notfound') {
      // Before the real website address is saved, work out the base from where the page is actually served.
      base = /YOUR-USERNAME/i.test(d.site.url)
        ? '<script>(function(){var p=location.pathname.split("/").filter(Boolean),h=location.hostname,r=/\\.github\\.io$/.test(h)&&p.length&&p[0].indexOf(".")<0?"/"+p[0]+"/":"/";document.write(\'<base href="\'+r+\'">\')})()</script>\n'
        : '<base href="' + esc(baseUrl(d) + '/') + '">';
    }
    return '<!DOCTYPE html>\n<html lang="en" data-v="' + esc(d.updated) + '">\n<head>\n<meta charset="utf-8">\n' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">\n' + base +
      '<title>' + esc(r.title) + '</title>\n' +
      (opts.extraHead || '') +
      '<meta name="description" content="' + esc(r.description) + '">\n' +
      '<meta name="robots" content="' + r.robots + '">\n' +
      '<link rel="canonical" href="' + esc(canonical) + '">\n' +
      '<meta name="theme-color" content="' + esc(d.site.themeColor) + '">\n' +
      '<meta property="og:type" content="website">\n<meta property="og:site_name" content="' + esc(d.site.name) + '">\n' +
      '<meta property="og:title" content="' + esc(r.title) + '">\n<meta property="og:description" content="' + esc(r.description) + '">\n' +
      '<meta property="og:url" content="' + esc(canonical) + '">\n<meta property="og:image" content="' + esc(ogImg) + '">\n' +
      '<meta property="og:image:alt" content="' + esc(d.site.ogImageAlt) + '">\n<meta property="og:locale" content="' + esc(d.site.locale) + '">\n' +
      '<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:title" content="' + esc(r.title) + '">\n' +
      '<meta name="twitter:description" content="' + esc(r.description) + '">\n<meta name="twitter:image" content="' + esc(ogImg) + '">\n' +
      '<meta name="twitter:image:alt" content="' + esc(d.site.ogImageAlt) + '">\n' +
      '<link rel="icon" href="favicon.ico" sizes="48x48">\n<link rel="icon" type="image/png" href="favicon.png">\n<link rel="apple-touch-icon" href="apple-touch-icon.png">\n' +
      '<link rel="preload" href="assets/fonts/big-shoulders-display-900.woff2" as="font" type="font/woff2" crossorigin>\n' +
      '<link rel="preload" href="assets/fonts/instrument-sans-400.woff2" as="font" type="font/woff2" crossorigin>\n' +
      '<script>try{var t=localStorage.getItem("vava-theme");if(t)document.documentElement.setAttribute("data-theme",t)}catch(e){}</script>\n' +
      '<link rel="stylesheet" href="css/style.css">\n' +
      '<script type="application/ld+json">' + jsonLd(d, key) + '</script>\n' +
      '</head>\n<body data-page="' + key + '">\n' + header(d, key) + '\n<main id="main">\n' + r.body + '\n</main>\n' + footer(d) +
      '\n<script src="js/render.js" defer></script>\n<script src="js/site.js" defer></script>\n</body>\n</html>\n';
  }

  function sitemap(d) {
    var date = String(d.updated || '').slice(0, 10);
    var urls = navPages(d).map(function (p) {
      return '  <url><loc>' + esc(abs(d, p.file === 'index.html' ? '' : p.file)) + '</loc><lastmod>' + date + '</lastmod></url>';
    }).join('\n');
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls + '\n</urlset>\n';
  }
  function robots(d) {
    return 'User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ' + abs(d, 'sitemap.xml') + '\n';
  }
  function allPages(d) {
    var keys = PAGES.map(function (p) { return p.key; }).concat(['notfound']), out = {};
    keys.forEach(function (k) { var def = pageDef(k); out[def ? def.file : '404.html'] = renderDocument(k, d); });
    out['sitemap.xml'] = sitemap(d);
    out['robots.txt'] = robots(d);
    return out;
  }

  return { PAGES: PAGES, esc: esc, renderPage: renderPage, renderDocument: renderDocument, sitemap: sitemap, robots: robots, allPages: allPages, navPages: navPages, hasVideos: hasVideos };
});
