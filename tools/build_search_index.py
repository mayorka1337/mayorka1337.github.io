#!/usr/bin/env python3
"""Construit l'index de la recherche du site (assets/search-index.js).

À relancer après chaque modification du contenu (nouveau niveau, nouvelle
mission, fiche corrigée, nouvelle page) :

    pip install playwright
    python -m playwright install chromium
    python tools/build_search_index.py

Ce que fait le script :
  1. ouvre chaque page HTML du site dans un Chromium sans fenêtre ;
  2. lit son contenu complet, y compris ce que le jeu n'affiche qu'en jouant
     (étapes suivantes, corrections, indices, toutes les variantes des défis) ;
  3. écrit assets/search-index.js (lu par assets/search.js) ;
  4. ajoute la balise <script src=".../assets/search.js"> aux pages qui ne
     l'ont pas encore.

Types de pages reconnus automatiquement :
  - jeu « Stat Lab »  : moteur avec LEVELS / renderLevel (games/*.html) ;
  - jeu « IA & ML »   : moteur avec <script type="application/json" id="data"> ;
  - fiche statique    : <article id> (fiche IA & ML) ou titres h2/h3 avec id ;
  - accueil (index.html) : la recherche y est ajoutée, mais la page n'est pas indexée.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
SKIP_DIRS = {"assets", "tools", ".git", ".github", "node_modules"}

COURSES = {"stat": "Stat Lab", "iaml": "IA & ML"}
# Nom court affiché dans les résultats (sinon : le <title> de la page).
NAMES = {
    "games/stats-hero.html": "Stats Hero",
    "games/mission-serie1.html": "Mission Série 1",
    "games/mission-serie2.html": "Mission Série 2",
    "fiche/statistique-bases-chapitre-1.html": "Fiche Stat",
    "ia-ml/jeu.html": "IA & ML Hero",
    "ia-ml/missions.html": "Missions TD",
    "ia-ml/fiche.html": "Fiche IA & ML",
}


def course_of(rel):
    return "iaml" if rel.startswith("ia-ml/") else "stat"


def page_kind(rel, html):
    if Path(rel).name == "index.html":
        return "home"
    if 'id="data"' in html and 'type="application/json"' in html:
        return "iaml-game"
    if "const LEVELS" in html and "function renderLevel" in html:
        return "stat-game"
    return "static"


# ---------------------------------------------------------------------------
# Extraction, exécutée DANS la page (Chromium). Renvoie {targets, blocks}.
#   target = [hash, étiquette, titre, groupe, ancre de fiche]
#   block  = [n° de target, n° de section, n° de défi, type, étiquette, titre, texte, définitions]
# ---------------------------------------------------------------------------
EXTRACT_JS = r"""
async (pageKind) => {
  const SUB = {'0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉','+':'₊','-':'₋','−':'₋','=':'₌','(':'₍',')':'₎','a':'ₐ','e':'ₑ','h':'ₕ','i':'ᵢ','j':'ⱼ','k':'ₖ','l':'ₗ','m':'ₘ','n':'ₙ','o':'ₒ','p':'ₚ','r':'ᵣ','s':'ₛ','t':'ₜ','u':'ᵤ','v':'ᵥ','x':'ₓ','β':'ᵦ','γ':'ᵧ','ρ':'ᵨ','φ':'ᵩ','χ':'ᵪ'};
  const SUP = {'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','+':'⁺','-':'⁻','−':'⁻','=':'⁼','(':'⁽',')':'⁾','n':'ⁿ','i':'ⁱ','T':'ᵀ','t':'ᵗ','k':'ᵏ','x':'ˣ','y':'ʸ','a':'ᵃ','b':'ᵇ','c':'ᶜ','d':'ᵈ','e':'ᵉ','f':'ᶠ','g':'ᵍ','h':'ʰ','j':'ʲ','l':'ˡ','m':'ᵐ','o':'ᵒ','p':'ᵖ','r':'ʳ','s':'ˢ','u':'ᵘ','v':'ᵛ','w':'ʷ','z':'ᶻ'};
  const conv = (s, map, mark) => {
    s = s.trim();
    if (!s) return '';
    if (mark === '^' && /^[′″‴*∗†]+$/.test(s)) return s;   // J′, w*, A†
    if ([...s].every(c => map[c])) return [...s].map(c => map[c]).join('');
    return mark + (/^[\p{L}\p{N}]+$/u.test(s) ? s : '(' + s + ')');
  };
  const wrap = s => (/^[\p{L}\p{N}.,\u0300-\u036f\u20d7]+$/u.test(s) ? s : '(' + s + ')');
  const OPS = new Set(['=', '≈', '≠', '≤', '≥', '<', '>', '+', '−', '-', '×', '·', '→', '⇒', '⟹', '⇔', '∈', '∉', '±', '∼', '≡', '∝', '⊂', '∪', '∩', '↦']);
  const INVIS = /[\u2061-\u2064]/g;
  function mrow(nodes) {
    let s = '';
    for (const n of nodes) {
      const t = mt(n);
      if (n.nodeType === 1 && n.localName === 'mo') {
        const o = t.trim();
        if (OPS.has(o)) { s += ' ' + o + ' '; continue; }
        if (o === ',' || o === ';') { s += o + ' '; continue; }
      }
      s += t;
    }
    return s.replace(/\s+/g, ' ');
  }
  function mt(n) {
    if (n.nodeType === 3) return n.nodeValue.replace(INVIS, '').trim();
    if (n.nodeType !== 1) return '';
    const k = [...n.children], tag = n.localName;
    switch (tag) {
      case 'annotation': case 'annotation-xml': case 'mphantom': return '';
      case 'semantics': return k.length ? mt(k[0]) : '';
      case 'mi': case 'mn': case 'mo': return n.textContent.replace(INVIS, '').trim();
      case 'mtext': return n.textContent.replace(/\s+/g, ' ');
      case 'ms': return '"' + n.textContent + '"';
      case 'mspace': return ' ';
      case 'msub': return mt(k[0]) + conv(mt(k[1] || n), SUB, '_');
      case 'msup': return mt(k[0]) + conv(mt(k[1] || n), SUP, '^');
      case 'msubsup': return mt(k[0]) + conv(mt(k[1]), SUB, '_') + conv(mt(k[2]), SUP, '^');
      case 'munder': return mt(k[0]) + conv(mt(k[1]), SUB, '_');
      case 'munderover': return mt(k[0]) + conv(mt(k[1]), SUB, '_') + conv(mt(k[2]), SUP, '^');
      case 'mover': {
        const b = mt(k[0]), a = mt(k[1]).trim();
        if (/^[¯‾―_‒–—]$/.test(a) || a === '\u0305') return b + '\u0304';
        if (a === '^' || a === 'ˆ' || a === '\u0302') return b + '\u0302';
        if (a === '~' || a === '˜' || a === '\u0303') return b + '\u0303';
        if (a === '→' || a === '\u20d7') return b + '\u20d7';
        if (a === '.' || a === '˙') return b + '\u0307';
        return b + conv(a, SUP, '^');
      }
      case 'mfrac': return wrap(mt(k[0])) + '/' + wrap(mt(k[1]));
      case 'msqrt': return '√' + wrap(mrow(k));
      case 'mroot': return '√[' + mt(k[1]) + ']' + wrap(mt(k[0]));
      case 'mfenced': return '(' + k.map(mt).join(', ') + ')';
      case 'mtable': return k.map(mt).join(' ; ');
      case 'mtr': case 'mlabeledtr': return k.map(mt).join(', ');
      default: return mrow(n.childNodes);
    }
  }
  const BLOCKS = new Set(['p','div','li','ul','ol','tr','table','thead','tbody','tfoot','h1','h2','h3','h4','h5','h6','section','article','header','footer','main','nav','br','details','summary','figure','figcaption','blockquote','dt','dd','dl','pre','hr','aside','form','fieldset','caption']);
  const SKIP = new Set(['script','style','svg','template','noscript','select','input','textarea','canvas','button']);
  function walk(n, out, keepButtons) {
    if (n.nodeType === 3) { out.push(n.parentElement && n.parentElement.closest('pre') ? n.nodeValue : n.nodeValue.replace(/\s+/g, ' ')); return; }
    if (n.nodeType === 11) { for (const c of n.childNodes) walk(c, out, keepButtons); return; }
    if (n.nodeType !== 1) return;
    const tag = n.localName;
    if (SKIP.has(tag) && !(keepButtons && tag === 'button')) return;
    if (n.hasAttribute('aria-hidden') && n.getAttribute('aria-hidden') === 'true') return;
    if (tag === 'math') { out.push(' ' + mt(n).trim() + ' '); return; }
    const cl = n.classList;
    if (cl.contains('frac')) {
      const a = n.querySelector('.fn'), b = n.querySelector('.fd');
      if (a && b) { out.push(wrap(textOf(a)) + '/' + wrap(textOf(b))); return; }
    }
    if (cl.contains('sqrt')) {
      const r = n.querySelector('.sq-r');
      if (r) { out.push('√' + wrap(textOf(r))); return; }
    }
    if (tag === 'td' || tag === 'th' || tag === 'button') { if (tag === 'button') out.push(' · '); for (const c of n.childNodes) walk(c, out, keepButtons); out.push(' · '); return; }
    if (cl.contains('lk')) { for (const c of n.childNodes) walk(c, out, keepButtons); out.push(' : '); return; }
    const blk = BLOCKS.has(tag);
    if (blk) out.push('\n');
    for (const c of n.childNodes) walk(c, out, keepButtons);
    if (blk) out.push('\n');
  }
  function tidy(s) {
    return s.replace(/[ \t\u00a0\u202f\u2009]+/g, ' ')
      .replace(/( ?· ?){2,}/g, ' · ')
      .replace(/(^|\n) ?· ?/g, '$1')
      .replace(/ ?· ?(?=\n|$)/g, '')
      .replace(/ *\n[\n ]*/g, '\n')
      .replace(/^\n+|\n+$/g, '')
      .trim();
  }
  function textOf(node, keepButtons) { if (!node) return ''; const out = []; walk(node, out, keepButtons); return tidy(out.join('')); }
  function frag(html) { const t = document.createElement('template'); t.innerHTML = String(html == null ? '' : html); return t.content; }
  const htmlText = html => (html == null || html === '' ? '' : textOf(frag(html)));
  const clean = s => s.replace(/\s+/g, ' ').replace(/^[\s:·–—-]+|[\s:·–—-]+$/g, '').trim();

  /* termes définis : « <b>Terme</b> : … », lexiques, symboles, dt */
  function defsFrom(root, out) {
    root.querySelectorAll('.lk, dt, .sym .s').forEach(e => out.add(clean(textOf(e))));
    root.querySelectorAll('li, p').forEach(e => {
      const f = e.firstElementChild;
      if (!f || !/^(b|strong)$/.test(f.localName)) return;
      let before = '';
      for (let n = e.firstChild; n && n !== f; n = n.nextSibling) before += n.textContent;
      if (before.trim()) return;
      let after = '';
      for (let n = f.nextSibling; n && after.length < 90; n = n.nextSibling) after += n.textContent;
      if (/^\s*(\([^)]{0,70}\))?\s*[:=—–]/.test(after)) out.add(clean(textOf(f)));
    });
    root.querySelectorAll('h2, h3, h4, .ft').forEach(e => out.add(clean(textOf(e))));
  }
  const defsOf = (htmls) => { const out = new Set(); htmls.forEach(h => { if (h) defsFrom(frag(h), out); }); return [...out].filter(t => t && t.length <= 70); };

  const targets = [], blocks = [];
  const T = (hash, label, title, group, fiche) => { targets.push([hash, label || '', title || '', group || '', fiche || '']); return targets.length - 1; };
  const B = (ti, s, q, kind, label, title, text, defs) => {
    const seen = new Set();
    text = (text || '').split('\n').filter(l => { const k = l.trim(); if (!k || seen.has(k)) return false; seen.add(k); return true; }).join('\n').trim();
    if (!text && !title) return;
    blocks.push([ti, s, q, kind, label || '', title || '', text, defs || []]);
  };
  const join = a => a.filter(x => x && String(x).trim()).join('\n');

  /* ---------------- jeux Stat Lab (Stats Hero, Mission Série 1) ---------------- */
  if (pageKind === 'stat-game') {
    for (const L of LEVELS) {
      renderLevel(L);
      await new Promise(r => setTimeout(r, 0));
      const W = WORLDS[L.world];
      const ti = T('#n-' + L.id, 'Niveau ' + L.num, htmlText(L.title), W ? W.name : '', '');
      const head = document.querySelector('.lv-head'), focus = document.querySelector('.qfocus');
      B(ti, -1, -1, 'head', '🎯 Objectif', '', join([textOf(head), textOf(focus)]), []);
      const cards = document.querySelectorAll('#secs > section.card');
      L.sections.forEach((sec, i) => {
        const lab = sec.label || SEC_LABEL[sec.type] || '';
        const title = htmlText(sec.title);
        if (sec.type === 'quiz') {
          (sec.questions || []).forEach((q, k) => {
            let inst = q;
            try { if (q.gen) inst = q.gen() || q; } catch (e) { inst = q; }
            const txt = join([k === 0 ? htmlText(sec.intro) : '', htmlText(q.skill), htmlText(inst.prompt),
              inst.choices ? inst.choices.map(c => htmlText(c)).join(' · ') : '', htmlText(inst.hint), htmlText(inst.solution)]);
            B(ti, i, k, 'quiz', '🏆 Défi ' + (k + 1), title, txt, defsOf([inst.solution]));
          });
          return;
        }
        if (sec.type === 'widget') {
          const w = cards[i] && cards[i].querySelector('.widget');
          B(ti, i, -1, 'widget', lab, title, join([htmlText(sec.intro), textOf(w, true)]), []);
          return;
        }
        const nClues = (sec.parts || []).filter(p => typeof p !== 'string').length;
        const parts = [htmlText(String(sec.intro || '').replace('{n}', nClues)), htmlText(sec.html)], htmls = [sec.intro, sec.html];
        (sec.parts || []).forEach(p => {
          if (typeof p === 'string') parts.push(htmlText(p));
          else { parts.push(htmlText(p.t)); parts.push(htmlText(p.k)); parts.push(htmlText(p.why)); }
        });
        (sec.steps || []).forEach(st => {
          parts.push(htmlText(st.t)); parts.push(htmlText(st.html)); parts.push(htmlText(st.q));
          if (st.choices) parts.push(st.choices.map(c => htmlText(c)).join(' · '));
          parts.push(htmlText(st.hint)); parts.push(htmlText(st.explain));
          if (Array.isArray(st.why)) parts.push(st.why.filter(Boolean).map(c => htmlText(c)).join(' · '));
          htmls.push(st.html, st.explain);
        });
        if (sec.head) parts.push(sec.head.map(c => htmlText(c)).join(' · '));
        (sec.rows || []).forEach(r => parts.push(r.map(c => (c && typeof c === 'object') ? (c.show !== undefined ? String(c.show) : String(c.a)) : htmlText(c)).join(' · ')));
        parts.push(htmlText(sec.done)); parts.push(htmlText(sec.after));
        htmls.push(sec.done, sec.after);
        B(ti, i, -1, sec.type, lab, title, join(parts), defsOf(htmls));
      });
    }
    return { targets, blocks };
  }

  /* ---------------- jeux IA & ML (jeu, missions) ---------------- */
  if (pageKind === 'iaml-game') {
    const D = JSON.parse(document.getElementById('data').textContent);
    const hashOf = id => '#l-' + id.toLowerCase().replace(/\./g, '-');
    const qText = v => join([htmlText(v.q), htmlText(v.goal),
      Array.isArray(v.o) ? v.o.map(x => htmlText(x)).join(' · ') : '',
      Array.isArray(v.w) ? v.w.map(x => htmlText(x)).join(' · ') : '',
      Array.isArray(v.l) ? v.l.map(x => htmlText(x)).join('\n') : '',
      Array.isArray(v.p) ? v.p.map(pr => htmlText(pr[0]) + ' → ' + htmlText(pr[1])).join(' · ') : '',
      Array.isArray(v.h) ? v.h.map(x => htmlText(x)).join('\n') : '',
      htmlText(v.ex)]);
    if (D.mode === 'game') {
      const level = (lv, label, group) => {
        const ti = T(hashOf(lv.id), label, htmlText(lv.title), group, lv.fiche || '');
        B(ti, -1, -1, 'head', '💡 L’idée testée', '', join([htmlText(lv.title), htmlText(lv.idea)]), []);
        (lv.qs || []).forEach((q, k) => {
          const vs = q.v || [q];
          B(ti, -1, k, 'iaq', '🎲 Défi ' + (k + 1), '', vs.map(qText).join('\n'), []);
        });
      };
      D.worlds.forEach((w, wi) => {
        const group = 'Monde ' + wi + ' · ' + htmlText(w.title);
        w.levels.forEach(lv => level(lv, 'Niveau ' + lv.id, group));
        if (w.boss) level(w.boss, 'Boss du monde ' + wi, group);
      });
      if (D.final) level(D.final, 'Boss final', 'Tout le cours');
    } else {
      D.series.forEach(s => {
        const group = htmlText(s.kicker) + ' · ' + htmlText(s.title);
        s.missions.forEach(m => {
          const ti = T('#m-' + m.id, htmlText(m.num), htmlText(m.title), group, m.fiche || '');
          B(ti, -1, -1, 'head', '📄 Énoncé', '', join([htmlText(m.num) + ' · ' + htmlText(m.title), htmlText(m.enonce)]), []);
          (m.steps || []).forEach((st, k) => B(ti, -1, k, 'mstep', '🧭 ' + (st.step ? htmlText(st.step) : 'Étape ' + (k + 1)), '', qText(st), []));
          B(ti, -1, -1, 'corr', '✅ Correction', '', htmlText(m.correction), defsOf([m.correction]));
        });
      });
    }
    return { targets, blocks };
  }

  /* ---------------- fiches statiques ---------------- */
  const arts = [...document.querySelectorAll('article[id]')];
  if (arts.length >= 3) {
    const hero = document.querySelector('header');
    if (hero) {
      const ti = T('', 'Introduction', clean(textOf(hero.querySelector('h1'))), '', '');
      B(ti, -1, -1, 'fiche', '', clean(textOf(hero.querySelector('h1'))), textOf(hero), []);
    }
    document.querySelectorAll('section[id]').forEach(sec => {
      const ph = sec.querySelector('.parthead');
      if (!ph) return;
      const h = ph.querySelector('h2, h3'), pk = ph.querySelector('.pk');
      const ti = T('#' + sec.id, clean(textOf(pk)), clean(textOf(h)), '', '');
      B(ti, -1, -1, 'fiche', '', clean(textOf(h)), textOf(ph), []);
    });
    arts.forEach(a => {
      const h = a.querySelector('h2, h3, h4');
      const title = clean(textOf(h));
      const part = a.closest('section[id]');
      const ph = part && part.querySelector('.parthead');
      const group = ph ? [textOf(ph.querySelector('.pk')), textOf(ph.querySelector('h2'))].filter(Boolean).join(' · ') : '';
      const c = a.cloneNode(true);
      const hc = c.querySelector('h2, h3, h4'); if (hc) hc.remove();
      const defs = new Set([title]); defsFrom(c, defs);
      const ti = T('#' + a.id, '', title, group, '');
      B(ti, -1, -1, 'fiche', '', title, textOf(c), [...defs].filter(t => t && t.length <= 70));
    });
    return { targets, blocks };
  }
  const heads = [...document.querySelectorAll('h2[id], h3[id], h4[id]')].filter(h => !h.closest('nav, details, .toc'));
  let h2Title = '';
  heads.forEach((h, idx) => {
    const title = clean(textOf(h));
    if (h.localName === 'h2') h2Title = title;
    const next = heads[idx + 1];
    const box = document.createElement('div');
    for (let n = h.nextSibling; n && n !== next && !(n.nodeType === 1 && next && n.contains(next)); n = n.nextSibling) box.appendChild(n.cloneNode(true));
    const defs = new Set([title]); defsFrom(box, defs);
    const ti = T('#' + h.id, '', title, h.localName === 'h2' ? '' : h2Title, '');
    B(ti, -1, -1, 'fiche', '', title, textOf(box), [...defs].filter(t => t && t.length <= 70));
  });
  return { targets, blocks };
}
"""


def html_files():
    for p in sorted(ROOT.rglob("*.html")):
        rel = p.relative_to(ROOT).as_posix()
        if rel.split("/")[0] in SKIP_DIRS:
            continue
        yield rel, p


def title_of(html):
    m = re.search(r"<title>(.*?)</title>", html, re.S)
    return re.sub(r"\s+", " ", m.group(1)).strip() if m else ""


def ensure_script_tag(path, rel, course, kind):
    """Ajoute <script src=".../assets/search.js" defer> avant </body> si absent."""
    html = path.read_text(encoding="utf-8")
    if "assets/search.js" in html:
        return False
    depth = rel.count("/")
    src = "../" * depth + "assets/search.js"
    attrs = f' data-course="{course}"' if kind != "home" or depth else ""
    tag = f'<script src="{src}"{attrs} defer></script>'
    i = html.rfind("</body>")
    if i < 0:
        print(f"  ! pas de </body> dans {rel}, balise non ajoutée")
        return False
    html = html[:i] + tag + "\n" + html[i:]
    path.write_text(html, encoding="utf-8")
    return True


def main():
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        sys.exit("Installe d'abord Playwright : pip install playwright && python -m playwright install chromium")

    pages, targets, blocks = [], [], []
    plan = []
    for rel, path in html_files():
        html = path.read_text(encoding="utf-8")
        plan.append((rel, path, page_kind(rel, html), title_of(html)))

    launch = {"args": ["--no-sandbox"]}
    chrome = Path("/usr/bin/google-chrome")
    with sync_playwright() as pw:
        try:
            browser = pw.chromium.launch(**launch)
        except Exception:
            if not chrome.exists():
                raise
            browser = pw.chromium.launch(executable_path=str(chrome), **launch)
        for rel, path, kind, title in plan:
            course = course_of(rel)
            if ensure_script_tag(path, rel, course, kind):
                print(f"  + recherche ajoutée à {rel}")
            if kind == "home":
                continue
            ctx = browser.new_context(viewport={"width": 1100, "height": 900})
            ctx.route(re.compile(r"^https?://"), lambda route: route.abort())  # pas de réseau (polices)
            ctx.add_init_script("window.SX_DISABLE = true;")  # le widget de recherche reste éteint pendant l'extraction
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(path.as_uri())
            page.wait_for_timeout(150)
            res = page.evaluate(EXTRACT_JS, kind)
            ctx.close()
            if errors:
                print(f"  ! erreurs JS dans {rel} : {errors[:3]}")
            pi = len(pages)
            pages.append([rel, course, NAMES.get(rel, title or rel), kind])
            base = len(targets)
            for t in res["targets"]:
                targets.append([pi] + t)
            for b in res["blocks"]:
                blocks.append([b[0] + base] + b[1:])
            chars = sum(len(b[6]) for b in res["blocks"])
            print(f"  {rel:45s} {kind:10s} {len(res['targets']):4d} cibles {len(res['blocks']):5d} blocs {chars:8d} car.")
        browser.close()

    index = {"v": 1, "courses": COURSES, "pages": pages, "targets": targets, "blocks": blocks}
    body = json.dumps(index, ensure_ascii=False, separators=(",", ":"))
    version = hashlib.sha1(body.encode("utf-8")).hexdigest()[:10]
    ASSETS.mkdir(exist_ok=True)
    out = ASSETS / "search-index.js"
    out.write_text(
        "/* Index de la recherche — fichier généré par tools/build_search_index.py, ne pas modifier à la main. */\n"
        f"window.SX_INDEX={body};\n",
        encoding="utf-8",
    )
    # version de l'index dans search.js, pour que les navigateurs rechargent le nouvel index
    sjs = ASSETS / "search.js"
    if sjs.exists():
        s = sjs.read_text(encoding="utf-8")
        s2 = re.sub(r"var IDX_V = '[^']*';", f"var IDX_V = '{version}';", s, count=1)
        if s2 != s:
            sjs.write_text(s2, encoding="utf-8")
    print(f"\n{out.relative_to(ROOT)} : {len(pages)} pages, {len(targets)} cibles, {len(blocks)} blocs, "
          f"{out.stat().st_size / 1024:.0f} Ko (version {version})")


if __name__ == "__main__":
    main()
