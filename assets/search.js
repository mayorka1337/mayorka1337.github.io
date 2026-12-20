/* =====================================================================
   Recherche du site (Stat Lab + IA & ML) — assets/search.js
   ---------------------------------------------------------------------
   • Bouton « Chercher » dans la barre des jeux, bouton flottant ailleurs.
   • Raccourcis : « / » ou Ctrl+K. Sélectionne un mot → bulle « Chercher ».
   • Résultats en deux groupes : « Où c'est expliqué », puis
     « Où le mot apparaît ».
   • Un clic ouvre le niveau, la section, le défi ou la mission exacte et
     surligne le mot (barre ▲ ▼ pour passer d'une occurrence à l'autre).
   L'index (assets/search-index.js) est généré par
   tools/build_search_index.py : relance-le après chaque changement.
   ===================================================================== */
(function () {
  'use strict';
  if (window.SX_DISABLE || window.__sxLoaded) return;
  window.__sxLoaded = true;

  var IDX_V = 'cbfabe5a9a';
  var SCRIPT = document.currentScript || document.querySelector('script[src*="assets/search.js"]');
  if (!SCRIPT || !SCRIPT.src) return;
  var ROOT = new URL('..', SCRIPT.src).href;
  var COURSE = SCRIPT.getAttribute('data-course') || '';
  var REL = relPath(location.href);
  var HAS_HL = !!(window.CSS && CSS.highlights && typeof window.Highlight === 'function');
  var REDUCED = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var ICON = '<svg class="sx-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.3"/><path d="M15.6 15.6 21 21" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>';

  function relPath(href) {
    var here = href.split('#')[0].split('?')[0];
    var r = here.indexOf(ROOT) === 0 ? decodeURIComponent(here.slice(ROOT.length)) : here;
    if (r === '' || r.slice(-1) === '/') r += 'index.html';
    else if (!/\.[a-z0-9]+$/i.test(r)) r += '.html';
    return r;
  }

  /* ------------------------------------------------------------------
     Petits outils
     ------------------------------------------------------------------ */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function make(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function getStore(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function setStore(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } }
  function toInt(x) { var n = parseInt(x, 10); return isNaN(n) ? -1 : n; }
  function isTyping(t) {
    if (!t || t.nodeType !== 1) return false;
    var tag = t.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
  }
  function isOurs(n) {
    var e = n && (n.nodeType === 1 ? n : n.parentElement);
    return !!(e && e.closest && e.closest('.sx-ui'));
  }
  function plural(n, one, many) { return n + ' ' + (n > 1 ? many : one); }

  /* ------------------------------------------------------------------
     Normalisation : sans accents ni majuscules (« ecart type » trouve
     « Écart-type »), mais le grec garde sa casse : Σ (somme) ≠ σ.
     ------------------------------------------------------------------ */
  var SPECIAL = { '∑': 'Σ', 'ς': 'σ', 'œ': 'oe', 'Œ': 'oe', 'æ': 'ae', 'Æ': 'ae', 'ß': 'ss', 'ø': 'o', 'Ø': 'o', 'ł': 'l', 'Ł': 'l', 'đ': 'd', 'Đ': 'd' };
  var SPECIAL_RE = /[∑ςœŒæÆßøØłŁđĐ]/g;
  var MACRON_RE = /[\u0304\u0305]/g;                 // x̄ → « xbar »
  var COMB_RE = /[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]/g;
  var NONWORD_RE = /[^\p{L}\p{N}]+/gu;
  var UPPER_RE = /[A-Z]/g;
  function lower(c) { return c.toLowerCase(); }
  function special(c) { return SPECIAL[c]; }
  function norm(s) {
    return String(s).replace(SPECIAL_RE, special).normalize('NFKD')
      .replace(MACRON_RE, 'bar').replace(COMB_RE, '')
      .replace(UPPER_RE, lower).replace(NONWORD_RE, ' ');
  }
  var NCACHE = Object.create(null);
  function normChar(ch) {
    var r = NCACHE[ch];
    if (r === undefined) { r = norm(ch); NCACHE[ch] = r; }
    return r;
  }
  /* même normalisation, caractère par caractère, avec la position d'origine
     de chaque caractère produit (pour surligner dans le texte d'origine) */
  function normMap(s) {
    var out = [], map = [];
    for (var i = 0; i < s.length;) {
      var cp = s.codePointAt(i), ch = String.fromCodePoint(cp), r = normChar(ch);
      for (var k = 0; k < r.length; k++) { out.push(r[k]); map.push(i); }
      i += ch.length;
    }
    map.push(s.length);
    return { n: out.join(''), map: map };
  }
  /* occurrences « début de mot » de chaque terme, étendues jusqu'à la fin du mot */
  function eachHit(n, terms, cb) {
    for (var t = 0; t < terms.length; t++) {
      var term = terms[t], i = 0;
      while ((i = n.indexOf(term, i)) !== -1) {
        if (i === 0 || n.charCodeAt(i - 1) === 32) {
          var j = i + term.length;
          while (j < n.length && n.charCodeAt(j) !== 32) j++;
          cb(i, j, t);
          i = j;
        } else i++;
      }
    }
  }
  function countHits(T, term, cap) {
    var n = 0, i = 0, L = term.length;
    while ((i = T.indexOf(term, i)) !== -1) {
      if (i === 0 || T.charCodeAt(i - 1) === 32) { if (++n >= cap) break; i += L; } else i++;
    }
    return n;
  }
  function allIn(T, terms) {
    for (var k = 0; k < terms.length; k++) if (!countHits(T, terms[k], 1)) return false;
    return true;
  }
  /* mots « utiles » d'un titre, et part de ces mots couverte par la recherche (0 à 1) */
  function words(nt) { return nt.trim().split(' ').filter(function (w) { return w && !STOP[w]; }); }
  function coverage(ws, terms) {
    if (!ws.length) return 0;
    var m = 0;
    for (var i = 0; i < ws.length; i++) {
      for (var k = 0; k < terms.length; k++) if (ws[i].indexOf(terms[k]) === 0) { m++; break; }
    }
    return m / ws.length;
  }
  function mergeSpans(sp) {
    sp.sort(function (a, b) { return a[0] - b[0] || b[1] - a[1]; });
    var out = [];
    sp.forEach(function (s) {
      var last = out[out.length - 1];
      if (last && s[0] <= last[1]) { if (s[1] > last[1]) last[1] = s[1]; } else out.push([s[0], s[1], s[2]]);
    });
    return out;
  }

  var STOP = {};
  'le la les l de des du d un une et ou en a au aux pour par sur dans est que qui ce se sa son ses avec the of'.split(' ').forEach(function (w) { STOP[w] = 1; });
  function parseQuery(raw) {
    raw = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    var nq = norm(raw).replace(/ +/g, ' ').trim();
    var all = nq ? nq.split(' ') : [];
    var terms = all.filter(function (t) { return !STOP[t]; });
    if (!terms.length) terms = all;
    var uniq = [];
    terms.forEach(function (t) { if (uniq.indexOf(t) < 0) uniq.push(t); });
    // « loi lois » : un terme qui commence un autre terme est inutile
    terms = uniq.filter(function (t) { return !uniq.some(function (u) { return u !== t && u.indexOf(t) === 0; }); });
    // plusieurs mots : on cherche d'abord l'expression entière (« loi normale », « drop_first »)
    var src = all.length > 1 ? '(?:^| )(' + all.map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('\\S* +') + '\\S*)' : '';
    return { raw: raw, nq: nq, terms: terms, phrase: all.length > 1 ? nq : '', pre: src ? new RegExp(src, 'g') : null, pre1: src ? new RegExp(src) : null };
  }
  /* occurrences à surligner : l'expression entière si elle est là, sinon chaque mot */
  function eachPhrase(n, re, cb) {
    re.lastIndex = 0;
    var m;
    while ((m = re.exec(n))) {
      var st = m.index + m[0].length - m[1].length;
      cb(st, st + m[1].length, 0);
      if (re.lastIndex <= m.index) re.lastIndex = m.index + 1;
    }
  }
  function spansOf(n, Q, mode) {
    var sp = [];
    if (mode !== 'terms' && Q.pre && Q.pre1.test(n)) eachPhrase(n, Q.pre, function (i, j, t) { sp.push([i, j, t]); });
    else if (mode !== 'phrase') eachHit(n, Q.terms, function (i, j, t) { sp.push([i, j, t]); });
    return sp;
  }

  /* ------------------------------------------------------------------
     Index : chargé à la première recherche
     ------------------------------------------------------------------ */
  var IDX = null, idxPromise = null;
  function loadIndex() {
    if (IDX) return Promise.resolve(IDX);
    if (idxPromise) return idxPromise;
    idxPromise = new Promise(function (resolve, reject) {
      if (window.SX_INDEX) { resolve(); return; }
      var s = document.createElement('script');
      s.src = ROOT + 'assets/search-index.js?v=' + IDX_V;
      s.async = true;
      s.onload = function () { window.SX_INDEX ? resolve() : reject(new Error('index vide')); };
      s.onerror = function () { reject(new Error('index introuvable')); };
      document.head.appendChild(s);
    }).then(function () { IDX = prepare(window.SX_INDEX); return IDX; }, function (e) { idxPromise = null; throw e; });
    return idxPromise;
  }
  function prepare(raw) {
    var pages = raw.pages.map(function (p, i) { return { i: i, path: p[0], course: p[1], name: p[2], kind: p[3] }; });
    var targets = raw.targets.map(function (t, i) {
      var nt = ' ' + norm(t[3]).replace(/ +/g, ' ').trim() + ' ';
      return { i: i, page: pages[t[0]], hash: t[1], label: t[2], title: t[3], group: t[4], fiche: t[5], ntitle: nt, tw: words(nt), blocks: [], exo: t[1].indexOf('#m-') === 0 };
    });
    var blocks = raw.blocks.map(function (b, i) {
      var o = { i: i, t: targets[b[0]], s: b[1], q: b[2], kind: b[3], label: b[4], title: b[5], text: b[6], defs: b[7] };
      o.nt = ' ' + norm(o.title ? o.title + '\n' + o.text : o.text) + ' ';
      o.nbt = o.title ? ' ' + norm(o.title).replace(/ +/g, ' ').trim() + ' ' : '';
      o.bw = words(o.nbt);
      o.ndefs = o.defs.map(function (d) { return ' ' + norm(d).replace(/ +/g, ' ').trim() + ' '; });
      o.dw = o.ndefs.map(words);
      o.t.blocks.push(o);
      return o;
    });
    // lien « Revoir la fiche » des jeux IA & ML → titre de la section de fiche
    targets.forEach(function (t) {
      if (!t.fiche) return;
      var dir = t.page.path.replace(/[^/]*$/, ''), fp = dir + 'fiche.html';
      var ft = targets.filter(function (x) { return x.page.path === fp && x.hash === t.fiche; })[0];
      t.ficheUrl = fp; t.ficheTitle = ft ? ft.title : 'la fiche'; t.ficheT = ft || null;
    });
    var cur = pages.filter(function (p) { return p.path === REL; })[0] || null;
    if (!COURSE && cur) COURSE = cur.course;
    return { pages: pages, targets: targets, blocks: blocks, courses: raw.courses || {}, cur: cur, vocab: null };
  }

  /* ------------------------------------------------------------------
     Recherche et classement
     ------------------------------------------------------------------ */
  var KW = { fiche: 7, learn: 6, formula: 5, trap: 4, derive: 4, head: 3, copy: 3, steps: 3, corr: 3, chain: 2, fill: 2, hunt: 2, widget: 1, quiz: 1, iaq: 1, mstep: 1 };
  var EXPL = { fiche: 1, learn: 1, formula: 1, trap: 1, derive: 1, head: 1 };
  function runSearch(Q) {
    var map = new Map(), list = [], terms = Q.terms, nqs = ' ' + Q.nq + ' ';
    for (var bi = 0; bi < IDX.blocks.length; bi++) {
      var b = IDX.blocks[bi], n = 0, ok = true;
      for (var k = 0; k < terms.length; k++) {
        var c = countHits(b.nt, terms[k], 40);
        if (!c) { ok = false; break; }
        n += c;
      }
      if (!ok) continue;
      // définition : « Terme : … » ; plus le terme défini ressemble à la recherche, mieux c'est
      var def = 0;
      for (var d = 0; d < b.ndefs.length; d++) {
        if (!allIn(b.ndefs[d], terms)) continue;
        var dv = 8 + 16 * coverage(b.dw[d], terms) + (b.ndefs[d] === nqs ? 6 : 0);
        if (dv > def) def = dv;
      }
      var st = b.nbt && allIn(b.nbt, terms) ? 4 + 8 * coverage(b.bw, terms) : 0;
      var ph = Q.pre1 ? Q.pre1.test(b.nt) : false;
      var sc = Math.min(12, 4 * Math.log2(1 + n)) + (KW[b.kind] || 1) + def + st + (ph ? 8 : 0);
      var hit = { b: b, sc: sc, n: n, expl: !!((def || st) && EXPL[b.kind]) };
      var r = map.get(b.t);
      if (!r) { r = { t: b.t, hits: [] }; map.set(b.t, r); list.push(r); }
      r.hits.push(hit);
    }
    list.forEach(function (r) {
      var t = r.t;
      r.hits.sort(function (x, y) { return y.sc - x.sc || x.b.i - y.b.i; });
      var th = allIn(t.ntitle, terms);
      var te = th && (Q.pre1 ? Q.pre1.test(t.ntitle) : t.ntitle.indexOf(nqs) >= 0);
      r.expl = (th && !t.exo) || r.hits.some(function (h) { return h.expl; });
      r.show = (r.expl && r.hits.filter(function (h) { return h.expl; })[0]) || r.hits[0];
      // le cours qu'on est en train de travailler passe devant (mêmes notations)
      r.score = r.hits[0].sc + (th ? 12 + 22 * coverage(t.tw, terms) : 0) + (te ? 8 : 0) + Math.min(6, 2 * (r.hits.length - 1)) +
        (IDX.cur && t.page === IDX.cur ? 6 : 0) + (COURSE && t.page.course === COURSE ? 15 : 0);
    });
    list.sort(function (a, b) { return b.score - a.score || a.t.i - b.t.i; });
    return list;
  }

  /* extrait de texte autour du mot, avec le mot en <mark> */
  function snippet(text, Q, before, total) {
    before = before || 55; total = total || 230;
    var m = normMap(text), spans = spansOf(m.n, Q).slice(0, 400).map(function (x) { return [m.map[x[0]], m.map[x[1]], x[2]]; });
    if (!spans.length) return esc(text.slice(0, total).replace(/\n/g, ' · ')) + (text.length > total ? '…' : '');
    spans = mergeSpans(spans);
    // fenêtre qui contient le plus de termes différents
    var best = 0, bestN = -1;
    for (var a = 0; a < spans.length && a < 60; a++) {
      var seen = {}, cnt = 0;
      for (var z = a; z < spans.length && spans[z][0] < spans[a][0] + total - before; z++) if (!seen[spans[z][2]]) { seen[spans[z][2]] = 1; cnt++; }
      if (cnt > bestN) { bestN = cnt; best = a; }
    }
    var start = Math.max(0, spans[best][0] - before), end = Math.min(text.length, start + total);
    if (start > 0) { var sp = text.indexOf(' ', start); if (sp > -1 && sp < spans[best][0]) start = sp + 1; }
    if (end < text.length) { var sp2 = text.lastIndexOf(' ', end); if (sp2 > spans[best][1]) end = sp2; }
    var out = start > 0 ? '… ' : '', pos = start;
    spans.forEach(function (s) {
      if (s[1] <= start || s[0] >= end) return;
      var a0 = Math.max(s[0], start), a1 = Math.min(s[1], end);
      out += esc(text.slice(pos, a0).replace(/\n/g, ' · ')) + '<mark>' + esc(text.slice(a0, a1)) + '</mark>';
      pos = a1;
    });
    out += esc(text.slice(pos, end).replace(/\n/g, ' · ')) + (end < text.length ? ' …' : '');
    return out;
  }

  /* propositions quand rien n'est trouvé (fautes de frappe) */
  function vocab() {
    if (IDX.vocab) return IDX.vocab;
    var counts = new Map(), surf = new Map(), cache = new Map();
    IDX.blocks.forEach(function (b) {
      var words = (b.title + ' ' + b.text).match(/[\p{L}\p{N}]{3,}/gu) || [];
      words.forEach(function (w) {
        var lw = w.toLowerCase(), n = cache.get(lw);
        if (n === undefined) { n = norm(lw).trim(); cache.set(lw, n); }
        if (n.length < 3 || n.indexOf(' ') >= 0) return;
        counts.set(n, (counts.get(n) || 0) + 1);
        if (!surf.has(n)) surf.set(n, lw);
      });
    });
    IDX.vocab = { counts: counts, surf: surf };
    return IDX.vocab;
  }
  function dist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var prev2 = null, prev = [], cur;
    for (var j = 0; j <= b.length; j++) prev[j] = j;
    for (var i = 1; i <= a.length; i++) {
      cur = [i];
      var rowMin = i;
      for (var k = 1; k <= b.length; k++) {
        var cost = a[i - 1] === b[k - 1] ? 0 : 1;
        var v = Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + cost);
        if (prev2 && i > 1 && k > 1 && a[i - 1] === b[k - 2] && a[i - 2] === b[k - 1]) v = Math.min(v, prev2[k - 2] + 1);
        cur[k] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > max) return max + 1;
      prev2 = prev; prev = cur;
    }
    return prev[b.length];
  }
  function suggest(Q) {
    var V = vocab(), out = [];
    var bad = Q.terms.filter(function (t) { return !IDX.blocks.some(function (b) { return countHits(b.nt, t, 1); }); });
    if (!bad.length) return out;
    var t = bad[0], max = t.length <= 4 ? 1 : 2, cands = [];
    V.counts.forEach(function (c, w) {
      if (w === t) return;
      var d = dist(t, w.length > t.length + 2 ? w.slice(0, t.length + 2) : w, max);
      if (d <= max) cands.push([d, -c, w]);
    });
    cands.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    cands.slice(0, 4).forEach(function (c) {
      var word = V.surf.get(c[2]) || c[2];
      var q = Q.terms.length === 1 ? word : Q.nq.split(' ').map(function (x) { return x === t ? word : x; }).join(' ');
      if (out.indexOf(q) < 0) out.push(q);
    });
    return out.slice(0, 3);
  }
  function examples() {
    var pool = [], seen = {};
    IDX.blocks.forEach(function (b) {
      if (!(b.kind === 'fiche' || b.kind === 'learn' || b.kind === 'formula')) return;
      if (COURSE && b.t.page.course !== COURSE) return;
      b.defs.forEach(function (d) {
        var k = norm(d).trim();
        if (d.length < 4 || d.length > 22 || seen[k] || !/^\p{L}[\p{L}'’ -]*$/u.test(d) || d.split(' ').length > 3) return;
        seen[k] = 1; pool.push(d);
      });
    });
    for (var i = pool.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var x = pool[i]; pool[i] = pool[j]; pool[j] = x; }
    return pool.slice(0, 8);
  }

  /* ------------------------------------------------------------------
     Liens vers un résultat
     ------------------------------------------------------------------ */
  function urlFor(t, b, Q, page, hash) {
    var ps = ['sx=' + encodeURIComponent(Q.raw)];
    if (b) {
      if (b.s >= 0) ps.push('sxs=' + b.s);
      if (b.q >= 0 && t.page.kind === 'stat-game') ps.push('sxq=' + b.q);
      if (b.kind) ps.push('sxk=' + b.kind);
    }
    return ROOT + (page || t.page.path) + '?' + ps.join('&') + (hash !== undefined ? hash : t.hash || '');
  }
  function recent() { var r = getStore('sx-recent'); return Array.isArray(r) ? r.filter(function (x) { return typeof x === 'string'; }) : []; }
  function addRecent(q) {
    if (!q) return;
    var r = recent().filter(function (x) { return norm(x).trim() !== norm(q).trim(); });
    r.unshift(q); setStore('sx-recent', r.slice(0, 8));
  }

  /* ------------------------------------------------------------------
     Panneau de recherche
     ------------------------------------------------------------------ */
  var ov, pn, inp, clr, flt, bodyEl, stat, lastFocus = null, view = [], active = -1, lastQ = null;
  var scope = 'all', limE = 5, limM = 8, inputT = 0;
  function buildPanel() {
    if (ov) return;
    ov = make('div', 'sx-ui sx-ov');
    ov.hidden = true;
    ov.innerHTML =
      '<div class="sx-pn" role="dialog" aria-modal="true" aria-label="Chercher dans le cours">' +
        '<div class="sx-hd">' + ICON +
          '<input class="sx-in" type="search" placeholder="Chercher un mot : variance, Σ, gradient…" aria-label="Mot à chercher" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">' +
          '<button type="button" class="sx-btn sx-clr" aria-label="Effacer" hidden>Effacer</button>' +
          '<button type="button" class="sx-btn sx-x" aria-label="Fermer la recherche">Fermer</button>' +
        '</div>' +
        '<div class="sx-flt" role="group" aria-label="Filtrer par cours" hidden></div>' +
        '<div class="sx-body"></div>' +
        '<p class="sx-vh" aria-live="polite"></p>' +
        '<div class="sx-ft"><span><kbd>↑</kbd> <kbd>↓</kbd> choisir</span><span><kbd>Entrée</kbd> ouvrir</span><span><kbd>Ctrl</kbd>+clic : nouvel onglet</span><span><kbd>Échap</kbd> fermer</span></div>' +
      '</div>';
    document.body.appendChild(ov);
    pn = ov.querySelector('.sx-pn'); inp = ov.querySelector('.sx-in'); clr = ov.querySelector('.sx-clr');
    flt = ov.querySelector('.sx-flt'); bodyEl = ov.querySelector('.sx-body'); stat = ov.querySelector('.sx-vh');
    ov.addEventListener('mousedown', function (e) { if (e.target === ov) closePanel(); });
    ov.querySelector('.sx-x').addEventListener('click', function () { closePanel(); });
    clr.addEventListener('click', function () { inp.value = ''; inp.focus(); update(); });
    inp.addEventListener('input', function () { clearTimeout(inputT); inputT = setTimeout(function () { limE = 5; limM = 8; update(); }, 90); });
    inp.addEventListener('keydown', onInputKey);
    pn.addEventListener('keydown', trapTab);
    flt.addEventListener('click', function (e) {
      var b = e.target.closest('.sx-f'); if (!b) return;
      scope = b.getAttribute('data-c'); limE = 5; limM = 8; update();
    });
    bodyEl.addEventListener('click', onBodyClick);
    bodyEl.addEventListener('mousemove', function (e) {
      var r = e.target.closest('.sx-r'); if (!r) return;
      var i = +r.getAttribute('data-i'); if (i !== active) { active = i; markActive(false); }
    });
  }
  function panelOpen() { return !!(ov && !ov.hidden); }
  function openPanel(q) {
    buildPanel();
    hideChip();
    if (q) inp.value = q;
    if (panelOpen()) { update(); inp.focus(); return; }
    lastFocus = document.activeElement;
    theme(ov);
    ov.hidden = false;
    lockScroll(true);
    try { inp.focus({ preventScroll: true }); } catch (e) { inp.focus(); }
    inp.select();
    if (!IDX) bodyEl.innerHTML = '<p class="sx-tip">Chargement de l’index…</p>';
    loadIndex().then(function () { if (panelOpen()) update(); }, function () {
      bodyEl.innerHTML = '<p class="sx-none">Impossible de charger l’index de recherche (<code>assets/search-index.js</code>). Vérifie ta connexion, puis réessaie.</p>';
    });
  }
  function closePanel(navigating) {
    if (!panelOpen()) return;
    ov.hidden = true;
    lockScroll(false);
    if (!navigating && lastFocus && lastFocus.focus && document.contains(lastFocus)) { try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* rien */ } }
  }
  function lockScroll(on) {
    var de = document.documentElement;
    if (on) {
      var sw = window.innerWidth - de.clientWidth;
      de.classList.add('sx-lock');
      if (sw > 0) document.body.style.paddingRight = sw + 'px';
    } else {
      de.classList.remove('sx-lock');
      document.body.style.paddingRight = '';
    }
  }
  function trapTab(e) {
    if (e.key !== 'Tab') return;
    var f = [].slice.call(pn.querySelectorAll('input, button:not([hidden]), a[href]')).filter(function (x) { return x.offsetParent !== null; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  function onInputKey(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!view.length) return;
      e.preventDefault();
      active = e.key === 'ArrowDown' ? (active + 1) % view.length : (active - 1 + view.length) % view.length;
      markActive(true);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(inputT);
      if (!IDX) return;
      if (!lastQ || lastQ.raw !== parseQuery(inp.value).raw) update();
      var r = view[active >= 0 ? active : 0];
      if (r) go(r.t, r.show.b, e);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closePanel();
    }
  }
  function markActive(scroll) {
    [].forEach.call(bodyEl.querySelectorAll('.sx-r'), function (el) {
      var on = +el.getAttribute('data-i') === active;
      el.classList.toggle('sx-on', on);
      if (on && scroll) el.scrollIntoView({ block: 'nearest' });
    });
  }
  function onBodyClick(e) {
    var s = e.target.closest('.sx-s');
    if (s) { inp.value = s.getAttribute('data-q'); limE = 5; limM = 8; update(); inp.focus(); return; }
    var more = e.target.closest('.sx-more');
    if (more) { if (more.getAttribute('data-g') === 'e') limE += 10; else limM += 15; update(true); return; }
    var a = e.target.closest('a[data-t]');
    if (a) {
      var t = IDX.targets[+a.getAttribute('data-t')], bi = a.getAttribute('data-b');
      go(t, bi ? IDX.blocks[+bi] : null, e, a.getAttribute('href'));
      return;
    }
    var row = e.target.closest('.sx-r');
    if (row && !e.target.closest('a, button')) { var r = view[+row.getAttribute('data-i')]; if (r) go(r.t, r.show.b, e); }
  }

  function update(keepScroll) {
    if (!IDX || !ov) return;
    var Q = parseQuery(inp.value);
    clr.hidden = !inp.value;
    lastQ = Q;
    view = []; active = -1;
    if (!Q.terms.length) { flt.hidden = true; renderEmpty(); stat.textContent = ''; return; }
    var res = runSearch(Q);
    var counts = { stat: 0, iaml: 0 };
    res.forEach(function (r) { counts[r.t.page.course] = (counts[r.t.page.course] || 0) + 1; });
    var courses = Object.keys(counts).filter(function (c) { return counts[c]; });
    if (courses.length > 1) {
      flt.hidden = false;
      flt.innerHTML = [['all', 'Tout', res.length]].concat(courses.map(function (c) { return [c, IDX.courses[c] || c, counts[c]]; }))
        .map(function (f) { return '<button type="button" class="sx-f" data-c="' + f[0] + '" aria-pressed="' + (scope === f[0]) + '">' + esc(f[1]) + ' <span>' + f[2] + '</span></button>'; }).join('');
    } else { flt.hidden = true; }
    var list = scope === 'all' || courses.indexOf(scope) < 0 ? res : res.filter(function (r) { return r.t.page.course === scope; });
    var ex = list.filter(function (r) { return r.expl; }), me = list.filter(function (r) { return !r.expl; });
    var h = '';
    if (ex.length) h += group('📘 Où c’est expliqué', ex, 0, limE, 'e', Q);
    if (me.length) h += group('🔎 Où le mot apparaît', me, Math.min(ex.length, limE), limM, 'm', Q);
    view = ex.slice(0, limE).concat(me.slice(0, limM));
    if (!list.length) h = noneHTML(Q);
    var st = bodyEl.scrollTop;
    bodyEl.innerHTML = h;
    bodyEl.scrollTop = keepScroll ? st : 0;
    active = view.length ? 0 : -1;
    markActive(false);
    stat.textContent = list.length ? plural(list.length, 'résultat', 'résultats') : 'Aucun résultat';
  }
  function group(title, items, start, lim, key, Q) {
    var h = '<section class="sx-g"><h3 class="sx-gh">' + title + ' <span>' + items.length + '</span></h3>';
    items.slice(0, lim).forEach(function (r, i) { h += resultHTML(r, start + i, Q); });
    if (items.length > lim) h += '<button type="button" class="sx-more" data-g="' + key + '">Voir ' + Math.min(items.length - lim, key === 'e' ? 10 : 15) + ' de plus (' + (items.length - lim) + ' restants)</button>';
    return h + '</section>';
  }
  function resultHTML(r, idx, Q) {
    var t = r.t, p = t.page, b = r.show.b;
    var icon = p.kind === 'static' ? '📘' : t.exo ? '🎯' : '🎮';
    var crumb = esc(p.name) + (t.label ? ' › ' + esc(t.label) : '') + (t.group ? ' · ' + esc(t.group) : '');
    var tag = (!COURSE || p.course !== COURSE) ? '<span class="sx-tag sx-c-' + esc(p.course) + '">' + esc(IDX.courses[p.course] || p.course) + '</span>' : '';
    var lab = (b.label && (p.kind !== 'static')) ? '<b class="sx-bl">' + esc(b.label) + (b.title && b.kind !== 'quiz' ? ' · ' + esc(b.title) : '') + '</b> ' : '';
    return '<div class="sx-r" data-i="' + idx + '">' +
      '<span class="sx-ic" aria-hidden="true">' + icon + '</span>' +
      '<span class="sx-rb">' +
        '<span class="sx-crumb">' + tag + crumb + '</span>' +
        '<a class="sx-main" href="' + esc(urlFor(t, b, Q)) + '" data-t="' + t.i + '" data-b="' + b.i + '">' + esc(t.title || p.name) + '</a>' +
        '<span class="sx-sn">' + lab + snippet(b.text, Q) + '</span>' +
        chipsHTML(r, Q) +
      '</span></div>';
  }
  function chipsHTML(r, Q) {
    var t = r.t, p = t.page, out = [];
    function link(b, label, title) {
      return '<a class="sx-chip" href="' + esc(urlFor(t, b, Q)) + '" data-t="' + t.i + '" data-b="' + (b ? b.i : '') + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(label) + '</a>';
    }
    if (p.kind === 'stat-game') {
      var hs = r.hits.filter(function (h) { return h !== r.show; }).sort(function (a, b) { return a.b.s - b.b.s || a.b.q - b.b.q; });
      hs.slice(0, 5).forEach(function (h) { out.push(link(h.b, h.b.label + (h.n > 1 ? ' ×' + h.n : ''), h.b.title)); });
      if (hs.length > 5) out.push('<span class="sx-chip">+' + (hs.length - 5) + '</span>');
    } else if (p.kind === 'iaml-game') {
      var nq = 0, ns = 0, corr = null;
      r.hits.forEach(function (h) { if (h.b.kind === 'iaq') nq++; if (h.b.kind === 'mstep') ns++; if (h.b.kind === 'corr') corr = h; });
      if (corr && corr !== r.show) out.push(link(corr.b, '✅ Correction'));
      if (ns) out.push('<span class="sx-chip">🧭 dans ' + plural(ns, 'étape', 'étapes') + '</span>');
      if (nq) out.push('<span class="sx-chip">🎲 dans ' + plural(nq, 'défi', 'défis') + '</span>');
    }
    if (t.ficheT) {
      var ft = t.ficheT, fb = ft.blocks[0];
      out.push('<a class="sx-chip sx-chip-f" href="' + esc(urlFor(ft, fb, Q)) + '" data-t="' + ft.i + '" data-b="' + (fb ? fb.i : '') + '" title="Ouvrir l’explication dans la fiche">📘 Fiche : ' + esc(t.ficheTitle) + '</a>');
    } else if (t.ficheUrl) {
      out.push('<a class="sx-chip sx-chip-f" href="' + esc(urlFor(t, null, Q, t.ficheUrl, t.fiche)) + '" title="Ouvrir la fiche">📘 Fiche : ' + esc(t.ficheTitle) + '</a>');
    }
    return out.length ? '<span class="sx-chips">' + out.join('') + '</span>' : '';
  }
  function chipBtn(q) { return '<button type="button" class="sx-s" data-q="' + esc(q) + '">' + esc(q) + '</button>'; }
  function renderEmpty() {
    var h = '', rec = recent(), ex = examples();
    if (rec.length) h += '<section class="sx-g"><h3 class="sx-gh">Recherches récentes</h3><div class="sx-sugg">' + rec.map(chipBtn).join('') + '</div></section>';
    if (ex.length) h += '<section class="sx-g"><h3 class="sx-gh">Des mots du cours à essayer</h3><div class="sx-sugg">' + ex.map(chipBtn).join('') + '</div></section>';
    h += '<p class="sx-tip">Tape un mot (pas besoin des accents ni de la fin du mot : « proba » trouve « probabilité »). ' +
      'Astuce : <b>sélectionne un mot</b> dans la page (double-clic, ou appui long sur téléphone), puis touche la bulle <b>Chercher</b>.</p>';
    bodyEl.innerHTML = h;
  }
  function noneHTML(Q) {
    var sg = suggest(Q);
    return '<div class="sx-none"><p>Aucun résultat pour « <b>' + esc(Q.raw) + '</b> ».</p>' +
      (sg.length ? '<p>Tu voulais peut-être dire :</p><div class="sx-sugg">' + sg.map(chipBtn).join('') + '</div>'
        : '<p>Essaie un mot plus court, ou seulement le début du mot.</p>') + '</div>';
  }

  /* ------------------------------------------------------------------
     Aller au résultat
     ------------------------------------------------------------------ */
  var pending = null;
  function go(t, b, e, href) {
    var Q = lastQ || parseQuery(inp.value);
    addRecent(Q.raw);
    if (e && (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1)) {
      if (e.type === 'keydown') window.open(href || urlFor(t, b, Q), '_blank');
      return;                                   // nouvel onglet : le navigateur s'en charge
    }
    if (e && e.preventDefault) e.preventDefault();
    var url = href || urlFor(t, b, Q);
    var a = { q: Q.raw, s: b ? b.s : -1, qi: b && t.page.kind === 'stat-game' ? b.q : -1, k: b ? b.kind : '' };
    var same = relPath(url) === REL;
    if (!same) { closePanel(true); location.href = url; return; }
    closePanel(true);
    var hash = '#' + url.split('#').slice(1).join('#');
    if (hash === '#') hash = '';
    if (hash && hash !== location.hash) { pending = a; location.hash = hash; return; }
    if (!hash && location.hash) {
      try { history.pushState(null, '', location.pathname + location.search); } catch (x) { /* rien */ }
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    if (document.getElementById('data') && hash) {   // jeu IA & ML : on réaffiche l'écran du niveau
      pending = a;
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      return;
    }
    arrive(a);
  }
  function onHash() {
    if (!pending) return;
    var a = pending; pending = null;
    setTimeout(function () { arrive(a); }, 30);
  }
  function readArrival() {
    var sp;
    try { sp = new URLSearchParams(location.search); } catch (e) { return null; }
    var q = sp.get('sx');
    if (!q) return null;
    var a = { q: q, s: toInt(sp.get('sxs')), qi: toInt(sp.get('sxq')), k: sp.get('sxk') || '' };
    ['sx', 'sxs', 'sxq', 'sxk'].forEach(function (k) { sp.delete(k); });
    var rest = sp.toString();
    try { history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash); } catch (e) { /* rien */ }
    return a;
  }

  /* ------------------------------------------------------------------
     Surlignage dans la page + barre ▲ ▼
     ------------------------------------------------------------------ */
  var FB = null, fbEl = null, mo = null, moT = 0, userScrolled = false;
  function scopeRoot() { return document.getElementById('app') || document.body; }
  function headerH() {
    var h = document.querySelector('#app > header.top, #app > header.topbar, nav.navrow');
    if (!h) return 0;
    var r = h.getBoundingClientRect();
    return r.top <= 1 ? r.bottom : 0;
  }
  function targetBox(a) {
    var hash = location.hash, el = null;
    if (document.getElementById('secs')) {                       // jeux Stat Lab
      if (a.s >= 0) {
        var card = document.querySelectorAll('#secs > section.card')[a.s];
        if (card && a.qi >= 0) {
          var qs = [].filter.call(card.children, function (x) { return x.classList.contains('q'); });
          if (qs[a.qi]) return { el: qs[a.qi], nodes: [qs[a.qi]] };
        }
        if (card) return { el: card, nodes: [card] };
      }
      el = document.querySelector('.lv-head');
      return el ? { el: el, nodes: [el, document.querySelector('.qfocus')].filter(Boolean) } : null;
    }
    if (document.getElementById('data') && /^#(l|m)-/.test(hash)) { // jeux IA & ML
      if (a.k === 'corr' && document.querySelector('#corrbox .corr')) el = document.getElementById('corrbox');
      else el = document.querySelector('#app section.intro .wrap') || document.querySelector('#app section.intro');
      return el ? { el: el, nodes: [el] } : null;
    }
    if (hash.length > 1) {                                       // fiches
      try { el = document.getElementById(decodeURIComponent(hash.slice(1))); } catch (e) { el = null; }
      if (!el) return null;
      if (/^H[2-4]$/.test(el.tagName) && !el.closest('article')) {
        var nodes = [el];
        for (var n = el.nextElementSibling; n && !/^H[2-4]$/.test(n.tagName) && !n.querySelector('h2[id], h3[id]'); n = n.nextElementSibling) nodes.push(n);
        return { el: el, nodes: nodes };
      }
      return { el: el, nodes: [el] };
    }
    if (a.k === 'fiche') { el = document.querySelector('header'); return el ? { el: el, nodes: [el] } : null; }
    return null;
  }
  function boxHas(box, node) {
    for (var i = 0; i < box.nodes.length; i++) if (box.nodes[i] === node || box.nodes[i].contains(node)) return true;
    return false;
  }
  function collectRanges(root, Q) {
    if (Q.pre) {
      var ph = collectRangesMode(root, Q, 'phrase');
      if (ph.length) return ph;
    }
    return collectRangesMode(root, Q, 'terms');
  }
  function collectRangesMode(root, Q, mode) {
    var out = [];
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        var p = n.parentElement;
        if (!p || !/\S/.test(n.nodeValue)) return NodeFilter.FILTER_REJECT;
        if (p.closest('script, style, noscript, textarea, select, svg, .sx-ui')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var n;
    while ((n = w.nextNode())) {
      var m = normMap(n.nodeValue), sp = spansOf(m.n, Q, mode).map(function (x) { return [m.map[x[0]], m.map[x[1]]]; });
      if (!sp.length) continue;
      mergeSpans(sp).forEach(function (s) {
        var r = document.createRange();
        r.setStart(n, s[0]); r.setEnd(n, s[1]);
        out.push(r);
      });
    }
    return out;
  }
  function isVisible(r) {
    var rs = r.getClientRects();
    if (!rs.length) return false;
    var e = r.startContainer.parentElement;
    return !(e && e.closest('[hidden], details:not([open]) > :not(summary)'));
  }
  function arrive(a) {
    var Q = parseQuery(a.q);
    if (!Q.terms.length) return;
    if (a.k === 'corr') {
      var cb = document.getElementById('corr');
      if (cb && !document.querySelector('#corrbox .corr')) cb.click();
    }
    clearFind(true);
    FB = { Q: Q, a: a, box: targetBox(a), items: [], cur: -1, visBox: 0, hidRanges: [] };
    showFindBar();
    scan(true);
    if (FB.box) flash(FB.box.el);
    watch(true);
    userScrolled = false;
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (FB && !userScrolled && FB.items[FB.cur]) scrollToItem(FB.items[FB.cur], false); });
  }
  function scan(first) {
    if (!FB) return;
    if (FB.box && !document.contains(FB.box.el)) FB.box = null;   // l'écran a changé
    unpaint();
    var box = FB.box, all = collectRanges(scopeRoot(), FB.Q), vis = [], visBox = 0, hid = [];
    all.forEach(function (r) {
      var v = isVisible(r), inBox = box && boxHas(box, r.startContainer);
      if (v) { vis.push(r); if (inBox) visBox++; } else if (inBox) hid.push(r);
    });
    FB.visBox = visBox; FB.hidRanges = hid;
    if (HAS_HL) FB.items = vis;
    else FB.items = wrapMarks(box ? vis.filter(function (r) { return boxHas(box, r.startContainer); }) : vis);
    if (first || FB.cur >= FB.items.length) {
      FB.cur = -1;
      for (var i = 0; i < FB.items.length; i++) {
        var node = HAS_HL ? FB.items[i].startContainer : FB.items[i];
        if (!box || boxHas(box, node)) { FB.cur = i; break; }
      }
    }
    paint();
    if (first) {
      if (FB.cur >= 0) scrollToItem(FB.items[FB.cur], false);
      else if (box) scrollToEl(box.el);
    }
    updateFindBar();
  }
  function paint() {
    if (!FB) return;
    if (HAS_HL) {
      try {
        CSS.highlights.set('sx-hit', new Highlight(...FB.items));
        CSS.highlights.set('sx-cur', FB.cur >= 0 ? new Highlight(FB.items[FB.cur]) : new Highlight());
      } catch (e) { /* rien */ }
    } else {
      FB.items.forEach(function (m, i) { m.classList.toggle('sx-cur', i === FB.cur); });
    }
  }
  function unpaint() {
    if (HAS_HL) { try { CSS.highlights.delete('sx-hit'); CSS.highlights.delete('sx-cur'); } catch (e) { /* rien */ } }
    else {
      [].forEach.call(document.querySelectorAll('mark.sx-mark'), function (m) {
        var p = m.parentNode; if (!p) return;
        while (m.firstChild) p.insertBefore(m.firstChild, m);
        p.removeChild(m); p.normalize();
      });
    }
  }
  /* navigateurs sans « CSS Custom Highlight » : balises <mark> */
  function wrapMarks(ranges) {
    var marks = [];
    for (var i = ranges.length - 1; i >= 0; i--) {
      try { var mk = document.createElement('mark'); mk.className = 'sx-mark'; ranges[i].surroundContents(mk); marks.unshift(mk); } catch (e) { /* rien */ }
    }
    return marks;
  }
  function scrollToItem(it, smooth) {
    var r = it.getBoundingClientRect();
    var top = window.scrollY + r.top - Math.max(headerH() + 24, window.innerHeight * 0.3);
    window.scrollTo({ top: Math.max(0, top), behavior: smooth && !REDUCED ? 'smooth' : 'instant' });
  }
  function scrollToEl(el) {
    var r = el.getBoundingClientRect();
    window.scrollTo({ top: Math.max(0, window.scrollY + r.top - headerH() - 16), behavior: 'instant' });
  }
  function flash(el) {
    el.classList.remove('sx-flash'); void el.offsetWidth; el.classList.add('sx-flash');
    setTimeout(function () { el.classList.remove('sx-flash'); }, 2100);
  }
  function step(d) {
    if (!FB || !FB.items.length) return;
    if (FB.cur < 0) {
      // première occurrence après la zone visée
      FB.cur = 0;
      if (FB.box) for (var i = 0; i < FB.items.length; i++) {
        var node = HAS_HL ? FB.items[i].startContainer : FB.items[i];
        if (FB.box.el.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) { FB.cur = d > 0 ? i : Math.max(0, i - 1); break; }
      }
    } else FB.cur = (FB.cur + d + FB.items.length) % FB.items.length;
    paint(); scrollToItem(FB.items[FB.cur], true); updateFindBar();
  }
  function watch(on) {
    if (on && HAS_HL && !mo) {
      mo = new MutationObserver(function (muts) {
        if (muts.every(function (m) { return isOurs(m.target); })) return;
        clearTimeout(moT); moT = setTimeout(function () { scan(false); }, 150);
      });
      mo.observe(scopeRoot(), { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'open'] });
    } else if (!on && mo) { mo.disconnect(); mo = null; clearTimeout(moT); }
  }
  function hint() {
    if (!FB || !FB.box || FB.visBox) return null;
    var k = FB.a.k, el = FB.box.el, act = null, txt;
    function hidIn(sel) { var x = el.querySelector(sel); return x && FB.hidRanges.some(function (r) { return x.contains(r.startContainer); }); }
    if (el.classList.contains('q')) {
      if (hidIn('.sol')) { txt = 'Le mot est dans la correction de ce défi.'; act = ['Voir la correction', el.querySelector('.sl')]; }
      else if (hidIn('.hint')) { txt = 'Le mot est dans l’indice de ce défi.'; act = ['Voir l’indice', el.querySelector('.hn')]; }
      else txt = 'Le mot est dans ce défi (ses nombres changent à chaque essai).';
    } else if (k === 'chain' || k === 'steps' || k === 'derive') txt = 'Le mot est plus loin dans cette activité : avance étape par étape.';
    else if (k === 'iaq') txt = 'Le mot est dans les défis de ce niveau : clique « Commencer » pour les jouer.';
    else if (k === 'mstep') { txt = 'Le mot est dans les étapes de cette mission : clique « Lancer la mission », ou ouvre la correction.'; act = ['Voir la correction', document.getElementById('corr')]; }
    else if (k === 'widget') txt = 'Le mot apparaît dans cette manipulation, selon ce que tu choisis.';
    else if (k === 'fill') txt = 'Le mot apparaît dans ce tableau une fois rempli.';
    else if (k === 'hunt') txt = 'Le mot apparaît dans le carnet une fois les indices trouvés.';
    else if (FB.hidRanges.length) txt = 'Le mot est dans une partie repliée de cette section.';
    else return null;
    if (act && !act[1]) act = null;
    return { txt: txt, act: act };
  }
  function showFindBar() {
    if (!fbEl) {
      fbEl = make('div', 'sx-ui sx-fb');
      fbEl.setAttribute('role', 'region');
      fbEl.setAttribute('aria-label', 'Mot surligné dans la page');
      fbEl.innerHTML =
        '<div class="sx-fbr"><span class="sx-fq"></span><span class="sx-fc" aria-live="polite"></span>' +
        '<button type="button" class="sx-ib sx-fp" aria-label="Occurrence précédente" title="Précédente">▲</button>' +
        '<button type="button" class="sx-ib sx-fn" aria-label="Occurrence suivante" title="Suivante">▼</button>' +
        '<button type="button" class="sx-btn sx-fr" title="Revenir à la liste des résultats">Résultats</button>' +
        '<button type="button" class="sx-ib sx-fx" aria-label="Arrêter de surligner" title="Fermer">✕</button></div>' +
        '<div class="sx-fmsg" hidden><span class="sx-fmt"></span><button type="button" class="sx-btn sx-fa"></button></div>';
      document.body.appendChild(fbEl);
      fbEl.querySelector('.sx-fp').addEventListener('click', function () { step(-1); });
      fbEl.querySelector('.sx-fn').addEventListener('click', function () { step(1); });
      fbEl.querySelector('.sx-fx').addEventListener('click', function () { clearFind(); });
      fbEl.querySelector('.sx-fr').addEventListener('click', function () { var q = FB ? FB.Q.raw : ''; openPanel(q); });
      fbEl.querySelector('.sx-fa').addEventListener('click', function () {
        var h = hint(); if (!h || !h.act) return;
        h.act[1].click();
        setTimeout(function () { var b = FB && FB.box; if (FB && FB.a.k === 'mstep' && document.querySelector('#corrbox .corr')) FB.box = { el: document.getElementById('corrbox'), nodes: [document.getElementById('corrbox')] }; scan(true); if (FB && FB.box && FB.box !== b) flash(FB.box.el); }, 40);
      });
    }
    theme(fbEl);
    fbEl.style.setProperty('--sx-top', (headerH() + 10) + 'px');
    fbEl.querySelector('.sx-fq').innerHTML = '🔎 « <mark>' + esc(FB.Q.raw) + '</mark> »';
    fbEl.hidden = false;
  }
  function updateFindBar() {
    if (!fbEl || !FB) return;
    var n = FB.items.length;
    fbEl.querySelector('.sx-fc').textContent = n ? (FB.cur >= 0 ? FB.cur + 1 : '–') + ' / ' + n : '0 ici';
    fbEl.querySelector('.sx-fp').disabled = !n;
    fbEl.querySelector('.sx-fn').disabled = !n;
    var h = hint(), msg = fbEl.querySelector('.sx-fmsg');
    msg.hidden = !h;
    if (h) {
      msg.querySelector('.sx-fmt').textContent = h.txt;
      var ab = msg.querySelector('.sx-fa');
      ab.hidden = !h.act;
      if (h.act) ab.textContent = h.act[0];
    }
  }
  function clearFind(keepBar) {
    watch(false);
    unpaint();
    FB = null;
    if (fbEl && !keepBar) fbEl.hidden = true;
  }

  /* ------------------------------------------------------------------
     Bulle « Chercher » sur une sélection
     ------------------------------------------------------------------ */
  var chip = null, selT = 0;
  function onSelChange() { clearTimeout(selT); selT = setTimeout(checkSel, 220); }
  function checkSel() {
    if (panelOpen()) return hideChip();
    var s = window.getSelection && window.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return hideChip();
    var txt = s.toString().replace(/\s+/g, ' ').trim();
    if (!txt || txt.length > 60 || !/[\p{L}\p{N}]/u.test(txt)) return hideChip();
    var n = s.anchorNode, e = n && (n.nodeType === 1 ? n : n.parentElement);
    if (!e || e.closest('.sx-ui, input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return hideChip();
    var r = s.getRangeAt(0).getBoundingClientRect();
    if (!r || (!r.width && !r.height)) return hideChip();
    showChip(txt, r);
  }
  function showChip(txt, r) {
    if (!chip) {
      chip = make('button', 'sx-ui sx-sel');
      chip.type = 'button';
      chip.addEventListener('mousedown', function (e) { e.preventDefault(); });
      chip.addEventListener('click', function () { var q = chip.getAttribute('data-q'); hideChip(); openPanel(q); });
      warm(chip);
      document.body.appendChild(chip);
    }
    theme(chip);
    var short = txt.length > 26 ? txt.slice(0, 25) + '…' : txt;
    chip.innerHTML = ICON + '<span>Chercher « ' + esc(short) + ' »</span>';
    chip.setAttribute('data-q', txt);
    chip.setAttribute('aria-label', 'Chercher « ' + txt + ' » dans le cours');
    chip.hidden = false;
    var w = chip.offsetWidth, hgt = chip.offsetHeight;
    var top = r.bottom + 10;
    if (top + hgt > window.innerHeight - 8) top = r.top - hgt - 10;
    var left = Math.min(window.innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2));
    chip.style.top = Math.max(8, top) + 'px';
    chip.style.left = left + 'px';
    loadIndex().catch(function () { /* rien */ });
  }
  function hideChip() { if (chip) chip.hidden = true; }

  /* ------------------------------------------------------------------
     Boutons d'ouverture : dans la barre des jeux, sinon flottant
     ------------------------------------------------------------------ */
  var fab = null;
  function warm(el) {
    var f = function () { loadIndex().catch(function () { /* rien */ }); };
    el.addEventListener('pointerenter', f, { once: true });
    el.addEventListener('focus', f, { once: true });
    el.addEventListener('touchstart', f, { once: true, passive: true });
  }
  function mountHeader() {
    var hdr = document.querySelector('#app > header.top, #app > header.topbar');
    if (!hdr) return false;
    if (hdr.querySelector('.sx-hbtn')) return true;
    var b = make('button', 'sx-ui sx-hbtn', ICON + '<span class="sx-hbtn-t">Chercher un mot</span><kbd class="sx-kbd">/</kbd>');
    b.type = 'button';
    b.title = 'Chercher un mot dans le cours (touche /)';
    b.setAttribute('aria-label', 'Chercher un mot dans le cours');
    b.addEventListener('click', function () { openPanel(''); });
    warm(b);
    var xp = hdr.querySelector(':scope > .xp-pill, :scope > .xp');
    hdr.insertBefore(b, xp || null);
    return true;
  }
  function mountEntry() {
    if (mountHeader()) { if (fab) { fab.remove(); fab = null; } return; }
    if (fab) return;
    fab = make('button', 'sx-ui sx-fab', ICON + '<span class="sx-fab-t">Chercher</span>');
    fab.type = 'button';
    fab.title = 'Chercher un mot dans le cours (touche /)';
    fab.setAttribute('aria-label', 'Chercher un mot dans le cours');
    if (document.querySelector('.top-link')) fab.classList.add('sx-fab-up');
    fab.addEventListener('click', function () { openPanel(''); });
    warm(fab);
    document.body.appendChild(fab);
    theme(fab);
  }

  /* ------------------------------------------------------------------
     Couleurs : on suit le thème de la page (clair / sombre, accent)
     ------------------------------------------------------------------ */
  var probe = null;
  function rgb(c) {
    if (!probe) { probe = make('span', 'sx-ui'); probe.style.display = 'none'; document.body.appendChild(probe); }
    probe.style.color = ''; probe.style.color = c;
    var m = getComputedStyle(probe).color.match(/[\d.]+/g);
    return m ? m.slice(0, 3).map(Number) : null;
  }
  function lum(v) {
    var a = v.map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  }
  function pageIsDark() {
    for (var e = document.body; e; e = e.parentElement) {
      var c = getComputedStyle(e).backgroundColor, m = c.match(/[\d.]+/g);
      if (m && (m.length < 4 || +m[3] > 0.5)) return lum(m.slice(0, 3).map(Number)) < 0.3;
    }
    return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function theme(el) {
    if (!el) return;
    var cs = getComputedStyle(document.documentElement);
    var acc = (cs.getPropertyValue('--acc') || cs.getPropertyValue('--a') || '').trim() || '#2f6fdc';
    var v = rgb(acc) || [47, 111, 220];
    el.classList.toggle('sx-dark', pageIsDark());
    el.style.setProperty('--sx-acc', 'rgb(' + v.join(',') + ')');
    el.style.setProperty('--sx-on-acc', lum(v) > 0.45 ? '#111827' : '#ffffff');
  }

  /* ------------------------------------------------------------------
     Styles
     ------------------------------------------------------------------ */
  var CSS_TEXT = [
    '.sx-ui,.sx-ui *{box-sizing:border-box}',
    '.sx-ui{letter-spacing:normal;text-transform:none;font-style:normal}',
    '.sx-ov,.sx-fb,.sx-sel,.sx-fab{--sx-bg:#fff;--sx-ink:#1b2330;--sx-ink2:#414a59;--sx-mut:#677083;--sx-line:#e2e5ec;--sx-soft:#f3f5f9;--sx-soft2:#eaeef6;--sx-mark:#ffe066;--sx-shadow:0 24px 70px rgba(15,20,35,.3)}',
    '.sx-dark{--sx-bg:#1b1f27;--sx-ink:#eef1f6;--sx-ink2:#c9cfdb;--sx-mut:#9aa3b4;--sx-line:#343a48;--sx-soft:#252b36;--sx-soft2:#2d3441;--sx-shadow:0 24px 70px rgba(0,0,0,.6)}',
    'html.sx-lock,html.sx-lock body{overflow:hidden!important}',
    '.sx-svg{display:block;flex:none}',
    /* panneau */
    '.sx-ov{position:fixed;inset:0;z-index:2147483000;display:flex;justify-content:center;align-items:flex-start;padding:7vh 16px 16px;background:rgba(12,16,28,.5);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);font-size:16px;line-height:1.4}',
    '.sx-ov[hidden],.sx-fb[hidden],.sx-sel[hidden],.sx-fmsg[hidden],.sx-flt[hidden],.sx-ui [hidden]{display:none!important}',
    '.sx-pn{width:min(720px,100%);max-height:86vh;display:flex;flex-direction:column;background:var(--sx-bg);color:var(--sx-ink);border-radius:18px;box-shadow:var(--sx-shadow);overflow:hidden;animation:sx-in .16s ease-out}',
    '@keyframes sx-in{from{opacity:0;transform:translateY(-8px) scale(.985)}to{opacity:1;transform:none}}',
    '.sx-hd{display:flex;align-items:center;gap:10px;padding:10px 10px 10px 16px;border-bottom:1px solid var(--sx-line)}',
    '.sx-hd>.sx-svg{color:var(--sx-acc);width:20px;height:20px}',
    '.sx-in{flex:1;min-width:0;border:0;outline:0;background:transparent;color:var(--sx-ink);font:inherit;font-size:1.12rem;padding:8px 0;margin:0;-webkit-appearance:none;appearance:none;box-shadow:none}',
    '.sx-in::placeholder{color:var(--sx-mut);opacity:1}',
    '.sx-ui .sx-in:focus,.sx-ui .sx-in:focus-visible{outline:none;box-shadow:none}',
    '.sx-in::-webkit-search-cancel-button,.sx-in::-webkit-search-decoration{-webkit-appearance:none;display:none}',
    '.sx-btn{font:inherit;font-size:.78rem;font-weight:600;line-height:1;border:1px solid var(--sx-line);background:var(--sx-soft);color:var(--sx-ink2);border-radius:8px;padding:8px 10px;cursor:pointer;margin:0;white-space:nowrap;min-height:32px}',
    '.sx-btn:hover{border-color:var(--sx-acc);color:var(--sx-ink)}',
    '.sx-ui button:focus-visible,.sx-ui a:focus-visible{outline:2px solid var(--sx-acc);outline-offset:2px}',
    '.sx-flt{display:flex;flex-wrap:wrap;gap:6px;padding:10px 16px 2px}',
    '.sx-f{font:inherit;font-size:.8rem;font-weight:600;border:1px solid var(--sx-line);background:var(--sx-bg);color:var(--sx-ink2);border-radius:999px;padding:5px 11px;cursor:pointer;margin:0}',
    '.sx-f span{opacity:.7;font-weight:700}',
    '.sx-f[aria-pressed=true]{background:var(--sx-acc);border-color:var(--sx-acc);color:var(--sx-on-acc)}',
    '.sx-body{overflow-y:auto;padding:2px 8px 12px;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;flex:1;min-height:0}',
    '.sx-gh{display:flex;align-items:center;gap:8px;font-size:.72rem;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--sx-mut);margin:14px 8px 6px;line-height:1.2}',
    '.sx-gh span{font-weight:700;background:var(--sx-soft2);color:var(--sx-ink2);border-radius:999px;padding:2px 8px;letter-spacing:0}',
    '.sx-r{position:relative;display:flex;gap:12px;padding:10px 12px;border-radius:12px;cursor:pointer}',
    '.sx-r:hover{background:var(--sx-soft)}',
    '.sx-r.sx-on{background:var(--sx-soft);box-shadow:inset 0 0 0 2px var(--sx-acc)}',
    '.sx-ic{flex:none;width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:var(--sx-soft2);font-size:1.05rem;margin-top:2px}',
    '.sx-rb{min-width:0;flex:1;display:flex;flex-direction:column;gap:2px}',
    '.sx-crumb{font-size:.75rem;color:var(--sx-mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.sx-main{font-weight:750;font-size:.98rem;line-height:1.3;color:var(--sx-ink)!important;text-decoration:none!important;background:none!important}',
    '.sx-main::after{content:"";position:absolute;inset:0;border-radius:12px}',
    '.sx-main:focus{outline:none}',
    '.sx-sn{font-size:.86rem;line-height:1.45;color:var(--sx-ink2);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;overflow-wrap:anywhere}',
    '.sx-bl{font-weight:700;color:var(--sx-ink)}',
    '.sx-ui mark{background:var(--sx-mark);color:#151515;border-radius:3px;padding:0 1px}',
    '.sx-chips{position:relative;z-index:1;display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}',
    '.sx-chip{font-size:.74rem;font-weight:600;line-height:1.2;padding:4px 9px;border-radius:999px;border:1px solid var(--sx-line);background:var(--sx-bg);color:var(--sx-ink2)!important;text-decoration:none!important;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}',
    'a.sx-chip:hover{border-color:var(--sx-acc);color:var(--sx-ink)!important}',
    'span.sx-chip{border-style:dashed;cursor:default}',
    '.sx-chip-f{border-color:var(--sx-acc)}',
    '.sx-tag{display:inline-block;font-size:.66rem;font-weight:800;border-radius:6px;padding:1px 6px;margin-right:6px;color:#fff;vertical-align:1px}',
    '.sx-c-stat{background:#2f6fdc}.sx-c-iaml{background:#d6127e}',
    '.sx-more{display:block;margin:6px auto 4px;font:inherit;font-size:.82rem;font-weight:600;border:1px dashed var(--sx-line);background:transparent;color:var(--sx-ink2);border-radius:999px;padding:7px 14px;cursor:pointer}',
    '.sx-more:hover{border-color:var(--sx-acc);color:var(--sx-ink)}',
    '.sx-sugg{display:flex;flex-wrap:wrap;gap:8px;padding:2px 8px}',
    '.sx-s{font:inherit;font-size:.86rem;border:1px solid var(--sx-line);background:var(--sx-bg);color:var(--sx-ink);border-radius:999px;padding:6px 12px;cursor:pointer;margin:0}',
    '.sx-s:hover{border-color:var(--sx-acc)}',
    '.sx-tip,.sx-none{padding:12px 10px 4px;margin:0;color:var(--sx-ink2);font-size:.88rem}',
    '.sx-none p{margin:0 0 8px}',
    '.sx-ft{display:flex;flex-wrap:wrap;gap:4px 16px;padding:8px 16px;border-top:1px solid var(--sx-line);font-size:.74rem;color:var(--sx-mut)}',
    '.sx-ui kbd{font:inherit;font-size:.72rem;font-weight:700;border:1px solid var(--sx-line);border-bottom-width:2px;border-radius:5px;padding:0 5px;background:var(--sx-soft);color:var(--sx-ink2)}',
    '.sx-vh{position:absolute!important;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;padding:0}',
    '@media (max-width:640px){.sx-ov{padding:0;align-items:stretch}.sx-pn{width:100%;max-height:none;height:100%;border-radius:0}.sx-ft{display:none}.sx-r{padding:10px 8px}}',
    /* barre ▲ ▼ */
    '.sx-fb{position:fixed;z-index:2147482000;right:14px;top:var(--sx-top,12px);max-width:min(560px,calc(100vw - 28px));background:var(--sx-bg);color:var(--sx-ink);border:1px solid var(--sx-line);border-radius:14px;box-shadow:0 12px 34px rgba(10,15,30,.22);font-size:15px;line-height:1.35;animation:sx-in .16s ease-out}',
    '.sx-fbr{display:flex;align-items:center;gap:6px;padding:6px 6px 6px 12px}',
    '.sx-fq{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}',
    '.sx-fc{font-variant-numeric:tabular-nums;color:var(--sx-mut);white-space:nowrap;padding:0 4px;font-size:.88em}',
    '.sx-ib{font:inherit;font-size:.8rem;width:32px;height:32px;display:grid;place-items:center;border:1px solid var(--sx-line);background:var(--sx-soft);color:var(--sx-ink);border-radius:8px;cursor:pointer;margin:0;padding:0;flex:none}',
    '.sx-ib:hover:not(:disabled){border-color:var(--sx-acc)}',
    '.sx-ib:disabled{opacity:.4;cursor:default}',
    '.sx-fmsg{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap;padding:8px 12px 10px;border-top:1px solid var(--sx-line);color:var(--sx-ink2);font-size:.86em}',
    '.sx-fmt{flex:1 1 220px}',
    '@media (max-width:640px){.sx-fb{left:8px;right:8px;max-width:none}.sx-fr{display:none}}',
    /* bulle de sélection */
    '.sx-sel{position:fixed;z-index:2147482500;display:inline-flex;align-items:center;gap:7px;max-width:80vw;padding:8px 13px;border-radius:999px;border:0;font:inherit;font-size:14px;font-weight:700;line-height:1.2;cursor:pointer;background:var(--sx-acc);color:var(--sx-on-acc);box-shadow:0 8px 24px rgba(0,0,0,.28);white-space:nowrap;margin:0}',
    '.sx-sel span{overflow:hidden;text-overflow:ellipsis}',
    /* bouton flottant */
    '.sx-fab{position:fixed;right:16px;bottom:16px;z-index:2147481000;display:inline-flex;align-items:center;gap:8px;height:48px;padding:0 18px 0 15px;border:0;border-radius:999px;font:inherit;font-weight:700;font-size:15px;line-height:1;cursor:pointer;background:var(--sx-acc);color:var(--sx-on-acc);box-shadow:0 8px 24px rgba(0,0,0,.25);margin:0}',
    '.sx-fab:hover{filter:brightness(1.08)}',
    '.sx-fab.sx-fab-up{bottom:64px}',
    '@media (max-width:560px){.sx-fab{width:50px;height:50px;padding:0;justify-content:center}.sx-fab-t{display:none}}',
    /* bouton dans la barre des jeux */
    '.sx-hbtn{margin:0 0 0 auto;display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 6px 0 11px;border-radius:999px;font:inherit;font-size:.88rem;font-weight:600;line-height:1;cursor:pointer;white-space:nowrap;flex:none;border:1px solid var(--line,#d9dce3);background:var(--card,#fff);color:var(--ink2,#555)}',
    '.sx-hbtn:hover{border-color:var(--acc,#2f6fdc);color:var(--ink,#222)}',
    '.sx-hbtn .sx-kbd{font:inherit;font-size:.72rem;font-weight:700;line-height:1.2;border:1px solid var(--line,#d9dce3);border-bottom-width:2px;border-radius:5px;padding:1px 6px;background:var(--soft,#f3f2ee);color:inherit}',
    '.sx-hbtn+.xp-pill,.sx-hbtn+.xp{margin-left:0!important}',
    '.topbar .sx-hbtn{color:inherit;background:color-mix(in srgb,currentColor 12%,transparent);border-color:color-mix(in srgb,currentColor 38%,transparent)}',
    '.topbar .sx-hbtn:hover{background:var(--acc,#d6127e);border-color:var(--acc,#d6127e);color:#fff}',
    '.topbar .sx-hbtn .sx-kbd{background:transparent;border-color:color-mix(in srgb,currentColor 40%,transparent)}',
    '@media (max-width:560px){.sx-hbtn{width:32px;height:32px;padding:0;justify-content:center}.sx-hbtn-t,.sx-hbtn .sx-kbd{display:none}}',
    '@media (hover:none){.sx-hbtn .sx-kbd{display:none}}',
    /* surlignage dans la page */
    '.sx-flash{animation:sx-flash 2s ease-out 1}',
    '@keyframes sx-flash{0%,35%{box-shadow:0 0 0 3px #ff9f1c,0 0 0 9px rgba(255,159,28,.28)}100%{box-shadow:0 0 0 3px rgba(255,159,28,0),0 0 0 9px rgba(255,159,28,0)}}',
    'mark.sx-mark{background:#ffe066;color:#111;border-radius:2px;padding:0}',
    'mark.sx-mark.sx-cur{background:#ff9f1c}',
    '@media (prefers-reduced-motion:reduce){.sx-pn,.sx-fb{animation:none}.sx-flash{animation:none;outline:3px solid #ff9f1c;outline-offset:3px}}',
    '@media print{.sx-hbtn,.sx-fab,.sx-fb,.sx-sel,.sx-ov{display:none!important}}'
  ].join('\n');
  var CSS_HL = '::highlight(sx-hit){background-color:#ffe066;color:#111}\n::highlight(sx-cur){background-color:#ff9f1c;color:#111}';
  function injectCSS() {
    if (document.getElementById('sx-css')) return;
    var st = document.createElement('style');
    st.id = 'sx-css';
    st.textContent = CSS_TEXT + '\n' + (HAS_HL ? CSS_HL : '');
    document.head.appendChild(st);
  }

  /* ------------------------------------------------------------------
     Démarrage
     ------------------------------------------------------------------ */
  function onKey(e) {
    if (panelOpen() || e.defaultPrevented || e.altKey) return;
    var typing = isTyping(e.target);
    var slash = e.key === '/' && !typing && !e.ctrlKey && !e.metaKey;
    var ctrlK = (e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K');
    if (slash || ctrlK) {
      e.preventDefault();
      var s = window.getSelection && window.getSelection();
      var sel = s && !s.isCollapsed ? s.toString().replace(/\s+/g, ' ').trim() : '';
      openPanel(sel && sel.length <= 60 ? sel : '');
    } else if (e.key === 'Escape' && FB && !typing) clearFind();
  }
  function init() {
    injectCSS();
    var arrival = readArrival();
    mountEntry();
    var app = document.getElementById('app');
    if (app) new MutationObserver(function () { mountEntry(); }).observe(app, { childList: true });
    document.addEventListener('keydown', onKey);
    document.addEventListener('selectionchange', onSelChange);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('scroll', function () { if (chip && !chip.hidden) { hideChip(); onSelChange(); } }, { passive: true });
    window.addEventListener('resize', hideChip);
    ['wheel', 'touchmove'].forEach(function (ev) { window.addEventListener(ev, function () { userScrolled = true; }, { passive: true }); });
    if (arrival) setTimeout(function () { arrive(arrival); }, 40);
    window.SX = {
      open: openPanel, arrive: arrive, load: loadIndex,
      search: function (q) {                       // pour les tests : résultats bruts
        return loadIndex().then(function () {
          return runSearch(parseQuery(q)).map(function (r) {
            return { page: r.t.page.path, hash: r.t.hash, title: r.t.title, expl: r.expl, score: Math.round(r.score * 10) / 10,
              show: r.show.b.label + ' ' + r.show.b.title, best: Math.round(r.hits[0].sc * 10) / 10, hits: r.hits.length };
          });
        });
      }
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
