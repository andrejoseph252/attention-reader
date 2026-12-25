/* Where a line of a book breaks, and how far in it sits: learned from shaped books, as two small sets of decision trees over
 * the grammar of the sentence (data/breaks.json). The breaks js/clause.js's rules would make are among the things they look at.
 *   use(clause, trees) -> (tokens) -> [{ at: token index, d: depth }], as clause.cuts gives them */
(function (root) {
  'use strict';
  const PUNCT = /^[^\p{L}\p{N}]+$/u, OPEN = new Set('“ " ‘ ( ['.split(' ')), FIN = /^(VBZ|VBP|VBD|MD)$/;
  const WORDS = new Set('that which who and but or if because when as for to so while not in of with by than what how whether where though although since then yet nor from on at whose whom before after until unless without rather instead like even only such more is are was were it he she they we you i this these those there , ; : — – -- ( ) " “ ” ? !'.split(' '));
  function look(T) {
    const n = T.length, low = T.map((x) => x.t.toLowerCase()), pun = T.map((x) => PUNCT.test(x.t)), L = T.map((_, i) => i), R = L.slice(), kids = T.map(() => []), deep = new Array(n).fill(0), nw = [0];
    T.forEach((x, i) => { if (x.h !== i) kids[x.h].push(i); nw.push(nw[i] + (pun[i] ? 0 : 1)); });
    for (let k = 0, moved = true; moved && k < n; k++) { moved = false; for (let i = 0; i < n; i++) { const h = T[i].h; if (L[i] < L[h]) { L[h] = L[i]; moved = true; } if (R[i] > R[h]) { R[h] = R[i]; moved = true; } } }
    for (let i = 0; i < n; i++) { let k = i, c = 0; while (T[k].h !== k && c < 60) { k = T[k].h; c++; } deep[i] = c; }
    const cross = new Array(n + 1).fill(0); T.forEach((x, i) => { if (x.h !== i && !pun[i]) { cross[Math.min(i, x.h) + 1]++; cross[Math.max(i, x.h) + 1]--; } }); for (let i = 1; i <= n; i++) cross[i] += cross[i - 1];
    const fin = (h) => FIN.test(T[h].tag) || kids[h].some((k) => /^aux/.test(T[k].dep) && FIN.test(T[k].tag)), sub = (h) => kids[h].some((k) => /^(nsubj|nsubjpass|expl|csubj)$/.test(T[k].dep));
    return { T, n, low, pun, L, R, kids, deep, nw, cross, fin, sub, word: (i) => (i < 0 || i >= n ? '-' : WORDS.has(low[i]) ? low[i] : '*'), dep: (i) => (i < 0 || i >= n ? '-' : T[i].dep), tag: (i) => (i < 0 || i >= n ? '-' : T[i].tag), len: (a, b) => (b < a ? 0 : nw[Math.min(n, b + 1)] - nw[Math.max(0, a)]) };
  }
  const CAT = 14;
  // one row for each place a line could begin: [place, 14 names, numbers]
  function places(S, ruled, other, book) {
    const { T, n, low, pun, L, R, kids, deep, nw, cross, fin, sub, word, dep, tag, len } = S, A = new Map(ruled.map((c) => [c.at, c])), B = new Map(other.map((c) => [c.at, c])), at = ruled.map((c) => c.at).sort((a, b) => a - b), rows = [];
    let br = 0, dash = 0; const lastP = [], nextP = new Array(n).fill(n); let p = 0; for (let i = 0; i < n; i++) { lastP.push(p); if (pun[i]) p = i + 1; } p = n; for (let i = n - 1; i >= 0; i--) { if (pun[i]) p = i; nextP[i] = p; }
    for (let i = 0; i < n; i++) {
      if (i && !(pun[i] && !OPEN.has(low[i]))) {
        let top = i; while (T[top].h !== top && L[T[top].h] === i) top = T[top].h; if (L[top] !== i) top = i;
        const up = T[top].h, a = A.get(i), b = B.get(i), before = at.filter((k) => k < i).pop() || 0, after = at.find((k) => k > i) || n, cc = kids[up].some((k) => T[k].dep === 'cc' && k < i && k >= i - 2);
        rows.push([i, word(i), word(i - 1), word(i - 2), word(i + 1), word(i + 2), tag(i), tag(i - 1), tag(i + 1), dep(i), dep(i - 1), dep(top), tag(top), dep(up), a ? a.k : '-',
          nw[i], nw[n], nw[n] - nw[i], len(i, R[top]), top - i, i - up, deep[top], deep[up], br, dash % 2, cross[i], a ? a.d + 1 : 0, b ? b.d + 1 : 0, len(before, i - 1), len(i, after - 1), at.length,
          L[up] < i && R[up] >= R[top] ? 1 : 0, R[i] - i, i - L[i], fin(top) ? 1 : 0, sub(top) ? 1 : 0, fin(up) ? 1 : 0, sub(up) ? 1 : 0, len(lastP[i], i - 1), len(i, nextP[i] - 1), pun[i - 1] ? 1 : 0, len(R[top] + 1, R[up]), len(L[up], i - 1), len(R[top] + 1, n - 1), cc ? 1 : 0,
          i >= 2 && pun[i - 1] && pun[i - 2] ? 1 : 0, kids[top].length, book ? 1 : 0]);
      }
      if (/^[([]$/.test(low[i])) br++; else if (/^[)\]]$/.test(low[i])) br = Math.max(0, br - 1); else if (/^(–|—|--)$/.test(low[i])) dash++;
    }
    return rows;
  }
  // the lines before this one are known: [2 + 6 names, numbers]
  function step(S, lines, q, ruled) {
    const { T, n, low, L, R, deep, nw, fin, sub, word, dep, tag, len } = S, a = lines[q].at, b = q + 1 < lines.length ? lines[q + 1].at - 1 : n - 1;
    let top = -1; for (let i = a; i <= b; i++) if ((T[i].h < a || T[i].h > b || T[i].h === i) && !S.pun[i] && (top < 0 || deep[i] < deep[top])) top = i; if (top < 0) top = a;
    const up = T[top].h, lineOf = (i) => { let k = 0; while (k + 1 < lines.length && lines[k + 1].at <= i) k++; return k; }, lu = lineOf(up), pd = lines[q - 1].d, ud = lu < q ? lines[lu].d : -1, r = ruled.find((c) => c.at === a), rp = ruled.filter((c) => c.at < a).pop();
    let root0 = -1; for (let i = 0; i < n; i++) if (T[i].h === i && !S.pun[i]) { root0 = i; break; }
    const main = lineOf(root0), lineTop = (k) => { const x = lines[k].at, y = k + 1 < lines.length ? lines[k + 1].at - 1 : n - 1; let t = -1; for (let i = x; i <= y; i++) if ((T[i].h < x || T[i].h > y || T[i].h === i) && !S.pun[i] && (t < 0 || deep[i] < deep[t])) t = i; return t < 0 ? x : t; }, pt = lineTop(q - 1);
    return [word(a), word(a - 1), word(a + 1), dep(top), tag(top), dep(up), dep(pt), word(lines[q - 1].at), pd, ud, q - lu, lu === q ? 1 : 0, r ? r.d - (rp ? rp.d : 0) : 9, r ? r.d : -1, q, lines.length, main - q, main < q ? lines[main].d : -1, up > b ? 1 : 0, T[pt].h === up && pt !== up ? 1 : 0, T[pt].h === top ? 1 : 0, up === pt ? 1 : 0, deep[top], deep[top] - deep[pt],
      len(a, b), len(lines[q - 1].at, a - 1), fin(top) ? 1 : 0, sub(top) ? 1 : 0, len(L[top], a - 1) > 0 ? 1 : 0, lines[0].x ? 1 : 0, nw[n], q > 1 ? lines[q - 2].d - pd : 0];
  }
  const SCAT = 8, UPD = 9; // UPD: how deep the line it hangs on sits, -1 if that one comes later
  // a set of trees: { names: [{ word: place }], trees: [[feature, limit, left, right, value]…] }
  const value = (m, row) => { let s = m.base; for (const t of m.trees) { let k = 0; while (t[k] >= 0) k = row[t[k]] <= t[k + 1] ? t[k + 2] : t[k + 3]; s += t[k + 1]; } return s; };
  const code = (m, row) => row.map((v, i) => (i < m.names.length ? (m.names[i][v] == null ? m.names[i]['?'] : m.names[i][v]) : v));
  // [{ at, d }]: the lines of a sentence
  function lay(T, ruled, other, book, M) {
    const S = look(T), r = ruled.slice().sort((a, b) => a.at - b.at), lines = [{ at: 0, d: 0 }];
    for (const row of places(S, r, other, book)) { const v = value(M.cut, code(M.cut, row.slice(1))), p = 1 / (1 + Math.exp(-v)); if (p > 0.45) lines.push({ at: row[0], d: 0, p }); }
    for (let q = 1; q < lines.length; q++) {
      const seen = step(S, lines, q, r), row = code(M.step, seen); let best = 0, most = -Infinity; M.step.sets.forEach((m, j) => { const v = value(m, row); if (v > most) { most = v; best = M.step.kinds[j]; } });
      let d = Math.max(0, Math.min(3, lines[q - 1].d + best));
      // in a very long sentence small mistakes add up: no deeper than one step in from the line it hangs on
      if (lines.length > 6 && seen[UPD] >= 0) d = Math.min(d, seen[UPD] + 1); lines[q].d = d;
    }
    return lines;
  }
  const use = (clause, M) => (T) => lay(T, clause.cuts(T, { close: true }), clause.cuts(T, { close: false }), true, M);
  const api = { use, lay, look, places, step, CAT, SCAT, value, code };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else (root.CS = root.CS || {}).breaks = api;
})(typeof self !== 'undefined' ? self : this);
