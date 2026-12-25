/* Highlights and notes: anchoring to the clause structure, painting them into the page, Markdown export.
 *
 * An annotation is anchored by clause index and character offset at each end, with the quoted text
 * kept as a check:
 *   { id, s: { i, o }, e: { i, o }, text, c: 'marker' | 'yellow' | ... | null (a note without colour), note, t, line? }
 * `line: true` is a line highlight: whole clauses (o = 0 up to the end of the last clause), painted as one
 * stroke of ink per clause (class lh on the .cl, and a span.ink around its text) instead of marks.
 * Offsets count the clause's own text and leave out paragraph numbers (.pn) and note markers (.nm), so
 * they don't depend on reading mode, font or size, and survive every re-render of the same book.
 * The DOM parts run in the browser; toMarkdown is pure (tested in Node).
 */
(function (root) {
  'use strict';

  // Muted colours that sit behind text on all four skins (the mark backgrounds are per skin in styles.css).
  // 'marker' is the default: the skin's accent, softened, so it suits all four skins.
  const COLORS = [['marker', 'Marker', 'var(--accent)'], ['yellow', 'Yellow', '#E9B949'], ['green', 'Green', '#5DBB86'], ['blue', 'Blue', '#6A9BF0'], ['pink', 'Pink', '#EE7FA6'], ['purple', 'Purple', '#A68BF0']];
  // Names the reader gave the colours ("Question", "Idea"): { yellow: 'Question' }. colorName shows them.
  let custom = {};
  const defaultName = (c) => (COLORS.find((x) => x[0] === c) || [, ''])[1];
  const setNames = (o) => { custom = {}; for (const [c] of COLORS) { const v = o && typeof o[c] === 'string' ? o[c].replace(/\s+/g, ' ').trim().slice(0, 24) : ''; if (v) custom[c] = v; } };
  const isCustom = (c) => !!custom[c];
  const colorName = (c) => custom[c] || defaultName(c);
  const NOTE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4.5h14v10.5l-5 4.5H5z"/><path d="M14 19.5V15h5"/></svg>';
  const SKIP = '.pn, .nm';

  function textNodes(cl) {
    const out = [], w = cl.ownerDocument.createTreeWalker(cl, 4 /* NodeFilter.SHOW_TEXT */);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (!n.parentElement.closest(SKIP)) out.push(n);
    return out;
  }
  const clauseText = (cl) => textNodes(cl).map((n) => n.data).join('');
  const norm = (t) => String(t).replace(/\s+/g, ' ').trim();
  const isWord = (ch) => !!ch && /[\p{L}\p{N}'’]/u.test(ch);

  // Character offset of a DOM boundary point within a clause's text.
  function offsetIn(cl, node, off) {
    const b = cl.ownerDocument.createRange(); b.setStart(node, off); b.collapse(true);
    let n = 0;
    for (const t of textNodes(cl)) {
      if (t === node) return n + Math.min(off, t.length);
      if (b.comparePoint(t, t.length) <= 0) n += t.length; else break;
    }
    return n;
  }

  // A selection boundary as { i, o }. A boundary outside every clause (a heading, the gap between
  // clauses) snaps inward: a start to the beginning of the next clause, an end to the end of the last one.
  function pointAnchor(clauses, node, off, isEnd) {
    const el = node.nodeType === 1 ? node : node.parentElement;
    const cl = el && el.closest('.cl');
    if (cl && clauses[+cl.dataset.i] === cl) return { i: +cl.dataset.i, o: offsetIn(cl, node, off) };
    const b = node.ownerDocument.createRange(); b.setStart(node, off); b.collapse(true);
    let lo = 0, hi = clauses.length - 1, k = clauses.length; // first clause starting at or after the point
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (b.comparePoint(clauses[mid], 0) >= 0) { k = mid; hi = mid - 1; } else lo = mid + 1; }
    if (!isEnd) return k < clauses.length ? { i: k, o: 0 } : null;
    return k > 0 ? { i: k - 1, o: clauseText(clauses[k - 1]).length } : null;
  }

  function quote(clauses, s, e) {
    const parts = [];
    for (let i = s.i; i <= e.i; i++) {
      const t = clauseText(clauses[i]);
      parts.push(t.slice(i === s.i ? s.o : 0, i === e.i ? e.o : t.length));
    }
    return norm(parts.join(' '));
  }

  // DOM Range -> { s, e, text }, or null when it holds no clause text.
  function rangeToAnchor(clauses, range) {
    let s = pointAnchor(clauses, range.startContainer, range.startOffset, false);
    let e = pointAnchor(clauses, range.endContainer, range.endOffset, true);
    if (!s || !e) return null;
    // A start at the very end of a clause, or an end at the very start of one, belongs to the neighbour.
    if (s.i < e.i && s.o >= clauseText(clauses[s.i]).length) s = { i: s.i + 1, o: 0 };
    if (e.i > s.i && e.o === 0) e = { i: e.i - 1, o: clauseText(clauses[e.i - 1]).length };
    if (s.i > e.i || (s.i === e.i && s.o >= e.o)) return null;
    // Whole words: an end that falls inside a word moves out to the word's edge.
    const ts = clauseText(clauses[s.i]), te = clauseText(clauses[e.i]);
    while (s.o > 0 && isWord(ts[s.o - 1]) && isWord(ts[s.o])) s.o--;
    while (e.o < te.length && e.o > 0 && isWord(te[e.o - 1]) && isWord(te[e.o])) e.o++;
    const text = quote(clauses, s, e);
    return text ? { s, e, text } : null;
  }

  /* ---- Finding text again after the book itself was edited (pure: works on clause texts) ----
     Curly and straight quotes, dashes and odd spaces count as the same character, so a clean-up that
     straightens quotes doesn't lose what was quoted. Each maps to one character: offsets stay put. */
  const FOLD = { '‘': "'", '’': "'", '‚': "'", '‛': "'", '“': '"', '”': '"', '„': '"', '‟': '"', '–': '-', '—': '-', '\u00a0': ' ', '\t': ' ', '\n': ' ' };
  const fold = (t) => String(t).replace(/[‘’‚‛“”„‟–—\u00a0\t\n]/g, (c) => FOLD[c]);
  const same = (x, y) => fold(norm(x)) === fold(norm(y));
  // Every place `want` occurs in the whole text, as { s, e }, nearest to clause `near` first.
  function findQuote(texts, want, near) {
    want = fold(norm(want)); if (!want) return [];
    const starts = []; let joined = '';
    for (const t of texts) { starts.push(joined.length); joined += fold(t) + ' '; }
    const re = new RegExp(want.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, ' +'), 'g');
    const pos = (x) => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= x) lo = mid; else hi = mid - 1; } return { i: lo, o: x - starts[lo] }; };
    const out = []; let m;
    while ((m = re.exec(joined))) {
      const s = pos(m.index), e = pos(m.index + m[0].length);
      if (e.o === 0 && e.i > s.i) { e.i--; e.o = texts[e.i].length; }
      e.o = Math.min(e.o, texts[e.i].length);
      out.push({ s, e });
      if (out.length > 200) break;
    }
    return out.sort((x, y) => Math.abs(x.s.i - near) - Math.abs(y.s.i - near));
  }
  // A clause whose whole text is `text` (a pin), nearest to `near`; -1 if there is none.
  function findClause(texts, text, near) {
    const want = fold(norm(text)); let best = -1;
    if (want) for (let i = 0; i < texts.length; i++) if (fold(norm(texts[i])) === want && (best < 0 || Math.abs(i - near) < Math.abs(best - near))) best = i;
    return best;
  }
  /* Old clause number -> new one after an edit, from the clause texts before and after: clauses before
     the first change and after the last keep their place (shifted by the lines added or removed);
     in between, a text that is unique on both sides still matches. -1: not known. */
  function remap(oldT, newT) {
    let pre = 0; while (pre < oldT.length && pre < newT.length && oldT[pre] === newT[pre]) pre++;
    let suf = 0; while (suf < oldT.length - pre && suf < newT.length - pre && oldT[oldT.length - 1 - suf] === newT[newT.length - 1 - suf]) suf++;
    const shift = newT.length - oldT.length, mid = new Map();
    const count = (arr, from, to) => { const c = new Map(); for (let i = from; i < to; i++) c.set(arr[i], (c.get(arr[i]) || 0) + 1); return c; };
    const co = count(oldT, pre, oldT.length - suf), cn = count(newT, pre, newT.length - suf);
    const at = new Map(); for (let i = pre; i < newT.length - suf; i++) if (cn.get(newT[i]) === 1) at.set(newT[i], i);
    for (let i = pre; i < oldT.length - suf; i++) if (co.get(oldT[i]) === 1 && at.has(oldT[i])) mid.set(i, at.get(oldT[i]));
    return (i) => (i < pre ? i : i >= oldT.length - suf ? i + shift : mid.has(i) ? mid.get(i) : -1);
  }

  // Where an annotation is now: its stored anchor if the quote still matches there, else the quote
  // looked up a few clauses around it, else (with `ctx`, after an edit of the book) anywhere in the book,
  // nearest to where it was; null if it can't be found (shown as "could not be found" in the list).
  function locate(clauses, a, ctx) {
    const fits = (s, e) => clauses[s.i] && clauses[e.i] && s.i <= e.i && quote(clauses, s, e) === norm(a.text);
    if (a.s && a.e && fits(a.s, a.e)) return { s: a.s, e: a.e };
    // After an edit, one that was looked for by its text and its surroundings and not found stays lost.
    if (ctx && ctx.lost && ctx.lost.has(a.id)) return null;
    const near = locateNear(clauses, a, fits);
    if (near || !ctx || !a.s) return near;
    ctx.texts = ctx.texts || clauses.map(clauseText);
    for (const hit of findQuote(ctx.texts, a.text, a.s.i)) if (same(quote(clauses, hit.s, hit.e), a.text)) return hit;
    return null;
  }
  function locateNear(clauses, a, fits) {
    const want = norm(a.text); if (!want || !a.s) return null;
    const from = Math.max(0, a.s.i - 8), to = Math.min(clauses.length - 1, (a.e ? a.e.i : a.s.i) + 8);
    const map = []; let joined = '';
    for (let i = from; i <= to; i++) { map.push([i, joined.length]); joined += clauseText(clauses[i]) + ' '; }
    const at = joined.indexOf(want); if (at < 0) return null;
    const pos = (x) => { let k = map.length - 1; while (k > 0 && map[k][1] > x) k--; return { i: map[k][0], o: x - map[k][1] }; };
    const s = pos(at), e = pos(at + want.length);
    e.o = Math.min(e.o, clauseText(clauses[e.i]).length);
    return fits(s, e) ? { s, e } : null;
  }

  function wrap(cl, from, to, a) {
    let n = 0;
    for (const t of textNodes(cl)) {
      const a0 = n, z = n + t.length; n = z;
      const s = Math.max(from, a0), e = Math.min(to, z);
      if (e <= s) continue;
      let node = t;
      if (e < z) node.splitText(e - a0);
      if (s > a0) node = node.splitText(s - a0);
      const m = cl.ownerDocument.createElement('mark');
      m.className = 'hl hl-' + (a.c || 'none'); m.dataset.h = a.id;
      node.parentNode.insertBefore(m, node); m.appendChild(node);
    }
  }
  function marker(cl, a) {
    const marks = cl.querySelectorAll(`mark.hl[data-h="${a.id}"]`), last = marks[marks.length - 1];
    const b = cl.ownerDocument.createElement('button');
    b.type = 'button'; b.className = 'nm'; b.dataset.h = a.id; b.innerHTML = NOTE_SVG;
    b.setAttribute('aria-label', 'Note: ' + norm(a.note).slice(0, 80));
    if (last) last.after(b); else cl.appendChild(b);
  }
  // The ink of a line highlight: one span around the clause's text (its paragraph number stays outside), so
  // the stroke runs on from row to row. --k is how much of it is drawn (the reader sets it during a swipe).
  const inkOf = (cl) => Array.from(cl.children).find((n) => n.classList.contains('ink')) || null;
  function inkOn(cl) {
    let w = inkOf(cl); if (w) return w;
    w = cl.ownerDocument.createElement('span'); w.className = 'ink';
    w.append(...Array.from(cl.childNodes).filter((n) => !(n.nodeType === 1 && n.classList.contains('pn'))));
    cl.appendChild(w);
    return w;
  }
  function clearLine(cl) {
    const w = inkOf(cl); if (w) w.replaceWith(...w.childNodes);
    for (const k of Array.from(cl.classList)) if (k === 'lh' || k.startsWith('lh-')) cl.classList.remove(k);
    delete cl.dataset.lh;
  }
  function paintLine(cl, a, i) {
    cl.classList.add('lh', 'lh-' + (a.c || 'marker'));
    if (i === a.s.i) cl.classList.add('lh-t');
    if (i === a.e.i) cl.classList.add('lh-b');
    cl.dataset.lh = a.id;
    inkOn(cl);
  }
  function clear(cl) {
    clearLine(cl);
    cl.querySelectorAll('.nm').forEach((b) => b.remove());
    cl.querySelectorAll('mark.hl').forEach((m) => m.replaceWith(...m.childNodes));
    cl.normalize();
  }
  const order = (x, y) => x.s.i - y.s.i || x.s.o - y.s.o || y.e.i - x.e.i || y.e.o - x.e.o;

  // Paint annotations into the page. With `only` (clause indices), just those clauses are cleared and
  // painted again; without it the page is assumed fresh. Returns true if an anchor was moved (save it).
  function paint(clauses, anns, only, ctx) {
    const set = only ? new Set(only) : null;
    if (set) for (const i of set) if (clauses[i]) clear(clauses[i]);
    let moved = false;
    const placed = [];
    for (const a of anns) {
      const loc = locate(clauses, a, ctx);
      a.orphan = !loc;
      if (!loc) continue;
      if (loc.s.i !== a.s.i || loc.s.o !== a.s.o || loc.e.i !== a.e.i || loc.e.o !== a.e.o) { a.s = loc.s; a.e = loc.e; moved = true; }
      // Found again with its quotes or dashes changed by an edit: keep the quote as the text now reads.
      if (ctx) { const q = quote(clauses, a.s, a.e); if (q !== norm(a.text)) { a.text = q; moved = true; } }
      placed.push(a);
    }
    placed.sort(order);
    for (const a of placed) {
      for (let i = a.s.i; i <= a.e.i; i++) {
        if (set && !set.has(i)) continue;
        const cl = clauses[i];
        if (a.line) { paintLine(cl, a, i); continue; }
        wrap(cl, i === a.s.i ? a.s.o : 0, i === a.e.i ? a.e.o : clauseText(cl).length, a);
      }
      if (a.note && (!set || set.has(a.e.i))) marker(clauses[a.e.i], a);
    }
    return moved;
  }
  const span = (a) => { const out = []; if (a && a.s && a.e) for (let i = a.s.i; i <= a.e.i; i++) out.push(i); return out; };
  // What is left of the clauses si..ei once from..to are wiped off: none, one or two [start, end] runs.
  const cut = (si, ei, from, to) => [[si, Math.min(ei, from - 1)], [Math.max(si, to + 1), ei]].filter(([x, y]) => x <= y);
  const rects = (doc, id) => Array.from(doc.querySelectorAll(`mark.hl[data-h="${id}"], .cl[data-lh="${id}"] > .ink`)).flatMap((m) => Array.from(m.getClientRects()));

  /* ---- Markdown export (pure) ----
     groups: [{ chapter, items: [{ kind: 'highlight' | 'note' | 'pin', text, note, color, sec }] }] */
  function toMarkdown({ title, author, date, groups }) {
    const L = [`# ${title}`];
    if (author) L.push('', author);
    L.push('', `*Annotations exported from Codeshape Reader on ${date}.*`);
    for (const g of groups) {
      L.push('', `## ${g.chapter}`);
      for (const it of g.items) {
        L.push('', ...norm(it.text).split('\n').map((x) => '> ' + x));
        if (it.note) L.push('', ...String(it.note).trim().split(/\r?\n/));
        const label = it.kind === 'pin' ? 'Pin' : it.kind === 'note' ? 'Note' : isCustom(it.color) ? colorName(it.color) : `${colorName(it.color) || 'Highlight'} highlight`;
        L.push('', '*' + [label, it.sec].filter(Boolean).join(' · ') + '*');
      }
    }
    return L.join('\n') + '\n';
  }

  const api = { COLORS, colorName, defaultName, setNames, isCustom, NOTE_SVG, clauseText, rangeToAnchor, quote, locate, paint, inkOn, cut, span, rects, toMarkdown, fold, findQuote, findClause, remap };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.CS = root.CS || {}), (root.CS.marks = api);
})(typeof self !== 'undefined' ? self : this);
