/* Highlights and notes: anchoring to the clause structure, painting them into the page, Markdown export.
 *
 * An annotation is anchored by clause index and character offset at each end, with the quoted text
 * kept as a check:
 *   { id, s: { i, o }, e: { i, o }, text, c: 'yellow' | ... | null (a note without colour), note, t }
 * Offsets count the clause's own text and leave out paragraph numbers (.pn) and note markers (.nm), so
 * they don't depend on reading mode, font or size, and survive every re-render of the same book.
 * The DOM parts run in the browser; toMarkdown is pure (tested in Node).
 */
(function (root) {
  'use strict';

  // Muted colours that sit behind text on all four skins (the mark backgrounds are per skin in styles.css).
  const COLORS = [['yellow', 'Yellow', '#E3B53B'], ['green', 'Green', '#58B27A'], ['blue', 'Blue', '#5A97EA'], ['pink', 'Pink', '#E8789F'], ['purple', 'Purple', '#9F86E8']];
  const colorName = (c) => (COLORS.find((x) => x[0] === c) || [, ''])[1];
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

  // Where an annotation is now: its stored anchor if the quote still matches there, else the quote
  // looked up a few clauses around it; null if it can't be found (shown as "moved" in the list).
  function locate(clauses, a) {
    const fits = (s, e) => clauses[s.i] && clauses[e.i] && s.i <= e.i && quote(clauses, s, e) === norm(a.text);
    if (a.s && a.e && fits(a.s, a.e)) return { s: a.s, e: a.e };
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
  function clear(cl) {
    cl.querySelectorAll('.nm').forEach((b) => b.remove());
    cl.querySelectorAll('mark.hl').forEach((m) => m.replaceWith(...m.childNodes));
    cl.normalize();
  }
  const order = (x, y) => x.s.i - y.s.i || x.s.o - y.s.o || y.e.i - x.e.i || y.e.o - x.e.o;

  // Paint annotations into the page. With `only` (clause indices), just those clauses are cleared and
  // painted again; without it the page is assumed fresh. Returns true if an anchor was moved (save it).
  function paint(clauses, anns, only) {
    const set = only ? new Set(only) : null;
    if (set) for (const i of set) if (clauses[i]) clear(clauses[i]);
    let moved = false;
    const placed = [];
    for (const a of anns) {
      const loc = locate(clauses, a);
      a.orphan = !loc;
      if (!loc) continue;
      if (loc.s.i !== a.s.i || loc.s.o !== a.s.o || loc.e.i !== a.e.i || loc.e.o !== a.e.o) { a.s = loc.s; a.e = loc.e; moved = true; }
      placed.push(a);
    }
    placed.sort(order);
    for (const a of placed) {
      for (let i = a.s.i; i <= a.e.i; i++) {
        if (set && !set.has(i)) continue;
        const cl = clauses[i];
        wrap(cl, i === a.s.i ? a.s.o : 0, i === a.e.i ? a.e.o : clauseText(cl).length, a);
      }
      if (a.note && (!set || set.has(a.e.i))) marker(clauses[a.e.i], a);
    }
    return moved;
  }
  const span = (a) => { const out = []; if (a && a.s && a.e) for (let i = a.s.i; i <= a.e.i; i++) out.push(i); return out; };
  const rects = (doc, id) => Array.from(doc.querySelectorAll(`mark.hl[data-h="${id}"]`)).flatMap((m) => Array.from(m.getClientRects()));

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
        const label = it.kind === 'pin' ? 'Pin' : it.kind === 'note' ? 'Note' : `${colorName(it.color) || 'Highlight'} highlight`;
        L.push('', '*' + [label, it.sec].filter(Boolean).join(' · ') + '*');
      }
    }
    return L.join('\n') + '\n';
  }

  const api = { COLORS, colorName, NOTE_SVG, clauseText, rangeToAnchor, quote, locate, paint, span, rects, toMarkdown };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.CS = root.CS || {}), (root.CS.marks = api);
})(typeof self !== 'undefined' ? self : this);
