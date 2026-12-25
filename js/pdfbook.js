/* A PDF only says where each piece of text sits. This turns that back into a book: lines, paragraphs, chapters, and what
 * was never part of the text (running headers, page numbers, printed contents, title and copyright pages).
 * Pure: pages in, book out; tested in Node (test/pdfbook.test.js).
 *   pages: [{ w, h, items: [{ s, x, y, h, w, f }] }]   y runs upwards, h is the letter size, f the font's name
 *   build(pages, { info, outline, keep }) -> { title, author, sections: [{ title, text, words, on, why }], out: [{ key, why, text, pages }] }
 * What looks like furniture is left out only on evidence (it repeats, or counts up), and is always listed in `out`;
 * putting its key in `keep` brings it back. When unsure, the text stays. */
(function (root) {
  'use strict';
  const ROMAN = /^(?=[ivxlcdm])m{0,3}(cm|cd|d?c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/i;
  const END = /[.?!…:]["”’')\]]*\d{0,3}$/;
  const mode = (m) => { let b = 0, k = 0; for (const [a, n] of m) if (n > b) { b = n; k = a; } return k; };
  const tally = (m, k, n) => m.set(k, (m.get(k) || 0) + n);
  const toNum = (s) => { if (/^\d+$/.test(s)) return +s; const v = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 }; let t = 0; const c = [...s.toLowerCase()].map((x) => v[x]); c.forEach((x, i) => { t += x < (c[i + 1] || 0) ? -x : x; }); return t; };

  /* ---- pieces -> lines, in reading order ---- */
  // Columns are found from the white between them: a page is laid on a grid, and the tallest clean strip with writing on both
  // sides splits it, then each part is looked at again. Any number of columns, and headings across them, come out in order.
  const CW = 2, CH = 3; // grid cell, in points
  function pieces(page) {
    const it = page.items.filter((i) => i.s.trim() && i.h > 0 && i.x > -20 && i.x < page.w + 20 && i.y > -5 && i.y < page.h + 5).map((i) => Object.assign({}, i, { s: i.s.replace(/[\u00A0\u2000-\u200A\u202F]/g, ' ') }));
    // bold faked by printing twice
    const seen = new Set();
    return it.filter((i) => { const k = i.s + '|' + Math.round(i.x / 1.5) + '|' + Math.round(i.y / 1.5); if (seen.has(k)) return false; seen.add(k); return true; });
  }
  const usualOf = (it) => mode(it.reduce((m, i) => { tally(m, Math.round(i.h * 2) / 2, i.s.length); return m; }, new Map()));
  // pieces on (nearly) the same baseline; small raised ones belong to the bigger line beside them
  function rowsOf(it) {
    const usual = usualOf(it), tiny = (i) => (i.h < usual * 0.82 ? 1 : 0), rows = [];
    for (const i of it.slice().sort((a, b) => tiny(a) - tiny(b) || b.y - a.y || a.x - b.x)) {
      const fits = rows.filter((q) => Math.abs(q.y - i.y) < 0.55 * Math.max(q.h, i.h) && (Math.abs(q.y - i.y) < 0.2 * Math.max(q.h, i.h) || i.h < q.h * 0.85 || q.h < i.h * 0.85)), gap = (q) => Math.min(...q.p.map((k) => Math.abs(i.x - k.x - k.w)));
      const r = fits.length > 1 ? fits.reduce((a, b) => (gap(b) < gap(a) ? b : a)) : fits[0];
      if (r) { r.p.push(i); if (i.h > r.h) { r.h = i.h; r.y = i.y; } } else rows.push({ y: i.y, h: i.h, p: [i] });
    }
    rows.forEach((r) => r.p.sort((a, b) => a.x - b.x));
    return rows.sort((a, b) => b.y - a.y);
  }
  function regions(it, page, hints) {
    const usual = usualOf(it), W = Math.ceil(page.w / CW) + 20, N = Math.ceil(page.h / CH) + 10, WIDE = Math.ceil(Math.max(6, usual * 0.62) / CW), tall = Math.max(4, Math.round(usual * 4.2 / CH)), out = [];
    const cut = (set, deep) => {
      if (set.length < 8 || deep > 14) { if (set.length) out.push(set); return; }
      const ink = Array.from({ length: N }, () => null);
      const y0 = (i) => Math.max(0, Math.floor((i.y - i.h * 0.18) / CH)), y1 = (i) => Math.min(N - 1, Math.floor((i.y + i.h * 0.68) / CH)), cx = (x) => Math.max(0, Math.min(W - 1, Math.floor((x + 20) / CW)));
      for (const i of set) for (let y = y0(i); y <= y1(i); y++) { const r = ink[y] || (ink[y] = new Uint8Array(W)); r.fill(1, cx(i.x), cx(i.x + i.w - 0.5) + 1); }
      const lo = [], hi = []; ink.forEach((r, y) => { if (!r) return; lo[y] = r.indexOf(1); hi[y] = r.lastIndexOf(1); });
      const left = Math.min(...set.map((i) => cx(i.x))), right = Math.max(...set.map((i) => cx(i.x + i.w)));
      let best = null;
      // a narrow strip counts too if it runs down many lines: chance gaps between words never do
      for (const [wide, need] of [[WIDE, tall], [2, tall * 2.5]]) for (let x = left + 8; x + wide < right - 8; x++) {
        let from = -1, both = 0, a = 0;
        const end = (y) => { if (both >= need && (!best || both > best.both * (wide < best.wide ? 1.15 : 1) + 1 || (both >= best.both - 1 && x === best.x1 + 1 && best.from === from && wide === best.wide))) { if (best && x === best.x1 + 1 && Math.abs(both - best.both) < 2 && best.from === from && wide === best.wide) best.x1 = x; else best = { x, x1: x, from, to: y - 1, both, wide }; } from = -1; both = 0; a = 0; };
        for (let y = 0; y < N; y++) {
          const r = ink[y]; if (!r) continue;
          let hit = false; for (let k = 0; k < wide && !hit; k++) hit = r[x + k] === 1;
          if (hit) { if (from >= 0) end(y); continue; }
          if (from < 0) from = y; if (lo[y] < x && hi[y] >= x + wide) both++;
        }
        if (from >= 0) end(N);
      }
      if (best) {
        const gx = ((best.x + best.x1 + best.wide) / 2) * CW - 20, inn = set.filter((i) => y0(i) >= best.from - 1 && y1(i) <= best.to + 1 && !(i.x < gx && i.x + i.w > gx + CW * 2));
        const A = inn.filter((i) => i.x + i.w / 2 < gx), B = inn.filter((i) => i.x + i.w / 2 >= gx), known = hints && hints.some((h) => Math.abs(h - gx) < 9);
        if (prose(A, known) && prose(B, known)) {
          const is = new Set(inn), top = Math.max(...inn.map((i) => i.y)), low = Math.min(...inn.map((i) => i.y));
          const rest = set.filter((i) => !is.has(i)), above = rest.filter((i) => i.y > (top + low) / 2), below = rest.filter((i) => i.y <= (top + low) / 2);
          if (above.length) cut(above, deep + 1); const mark = out.length; cut(A, deep + 1); cut(B, deep + 1); for (let k = mark; k < out.length; k++) out[k].cut = out[k].cut || gx; if (below.length) cut(below, deep + 1);
          return;
        }
      }
      out.push(set);
    };
    // a side is a column if its lines are lines of prose, not the cells of a table or the numbers of a list
    const prose = (set, known) => {
      if (set.length < 2) return false;
      const rows = rowsOf(set), x0 = Math.min(...set.map((i) => i.x)), x1 = Math.max(...set.map((i) => i.x + i.w)), w = x1 - x0; if (w < page.w * 0.13 || rows.length < 3) return false;
      const fill = rows.map((r) => r.p.reduce((a, i) => a + i.w, 0) / w).sort((a, b) => a - b), chars = rows.map((r) => r.p.reduce((a, i) => a + i.s.length, 0)).sort((a, b) => a - b), mid = rows.length >> 1;
      return known ? chars[mid] > 6 : fill[mid] > 0.55 && chars[mid] > 17;
    };
    cut(it, 0);
    return out;
  }
  function toLine(p, page, n, col, cx0, cx1) {
    const h0 = Math.max(...p.map((i) => i.h)), base = p.reduce((a, b) => (b.h > a.h ? b : a)).y;
    const hs = mode(p.reduce((m, i) => { tally(m, i.h, i.s.trim().length); return m; }, new Map())) || h0; let t = '', x = null; const marks = [], parts = [[]];
    p.forEach((i) => {
      const small = i.h < h0 * 0.82 && i.y > base + h0 * 0.12 && /^\s*(\d{1,3}|[*†‡§])\s*$/.test(i.s) && t;
      if (x != null && i.x - x > Math.max(1.1 * h0, 9) && !(i.h < h0 * 0.82 && i.s.trim().length < 4)) parts.push([]);
      parts[parts.length - 1].push(i.s);
      if (small) { marks.push(i.s.trim()); t = t.trimEnd() + '\uE000' + i.s.trim() + '\uE001'; x = i.x + i.w; return; } // a raised note number
      if (x != null && i.x - x > 0.13 * Math.min(h0, hs * 1.1) && !/\s$/.test(t) && !/^\s/.test(i.s)) t += ' ';
      t += i.s; x = i.x + i.w;
    });
    const big = p.reduce((a, b) => (b.s.length > a.s.length ? b : a)), len = p.reduce((a, i) => a + i.s.length, 0), part = (re) => p.reduce((a, i) => a + (re.test(i.f) ? i.s.length : 0), 0) > len * 0.6;
    // the words a line opens with in one and the same letter
    let run = ''; const f0 = face(p[0].f); for (const i of p) { if (face(i.f) !== f0 && i.s.trim()) break; run += (run && !/\s$/.test(run) && !/^\s/.test(i.s) ? ' ' : '') + i.s; }
    return { page: n, pw: page.w, run: run.replace(/\s+/g, ' ').trim(), y: base, h: mode(p.reduce((m, i) => { tally(m, Math.round(i.h * 2) / 2, i.s.trim().length); return m; }, new Map())), x0: p[0].x, x1: Math.max(...p.map((i) => i.x + i.w)), col, cx0, cx1, marks,
      parts: parts.length > 1 ? parts.map((q) => q.join(' ').trim()) : undefined, t: t.replace(/(?<!\S)(?:\p{L} ){3,}\p{L}(?!\S)/gu, (m) => (/\p{Lu}/u.test(m) ? m.replace(/ /g, '') : m)).replace(/\s+/g, ' ').trim(), bold: part(BOLD), slant: part(SLANT), em: p.some((i) => SLANT.test(i.f) && /\p{L}/u.test(i.s)) ? p.flatMap((i) => [...i.s.replace(/\s/g, '')].map((c) => [c, SLANT.test(i.f)])) : null, font: face(big.f), runFont: f0, pure: p.reduce((a, i) => a + (i.f === big.f ? i.s.length : 0), 0) > len * 0.9 };
  }
  const BOLD = /bold|black|heavy|semibold|demi|cmbx|\.B$/i, SLANT = /ital|obliq|slant|cmti|cmsl|\.B?I$|-(Bd|Md|Smbd)?It$/i;
  const face = (f) => (f || '').replace(/^[A-Z]{6}\+/, '').replace(/\+\w+$/, ''); // the font, whatever part of it this page carries
  // A chapter's big first letter, two or three lines tall, goes back to its word.
  function dropCaps(it) {
    const usual = usualOf(it);
    for (const c of it.filter((i) => /^["“‘'(]?\p{Lu}['’]?$/u.test(i.s.trim()) && i.h > usual * 1.7)) {
      const by = it.filter((i) => i !== c && i.h < c.h * 0.7 && i.x >= c.x + c.w * 0.6 && i.x < c.x + c.w + usual * 1.6 && i.y > c.y - usual * 0.4 && i.y < c.y + c.h * 0.95);
      const rows = [...new Set(by.map((i) => Math.round(i.y / 3)))]; if (rows.length < 2 && !(by.length && c.h < usual * 2.6)) continue;
      const first = by.reduce((a, b) => (b.y > a.y + 2 || (Math.abs(a.y - b.y) <= 2 && b.x < a.x) ? b : a));
      const rest = first.s.trimStart(), own = /^["“‘'(]?[AIO]$/.test(c.s.trim()) && (/^\s/.test(first.s) || first.x - c.x - c.w > usual * 0.32 && /^(\p{Ll}{2,}|\p{Lu})/u.test(rest));
      first.s = c.s.trim() + (own ? '\uE003' : '\uE002') + rest; first.w += first.x - c.x; first.x = c.x; c.s = ''; first.cap = true;
    }
    return it.filter((i) => i.s);
  }
  // drop: pieces already known to be headers and footers. hints: where columns part on this book's other pages.
  function linesOf(page, n, hints, drop) {
    const it = dropCaps(pieces(page).filter((i) => !drop || !drop.has(i.s + '|' + i.x + '|' + i.y))); if (!it.length) return [];
    const reg = regions(it, page, hints), list = [];
    reg.forEach((set, k) => { const cx0 = Math.min(...set.map((i) => i.x)), cx1 = Math.max(...set.map((i) => i.x + i.w)); for (const r of rowsOf(set)) list.push(toLine(r.p, page, n, reg.length > 1 ? k + 1 : 0, cx0, cx1)); });
    return Object.assign(list.filter((l) => l.t || l.marks.length), { cuts: [...new Set(reg.map((s) => s.cut).filter(Boolean))] });
  }
  // whole rows, straight across the page: enough to find headers and footers
  const edgesOf = (page, n) => rowsOf(pieces(page)).map((r) => Object.assign(toLine(r.p, page, n, 0, 0, 0), { p: r.p }));

  /* ---- running headers, footers and page numbers ---- */
  const shapeOf = (t) => t.toLowerCase().replace(/\d+/g, '#').replace(/[^\p{L}#]+/gu, ' ').trim();
  function furniture(all, pages, keep) {
    const near = all.map((ls) => { const s = ls.slice().sort((a, b) => b.y - a.y); s.forEach((l, i) => { l.up = s[i - 1]; l.down = s[i + 1]; }); return s.filter((l, i) => i < 2 || i > s.length - 3); });
    const seen = new Map(), out = new Map(), drop = new Set(), steps = new Map();
    near.forEach((ls, p) => { const o = new Set(); ls.forEach((l) => { if (l.y > pages[p].h * 0.82 || l.y < pages[p].h * 0.16) for (const m of l.t.matchAll(/(?:^|[\s|•·–—-])(\d{1,4}|[ivxlc]+)(?=$|[\s|•·–—-])/giu)) if (/^\d/.test(m[1]) || ROMAN.test(m[1])) o.add(toNum(m[1]) - p); }); o.forEach((x) => tally(steps, x, 1)); });
    near.forEach((ls, p) => ls.forEach((l) => {
      const edge = l.y > pages[p].h * 0.82 ? 'top' : l.y < pages[p].h * 0.16 ? 'foot' : ''; if (!edge) return;
      l.edge = edge; l.outer = ls.every((q) => (edge === 'top' ? q.y <= l.y + 2 : q.y >= l.y - 2)); const bare = l.t.replace(/^[\s\-–—|[(·•]+|[\s\-–—|\])·•.]+$/g, '').replace(/^(page|p\.?)\s*/i, '');
      if (/^\d{1,4}$/.test(bare) || ROMAN.test(bare)) l.num = toNum(bare);
      // a number at either end is a page number only if it moves with the pages; "CHAPTER IV" is not one
      let words = l.t; const a = words.match(/^\s*(\d+|[ivxlc]+)[\s|•·–—-]+(?=\p{L})/iu), b = words.match(/[\s|•·–—-]+(\d+|[ivxlc]+)\s*$/iu);
      for (const m of [a, b]) if (m && !LABEL.test(l.t) && (/^\d/.test(m[1]) || ROMAN.test(m[1]))) { const o = toNum(m[1]) - p; if (steps.get(o) >= 3) { words = words.replace(m[0], ' '); l.paged = true; } }
      // a line set like the text and close to more of it is text, even if it comes again (a refrain)
      const next = edge === 'top' ? l.down : l.up; if (!l.outer && next && Math.abs(next.y - l.y) < l.h * 1.5 && Math.abs(next.h - l.h) < 0.3) return;
      const key = words.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
      if (key) { l.key = edge + ':' + key; l.bare = words.replace(/\s+/g, ' ').trim(); if (!seen.has(l.key)) seen.set(l.key, []); seen.get(l.key).push(l); }
    }));
    // the same words around numbers that change ("Vol 3, e25159 p. 4")
    const loose = new Map(); near.flat().forEach((l) => { if (!l.key || LABEL.test(l.t)) return; const k = l.key.replace(/\w*\d\w*/g, '#'); if ((k.match(/\p{L}{2,}/gu) || []).length < 2) return; if (!loose.has(k)) loose.set(k, []); loose.get(k).push(l); });
    for (const [k, ls] of loose) if (k.includes('#') && ls.length > 2 && new Set(ls.map((l) => l.key)).size > 1) { ls.forEach((l) => { const o = seen.get(l.key); o.splice(o.indexOf(l), 1); l.key = k; }); seen.set(k, ls); }
    const put = (l, why, key) => { if (!out.has(key)) out.set(key, { key, why, text: why === 'Page numbers' ? '' : l.bare || l.t, pages: 0 }); out.get(key).pages++; if (!(keep && keep.has(key))) drop.add(l); };
    for (const [k, ls] of seen) {
      // the same words in the same place on three pages or more; a line that is also set like a heading must repeat on neighbours
      const ys = ls.map((l) => l.y).sort((a, b) => a - b), y = ys[ys.length >> 1], same = ls.filter((l) => Math.abs(l.y - y) < 12);
      const close = same.some((l, i) => same[i + 2] && same[i + 2].page - l.page <= 6);
      if (same.length >= 3 && close) same.forEach((l) => put(l, k[0] === 't' ? 'Repeated at the top' : 'Repeated at the foot', k));
    }
    // words beside a number that keeps step with the pages, at the very edge of the page
    near.flat().forEach((l) => { if (l.paged && l.outer && l.key && !drop.has(l) && l.bare.length < 90) put(l, l.edge === 'top' ? 'Repeated at the top' : 'Repeated at the foot', l.key); });
    // running chapter titles: other words in the very place, and size, of a line already known to repeat
    const slots = [...drop].map((l) => ({ y: l.y, h: l.h, e: l.edge }));
    near.forEach((ls) => ls.forEach((l) => {
      if (drop.has(l) || !l.edge || !l.outer || !l.key || l.num != null || !slots.some((q) => q.e === l.edge && Math.abs(q.y - l.y) < 1.5 && Math.abs(q.h - l.h) < 0.6)) return;
      const next = l.edge === 'top' ? l.down : l.up; if (next && Math.abs(next.y - l.y) > l.h * 1.7) put(l, l.edge === 'top' ? 'Repeated at the top' : 'Repeated at the foot', 'slot:' + l.edge);
    }));
    // numbers that go up with the pages
    const nums = near.flat().filter((l) => l.num != null && !drop.has(l)), step = new Map();
    nums.forEach((l) => tally(step, l.num - l.page, 1));
    nums.forEach((l) => { const o = l.num - l.page; if (nums.length > 4 && !nums.some((q) => q !== l && q.num - q.page === o && Math.abs(q.y - l.y) < 3)) return; if (step.get(l.num - l.page) >= 3 || (step.get(l.num - l.page) >= 2 && l.edge === 'foot') || (nums.length > 3 && l.edge === 'foot')) put(l, 'Page numbers', 'num'); });
    return { drop, out: [...out.values()] };
  }

  /* ---- what each block is ---- */
  // the small words that running English (or any of its neighbours) cannot do without, and lists of names do
  const SMALLWORDS = /^(the|of|and|to|in|a|is|that|it|for|as|was|with|be|by|on|not|he|his|but|are|this|from|or|have|an|they|which|you|we|i|her|she|had|at|all|if|so|what|my|me|were|has|been|these|their|its|can|may|de|la|el|los|que|y|en|les|des|et|le|der|die|und|das|von)$/;
  const talk = (t) => { const w = t.toLowerCase().match(/\p{L}+/gu) || []; return w.length < 8 ? 0 : w.filter((x) => SMALLWORDS.test(x)).length / w.length; };
  const CAP = /^(?:supplementary |supporting |extended data |online )?(fig(?:ure|s)?|table|scheme|plate|box|chart|algorithm|video|movie|photo|illustration|exhibit|map|diagram)s?\.?\s*(?:[A-Z]?\d+(?:\.\d+)*|[IVX]+)(?![\p{L}\d])/iu;
  const REFS = /^(?:[\dIVX]+[.)]?\s*)?(references?( and notes| cited| list)?|bibliography|(select(ed)? |general )?bibliography|works cited|literature( cited)?|cited literature|further reading)\s*[.:]?$/i;
  const BACK = /^(?:[\dIVX]+[.)]?\s*)?(acknowledge?ments?|(corresponding )?authors?|associated content|complete contact information|authors?[’']?s?[’']? (contributions?|information|details|statement)|(statement of )?(competing|conflicts?|declarations?)( of)?( competing| conflicting| financial)? interests?s?|funding|financial (support|disclosure)s?|(data|code|data and code)( and materials?)? (availability|sharing|accessibility)( statement)?|availability of (data|supporting).*|supplement(ary|al) (materials?|information|data|files?)|supporting information|electronic supplementary material|additional (information|files?)|publisher[’']?s? note|open access|ethic(s|al) (approval|statement|considerations?|declarations?).*|consent (for|to) .*|declarations?|disclosures?|pre-?publication history|abbreviations( used)?|notes on contributors|orcid( ids?)?|patient consent.*|provenance and peer review|transparency.*|footnotes|credit author.*|institutional review board.*|informed consent.*|sample availability.*|trial registration)\s*[.:]?$/i;
  function kinds(lines, S) {
    const { H, LEAD, L, R, paper } = S, fam = new Map(); lines.forEach((l) => { if (Math.abs(l.h - H) < 0.6) tally(fam, l.font, l.t.length); }); const F = mode(fam);
    // lines set alike, one under another
    const blocks = []; let b = null;
    lines.forEach((l, i) => {
      const a = lines[i - 1], dy = a ? a.y - l.y : 0;
      const same = b && a.page === l.page && a.col === l.col && Math.abs(a.h - l.h) < 0.7 && a.bold === l.bold && !(a.font !== l.font && (a.pure && l.pure || a.pure && b.lines.length < 4 && b.lines.every((x) => x.font === a.font) && a.x1 < R(a) - (R(a) - L(a)) * 0.06)) && dy > 0 && dy < Math.max(l.h * 1.75, b.dy ? b.dy * 1.3 : 0) && !(b.dy && dy > b.dy * 1.3 && dy > l.h * 1.25);
      if (same) { b.lines.push(l); if (!b.dy || dy < b.dy) b.dy = dy; } else { b = { lines: [l], dy: 0, q: blocks.length }; blocks.push(b); }
      l.blk = b;
    });
    for (const k of blocks) {
      const n = k.lines, l = n[0], t = n.map((x) => x.t).join(' ');
      k.t = t; k.h = l.h; k.w = Math.max(...n.map((x) => x.x1)) - Math.min(...n.map((x) => x.x0));
      const full = R(l) - L(l) || k.w;
      k.fill = n.slice(0, n.length > 1 ? -1 : 1).reduce((a, x) => a + (x.x1 - x.x0), 0) / Math.max(1, n.length - 1) / full;
      k.cells = n.filter((x) => x.parts).length / n.length; k.num = (t.match(/[\d.,%±–−<>=()]/g) || []).length / t.replace(/\s/g, '').length;
      k.other = Math.abs(l.h - H) > 0.6 || l.font !== F && l.pure; k.long = t.length / n.length;
      k.prose = n.length > 1 && k.cells < 0.34 && k.num < 0.3 && k.long > 24 && k.fill > 0.6;
      k.body = !k.other && !l.bold && (k.prose || n.length === 1 && k.num < 0.3 && !l.parts && k.w > full * 0.8);
    }
    const mark = (k, kind) => { if (k && !k.kind) k.kind = kind; };
    blocks.forEach((k, q) => {
      const l = k.lines[0], m = l.t.match(CAP); if (!m || k.kind) return;
      const after = l.t.slice(m[0].length), pv = blocks[q - 1], styled = k.other || l.bold || (l.runFont !== F && CAP.test(l.run));
      if (!(styled || (/^\s*([.:|–—]|$)/.test(after) && (!pv || pv.lines[0].page !== l.page || pv.lines[pv.lines.length - 1].y - l.y > LEAD * 1.3 || pv.lines[0].col !== l.col)))) return;
      if (/^\s+(shows?|and|is|was|presents?|gives?|lists?|summari|illustrat|in|of|also|we|the|provides?|indicates?|demonstrat|depicts?|display|reports?|contains?|compares?)\b/.test(after) && !k.other && l.runFont === F) return;
      k.kind = 'captions'; const isT = /^(supplementary |extended data )?table/i.test(l.t), y = l.y;
      let j = q + 1, rows = 0;
      for (; j < blocks.length; j++) {
        const n = blocks[j], a = n.lines[0], z = blocks[j - 1].lines[blocks[j - 1].lines.length - 1]; if (a.page !== l.page || n.kind) break;
        if (a.t.match(CAP)) break;
        const near = a.col === z.col && z.y - a.y > 0 && z.y - a.y < Math.max(LEAD, a.h * 1.3) * 1.9;
        if (isT) { if (a.y > y + 3 || n.body && (n.prose || !near) || isHead(n, blocks[j + 1])) break; n.kind = 'tables'; rows++; } else if (near && (n.other || rows === 0 && j === q + 1 && l.bold && !n.body) && !isHead(n, blocks[j + 1]) && a.h < l.h + 0.7 && a.h < H + 0.6) n.kind = 'captions'; else break;
      }
    });
    // rows of figures and cells with no title of their own
    for (let q = 0; q < blocks.length; q++) { let j = q, n = 0, c = 0; while (j < blocks.length && !blocks[j].kind && !blocks[j].body && blocks[j].lines[0].page === blocks[q].lines[0].page && (blocks[j].cells > 0.4 || blocks[j].num > 0.45)) { n += blocks[j].lines.length; c += blocks[j].cells > 0.4 ? blocks[j].lines.length : 0; j++; } if (n > 3 && c > 1) for (let k = q; k < j; k++) mark(blocks[k], 'tables'); if (j > q) q = j - 1; }
    // a list of references that no heading announces: surnames with initials, and years, thick on the ground
    if (paper) {
      const ref = (k) => k.t.length > 60 && talk(k.t) < 0.24 && (k.t.match(/\b(19|20)\d\d\b/g) || []).length >= Math.max(1, k.lines.length / 5) && (k.t.match(/\p{Lu}[\p{L}’'-]+,? (\p{Lu}\.?[ -]?){1,3}(?=[,.;: ]|$)/gu) || []).length >= Math.max(2, k.lines.length / 4);
      let from = blocks.length; for (let q = blocks.length - 1, miss = 0; q > blocks.length * 0.3 && miss < 6; q--) { if (blocks[q].kind) continue; if (ref(blocks[q])) { from = q; miss = 0; } else miss += blocks[q].body && blocks[q].lines.length > 5 ? 6 : 1; }
      if (blocks.slice(from).filter(ref).length > 2) for (let q = from; q < blocks.length; q++) if (!isHead(blocks[q], blocks[q + 1]) && (ref(blocks[q]) || talk(blocks[q].t) < 0.24)) mark(blocks[q], 'refs');
    }
    // the words inside a figure: scraps in another letter, on a page that has a caption
    const by = new Map(); blocks.forEach((k) => { const p = k.lines[0].page; if (!by.has(p)) by.set(p, []); by.get(p).push(k); });
    for (const ks of by.values()) {
      const scraps = ks.filter((k) => !k.kind && !k.body && !isHead(k, blocks[k.q + 1]) && !k.prose && k.other && (k.h < H - 0.7 || k.long < 14 || k.num > 0.4) && !(k.h > H * 1.1 && k.long > 8) && !(k.h >= H - 0.3 && k.lines.length === 1 && LABEL.test(k.t)));
      if (ks.some((k) => k.kind === 'captions') ? scraps.length : scraps.filter((k) => k.long < 20).length > 5) scraps.forEach((k) => { if (!k.lines.some((l) => l.note)) mark(k, 'labels'); });
    }
    function isHead(k, n) { return k.lines.length < 3 && k.h >= H - 0.3 && (k.lines[0].bold || k.other && k.lines[0].font !== F || k.h > H * 1.1) && k.long > 3 && k.num < 0.3 && !k.cells && n && n.body && n.lines[0].page === k.lines[0].page; }
    return { blocks, F };
  }

  // A paper's first page: the title stays, the names, addresses and dates around it go.
  function opening(blocks, H, F) {
    const p1 = blocks.filter((k) => k.lines[0].page === 0 && !k.kind), abs = blocks.findIndex((k) => k.lines[0].page < 3 && /^(abstract|a\s?b\s?s\s?t\s?r\s?a\s?c\s?t|summary)\b/i.test(k.t));
    const title = p1.filter((k) => k.t.split(' ').length > 3 && k.h > H * 1.1 && !/https?:|doi/i.test(k.t)).sort((a, b) => b.h - a.h || a.q - b.q)[0]; if (!title) return;
    title.lines.forEach((l) => { l.head = 1; l.inHead = title; l.title = true; });
    const first = abs >= 0 ? abs : blocks.findIndex((k) => k.q > title.q && k.body && k.prose && k.lines.length > 2);
    blocks.forEach((k) => { if (k.kind || k === title || k.lines[0].page > 2) return; if (k.q < first && !(talk(k.t) > 0.22 && k.lines.length > 2) || k.lines[0].page < 2 && (/^(key ?words?|correspondence|received|accepted|published|citation|copyright|editor|academic editor|doi|e-?mail|©|\*? ?corresponding|department of|open access|(how )?to cite|cite this|categories|review (began|ended)|subject areas?|author for correspondence)\b/i.test(k.t) || k.other && k.h < H - 0.4 && k.q > first && k.lines[0].page === 0 && (talk(k.t) < 0.22 || k.lines.length < 3 || /creative commons|open.access article|unrestricted|licen[sc]e|©|@|universit|department|published by|copyright/i.test(k.t)))) k.kind = 'front'; });
  }

  /* ---- the book ---- */
  const LABEL = /^(?:(?:chapter|book|part|section|canto|letter|lecture|sermon|homily|volume)\s+(?:[ivxlcdm]+|\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|the \w+)|[ivxlcdm]+|\d{1,3})\.?$/i;
  const NAMED = /^(prologue|epilogue|preface|foreword|introduction|conclusion|afterword|appendix|notes|bibliography|index|acknowledg\w+|contents|table of contents|dedication)\b/i;
  /* A photographed book with computer-read text behind it: letter sizes wobble from line to line and say nothing about bold.
   * So sizes are evened out first: a line is a heading only if it is clearly larger and stands apart (or opens with "§ 2."). */
  function steady(lines, wobbly) {
    const all = lines.flatMap((l) => Array(Math.ceil(l.t.length / 10)).fill(l.h)).sort((a, b) => a - b), H = all[all.length >> 1] || 10;
    if (all.filter((h) => Math.abs(h - H) < 0.3).length > all.length * 0.6) return false;
    if (!wobbly) return false;
    const leads = new Map(), w = lines.map((l) => l.x1 - l.x0).sort((a, b) => a - b)[Math.floor(lines.length * 0.7)] || 1;
    lines.forEach((b, i) => { const a = lines[i - 1]; if (a && a.page === b.page && a.y > b.y) tally(leads, Math.round((a.y - b.y) * 2) / 2, 1); });
    const lead = mode(leads) || H * 1.5, gap = (i) => (lines[i - 1] && lines[i - 1].page === lines[i].page ? lines[i - 1].y - lines[i].y : 1e3), upper = (l) => l.t === l.t.toUpperCase();
    const PART = /^(§ ?|\()[\dlI]{1,2} ?\.\)? \S/;
    // words the reading ran together: "ofChristianity", "TheArians"
    lines.forEach((l) => { l.t = l.t.replace(/(?<![\p{L}’'])([Oo]f|[Tt]he|[Ii]n|[Tt]o|[Aa]nd|[Bb]y)(?=\p{Lu}(?:\p{L}|(?!\S)))/gu, '$1 ').replace(/^l(?=\. \p{Lu})/u, '1').replace(/(?<=[.,”’])\[\d{1,2}[lIJ|](?!\S)/, ''); });
    const big = lines.map((l) => !(PART.test(l.t) && l.h < H * 1.68) && l.h >= H * 1.36 && (l.x1 - l.x0 < w * 0.9 || upper(l)));
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (big[i] && (gap(i) > lead * 1.25 || (i && lines[i - 1].big))) {
        let j = i + 1; l.t = l.t.replace(/^(part|chapter|section|book)([ivxl]+)(?=\.?$)/i, '$1 $2');
        while (j < lines.length && gap(j) <= Math.max(lead * 1.3, l.h * 1.35) && (big[j] || (upper(lines[j]) && /\p{L}/u.test(lines[j].t)))) j++;
        const h = (LABEL.test(l.t) ? l.h : Math.max(...lines.slice(i, j).map((x) => x.h))) >= H * 1.68 ? H * 2 : H * 1.5;
        for (; i < j; i++) { lines[i].h = h; lines[i].big = true; } i--; continue;
      }
      l.h = H;
      if (PART.test(l.t) && l.x1 - l.x0 < w * 0.6 && l.t.length < 70 && gap(i) > lead * 1.25) { l.sub = true; l.t = l.t.replace(/^(§ ?|\()([\dlI]{1,2}) ?\./, (_, a, n) => a.trim() + (a[0] === '§' ? ' ' : '') + n.replace(/[lI]/g, '1') + '.'); }
    }
    return true;
  }
  /* Numbered divisions ("2." alone on a line, starting again in every chapter) belong to the paragraph they open. */
  function numbered(lines, mid) {
    const val = (l) => (/^(?=.*[\dlIi])[\dlIioO]{1,3}\s?[.\-•]?$/.test(l.t) && Math.abs((l.x0 + l.x1) / 2 - mid(l)) < 14 ? +l.t.replace(/[^\dlIioO]/g, '').replace(/[lIi]/g, '1').replace(/[oO]/g, '0') : 0);
    const c = lines.map((l, i) => ({ l, i, v: val(l) })).filter((x) => x.v && lines[x.i + 1] && !lines[x.i + 1].big && !LABEL.test(lines[x.i + 1].t));
    const again = c.filter((x, i) => i && x.v <= c[i - 1].v).length, on = c.filter((x, i) => i && x.v === c[i - 1].v + 1).length;
    if (c.length < 5 || !again || on < c.length * 0.5) return;
    c.forEach((x) => { x.l.gone = true; lines[x.i + 1].num = x.v; });
  }
  function build(pages, opt) {
    opt = opt || {}; const info = opt.info || {};
    const f = furniture(pages.map((p, n) => edgesOf(p, n)), pages, opt.keep), gone = pages.map(() => new Set());
    f.drop.forEach((l) => l.p.forEach((i) => gone[l.page].add(i.s + '|' + i.x + '|' + i.y)));
    let all = pages.map((p, n) => linesOf(p, n, null, gone[n]));
    // where columns part on most pages, pages with little text part there too
    const cuts = all.flatMap((l) => l.cuts || []), hints = cuts.filter((c) => cuts.filter((d) => Math.abs(c - d) < 6).length > pages.length * 0.3);
    if (hints.length) all = pages.map((p, n) => linesOf(p, n, hints, gone[n]));
    const lines = all.flat();
    if (lines.some((l) => /[\uE002\uE003]/.test(l.t))) {
      const has = new Set(lines.map((l) => l.t).join(' ').toLowerCase().match(/\p{L}+/gu) || []);
      lines.forEach((l) => { l.t = l.t.replace(/(\p{L}['’]?)([\uE002\uE003])(\p{L}*)/u, (_, c, m, w) => { const one = has.has((c + w).toLowerCase()), two = /^[AIO]$/.test(c) && has.has(w.toLowerCase()); return c + (two && (!one || m === '\uE003') ? ' ' : '') + w; }).replace(/[\uE002\uE003]/g, ''); });
    }
    // raised note numbers go when they count up like notes; a lone raised figure (10²) stays, raised
    const ms = lines.flatMap((l) => l.marks), nn = ms.filter((x) => /^\d/.test(x)).map(Number), up = nn.filter((x, i) => i && (x === nn[i - 1] + 1 || x === 1)).length, notes = ms.length > 2 && (nn.length < 3 || up > nn.length * 0.5);
    if (notes) f.out.push({ key: 'marks', why: 'Small note numbers', text: '', pages: new Set(lines.filter((l) => l.marks.length).map((l) => l.page)).size });
    const hide = notes && !(opt.keep && opt.keep.has('marks'));
    lines.forEach((l) => { l.t = l.t.replace(/\uE000([^\uE001]*)\uE001/g, (_, d) => (hide ? '' : d.replace(/\d/g, (c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]))).trim(); });
    if (!lines.length) return { title: info.Title || '', author: info.Author || '', sections: [], out: f.out, words: 0 };
    // "[12]" in the text, counting up: a note's number too
    const refs = lines.flatMap((l) => [...l.t.matchAll(/(?<=\S ?)\[\s?([\do]{1,3})\.?\s?\]/g)].map((m) => +m[1].replace(/o/g, '0'))), rise = refs.filter((x, i) => i && x > refs[i - 1] && x < refs[i - 1] + 15).length;
    if (refs.length > 5 && rise > refs.length * 0.6) {
      f.out.push({ key: 'refs', why: 'Note numbers in brackets', text: '', pages: new Set(lines.filter((l) => /\S ?\[\s?[\do]{1,3}\.?\s?\]/.test(l.t)).map((l) => l.page)).size });
      if (!(opt.keep && opt.keep.has('refs'))) lines.forEach((l) => { l.t = l.t.replace(/(?<=\S)\s?\[\s?[\do]{1,3}\.?\s?\]/g, ''); });
    }
    // a set book uses two or three sizes of letter for most of its text; read off photographs, there are dozens
    const bins = new Map(); let sum = 0, many = 0; pages.forEach((p) => p.items.forEach((i) => tally(bins, Math.round(i.h * 10), i.s.length)));
    const most = [...bins.values()].reduce((a, n) => a + n, 0) * 0.8; for (const n of [...bins.values()].sort((a, b) => b - a)) { if (sum > most) break; sum += n; many++; }
    const uneven = steady(lines, many > 5);
    // in a photographed book the same numbers are misread in many ways ("!⁶!", "[¹²]", "!^!")
    if (uneven) {
      const D = '[⁰¹²³⁴⁵⁶⁷⁸⁹^]', re = new RegExp(`(?<=[.,;:?!”’])(?=\\S{0,5}${D})[!\\[\\]|lJ\\d⁰¹²³⁴⁵⁶⁷⁸⁹^]{1,6}(?!\\S)|(?<=[.,;?”’])[!\\[l1]{0,2}\\d{1,2}[\\]!](?!\\S)|(?<=\\S)\\s?(?:[!\\[|]\\s?l?${D}+l?\\s?[!\\]|]|[!\\[|]?(?:(?<!\\p{L})l)?${D}+(?:l(?!\\p{L}))?\\]?)`, 'gu'), has = lines.filter((l) => l.t.search(re) >= 0);
      if (has.length > 5) {
        let o = f.out.find((x) => x.key === 'refs'); if (!o) f.out.push(o = { key: 'refs', why: 'Note numbers in brackets', text: '', pages: 0 });
        o.why = 'Small note numbers'; o.pages += new Set(has.map((l) => l.page)).size;
        if (!(opt.keep && opt.keep.has('refs'))) has.forEach((l) => { l.t = l.t.replace(re, ''); });
      }
    }
    const hs = new Map(), lefts = new Map(), rights = new Map(), leads = new Map();
    const till = lines.findIndex((l, i) => i > lines.length * 0.3 && REFS.test(l.t)); lines.forEach((l, i) => { if (till < 0 || i < till) tally(hs, l.h, l.t.length); }); const H = mode(hs);
    const isBody = (l) => Math.abs(l.h - H) <= 0.6;
    lines.forEach((l) => { if (isBody(l) && l.t.length > 25) { const k = l.col + (l.col ? '' : l.page % 2 ? 'o' : 'e'); if (!lefts.has(k)) { lefts.set(k, new Map()); rights.set(k, new Map()); } tally(lefts.get(k), Math.round(l.x0), 1); tally(rights.get(k), Math.round(l.x1 / 3) * 3, 1); } });
    const L = (l) => { const m = lefts.get(l.col + (l.col ? '' : l.page % 2 ? 'o' : 'e')); return m ? mode(m) : l.x0; }, R = (l) => { const m = rights.get(l.col + (l.col ? '' : l.page % 2 ? 'o' : 'e')); return m ? mode(m) : l.x1; };
    for (let i = 1; i < lines.length; i++) { const a = lines[i - 1], b = lines[i]; if (a.page === b.page && a.col === b.col && isBody(a) && isBody(b) && a.y > b.y) tally(leads, Math.round((a.y - b.y) * 2) / 2, 1); }
    const LEAD = mode(leads) || H * 1.2;

    // footnotes: smaller print running to the foot of a page (or column), opening with a number or mark
    const known = new Set(lines.map((l) => l.t).join(' ').toLowerCase().match(/\p{L}+(?:-\p{L}+)*/gu) || []);
    let before = false; // did the column before this one end in notes? then small print can open this one
    for (const ls of all) for (const col of new Set(ls.map((l) => l.col))) {
      const c = ls.filter((l) => l.col === col); let i = c.length; while (i > 0 && c[i - 1].h < H * 0.93) i--;
      if (!c.length) continue;
      const open = i > 0 || before; before = false;
      if (i < c.length && open && /^(\d{1,3}|[*†‡§])/.test(c[i].t || c[i].marks[0] || '')) { before = true; for (const l of c.slice(i)) l.note = true; }
    }

    // "Footnotes:" on a line of its own: what follows is notes, up to the next heading
    let inNotes = false; lines.forEach((l, i) => { if (/^(foot|end)notes:?$/i.test(l.t)) { inNotes = true; l.gone = true; return; } if (l.big || (!uneven && l.h > H * 1.12)) inNotes = false; if (inNotes) l.note = true; });
    // printed contents: the page that says so and those after it, until lines run the full width again
    for (let p = 0, on = false; p < all.length; p++) {
      const c = all[p].filter((l) => !f.drop.has(l)); if (c.slice(0, 3).some((l) => /^(table of )?contents[.:]?$/i.test(l.t))) on = true;
      if (on && (c.length < 6 || c.filter((l) => l.x1 - l.x0 > (R(l) - L(l)) * 0.85 && !/(\. ?){4,}/.test(l.t)).length > c.length * 0.3)) on = false;
      if (on) for (const l of c) l.toc = !/^(table of )?contents[.:]?$/i.test(l.t);
    }
    // notes read off a photograph are mostly too garbled to help: listed as left out, to be put back if wanted
    if (uneven && lines.some((l) => l.note)) { f.out.push({ key: 'notes', why: 'Footnotes, hard to read in this scan', text: '', pages: new Set(lines.filter((l) => l.note).map((l) => l.page)).size }); if (!(opt.keep && opt.keep.has('notes'))) lines.forEach((l) => { if (l.note) l.gone = true; }); }
    numbered(lines, (l) => (L(l) + R(l)) / 2);

    const why = { captions: 'Captions', tables: 'Tables', labels: 'Words inside figures', front: 'Authors, dates and addresses', refs: 'References' };
    const paper = !uneven && pages.length < 90 && (lines.filter((l) => l.page < 2 && /^(\W?\s?(corresponding|correspondence)|received:?|accepted:?|doi:?|https?:\/\/doi|key ?words?)\b/i.test(l.t)).length > 1 || lines.some((l) => l.page < 3 && /^(abstract|a\s?b\s?s\s?t\s?r\s?a\s?c\s?t|summary)\b/i.test(l.t)) || lines.filter((l) => BACK.test(l.t)).length > 1);
    const { blocks, F } = uneven ? { blocks: [], F: '' } : kinds(lines, { H, LEAD, L, R, paper });
    // stretched-out headings come apart ("I NTRO D UCTI O N"): put together again from words the text itself uses
    if (blocks.length) {
      const vocab = new Set('introduction background methods method materials results result discussion conclusion conclusions references acknowledgments acknowledgements conflicts conflict interest interests funding information supporting supplementary author authors contributions contribution orcid abstract keywords data availability statement appendix summary of and the in a for to'.split(' ')), count = new Map();
      lines.forEach((l) => { if (l.font === F && isBody(l)) for (const w of l.t.toLowerCase().match(/\p{L}{2,}/gu) || []) tally(count, w, 1); }); count.forEach((n, w) => { if (n > 1 || w.length > 5) vocab.add(w); });
      lines.forEach((l) => {
        if (l.font === F && isBody(l) || l.t.length > 90) return;
        const ws = l.t.split(' '), low = ws.map((w) => w.toLowerCase().replace(/[^\p{L}]/gu, '')), odd = low.filter((w) => w && !vocab.has(w)); if (ws.length < 2 || !odd.length || !low.some((w) => w && w.length < 5 && !/^(a|i|of|to|in|and|the|for|on|by|with)$/.test(w) && !vocab.has(w))) return;
        const lead = l.t.match(/^[\d.\s|]*/)[0], s = l.t.slice(lead.length).replace(/\s/g, ''), z = s.toLowerCase(), N = z.length, best = Array(N + 1).fill(null); best[0] = [];
        for (let i = 0; i < N; i++) if (best[i]) for (let j = i + 1; j <= Math.min(N, i + 22); j++) if (vocab.has(z.slice(i, j).replace(/[^\p{L}]+$/u, '')) && (!best[j] || best[j].length > best[i].length + 1)) best[j] = best[i].concat([[i, j]]);
        if (best[N] && best[N].length < ws.length) l.t = lead + best[N].map(([a, b]) => s.slice(a, b)).join(' ');
      });
      blocks.forEach((k) => { k.t = k.lines.map((l) => l.t).join(' '); });
    }
    if (paper) opening(blocks, H, F);
    for (const k of Object.keys(why)) {
      const q = blocks.filter((x) => x.kind === k); if (!q.length) continue;
      f.out.push({ key: k, why: why[k], text: '', pages: new Set(q.map((x) => x.lines[0].page)).size });
      if (!(opt.keep && opt.keep.has(k))) q.forEach((x) => x.lines.forEach((l) => { l.gone = true; }));
    }

    // headings: bigger than the text; or bold, capitals or a bare "IV", standing alone and centred
    const lone = (l, i) => { const a = lines[i - 1], b = lines[i + 1]; return (!a || a.page !== l.page || a.col !== l.col || a.y - l.y > LEAD * 1.25 || a.head) && (!b || b.page !== l.page || b.col !== l.col || l.y - b.y > LEAD * 1.15 || b.h !== l.h || (b.bold && l.bold)); };
    lines.forEach((l, i) => {
      if (l.note || l.toc || l.gone || !/\p{L}|\d/u.test(l.t) || l.t.length > 160) return;
      if (uneven) { if (l.big) l.head = 1; else if (l.sub) l.head = 3; return; }
      const c = (l.x0 + l.x1) / 2, w = R(l) - L(l), centred = (Math.abs(c - (L(l) + R(l)) / 2) < 14 && l.x0 > L(l) + 12) || (!l.col && Math.abs(c - l.pw / 2) < 6 && l.x1 - l.x0 < l.pw * 0.5), caps = l.t === l.t.toUpperCase() && /\p{L}{3}/u.test(l.t), full = l.x1 - l.x0 > w * 0.94;
      if (/(\. ?){4,}/.test(l.t)) return;
      if (l.h > H * 1.12 && !(l.blk && l.blk.lines.length > 3 && (l.blk.t.length > 260 || talk(l.blk.t) > 0.3))) l.head = 1;
      else if (Math.abs(l.h - H) < 1.2 && l.t.length < 110 && lone(l, i) && (caps || l.bold || LABEL.test(l.t) || NAMED.test(l.t) && l.t.length < 30) && (centred || l.bold || caps) && !/[,;]$/.test(l.t)) l.head = 2;
      else if (caps && l.t.length > 12 && Math.abs(l.h - H) < 1.2 && full && lines[i + 1] && lines[i + 1].t === lines[i + 1].t.toUpperCase() && Math.abs(l.y - lines[i + 1].y) < LEAD * 1.4) l.head = 2;
      else if (caps && centred && lines[i - 1] && lines[i - 1].head) l.head = 2;
    });
    // and short blocks set apart from the text by their letter alone (bold, italics, another face), or numbered "2.1", if that is done more than once
    const styleOf = (k) => { const l = k.lines[0], t = k.t; return [Math.round(l.h - H), l.bold ? 'B' : '', l.slant ? 'I' : '', t === t.toUpperCase() ? 'C' : '', l.font].join(); }, NUM = /^\d{1,2}(\.\d{1,2}){0,3}\.?\s+["“‘]?\p{Lu}/u;
    const cand = blocks.filter((k, q) => {
      const l = k.lines[0], pv = blocks.slice(0, q).reverse().find((x) => !x.lines[0].gone), nx = blocks.slice(q + 1).find((x) => !x.lines[0].gone);
      if (k.kind || l.gone || l.note || l.toc || k.lines.length > 3 || k.t.length > 170 || k.h < H - 1.2 || l.parts || k.num > 0.3 || !/^["“‘(¿]?[\p{Lu}\d]/u.test(l.t) || !/\p{L}{3}/u.test(k.t) || /[,;]$/.test(k.t) || /\.$/.test(k.t) && k.t.split(' ').length > 9 || !nx) return false;
      const plain = !l.bold && !l.slant && l.font === F && l.h < H * 1.06, z = pv && pv.lines[pv.lines.length - 1];
      const ended = !z || z.head || END.test(z.t) || pv.lines[0].page !== l.page || z.y - l.y > LEAD * 1.45, short = k.lines[k.lines.length - 1].x1 < R(l) - (R(l) - L(l)) * 0.1;
      if (!ended || nx.lines[0].page - l.page > 1 || /^\p{Ll}/u.test(nx.t)) return false;
      if (plain) return NUM.test(l.t) && k.lines.length < 3 && short && !NUM.test(nx.t) && (nx.lines[0].page !== l.page || k.lines[k.lines.length - 1].y - nx.lines[0].y > LEAD * 1.1 || nx.body);
      return l.bold || l.h > H * 1.06 || (short && k.lines.every((x) => x.pure));
    });
    blocks.forEach((k) => { const l = k.lines[0]; if (!k.kind && !l.gone && !l.note && !l.toc && !l.head && (REFS.test(l.t) || paper && BACK.test(l.t)) && (k.lines.length === 1 || l.font !== k.lines[1].font || l.x1 - l.x0 < (R(l) - L(l)) * 0.5 && /^(\d|\[|\p{Lu})/u.test(k.lines[1].t))) l.head = 2; });
    const used = new Map(); cand.forEach((k) => tally(used, styleOf(k), 1));
    // in a book, lines in italics alone are as likely stage directions or signatures: they are headings only if passages of prose hang on them
    if (!paper) { const it = cand.filter((k) => k.lines[0].slant && !k.lines[0].bold && k.h < H * 1.06 && !NUM.test(k.t)), led = it.filter((k) => { const n = blocks[k.q + 1]; return n && n.lines.length > 3 && !/^["“‘(]?[\p{Ll}]/u.test(k.t) && !/[.!]$/.test(k.t); }); if (led.length < it.length * 0.7) it.forEach((k) => cand.splice(cand.indexOf(k), 1)); }
    cand.forEach((k) => { if (used.get(styleOf(k)) > 1 || k.lines[0].bold || REFS.test(k.t) || BACK.test(k.t)) k.lines.forEach((l) => { l.head = l.head || 2; l.inHead = k; }); });

    // one heading over several lines
    const heads = []; let cur = null;
    lines.forEach((l, i) => {
      const p = lines[i - 1];
      if (l.head && cur && p && p.page === l.page && (l.inHead && l.inHead === p.inHead || p.head === l.head && Math.abs(p.h - l.h) < 0.6 && p.y - l.y < l.h * 1.7 && (uneven || p.font === l.font || p.blk === l.blk || p.x1 - p.x0 > (R(p) - L(p)) * 0.8 || /(\b(with|of|and|the|in|for|to|a|an|on|by|from|or)|[,:–-])$/i.test(p.t))) && !LABEL.test(p.t) && !LABEL.test(l.t)) { cur.t += (/[\p{L}]-$/u.test(cur.t) ? '' : ' ') + l.t; l.head = 0; l.gone = true; return; }
      cur = null; if (l.head) { cur = { t: l.t, h: l.h, bold: l.bold, page: l.page, i, l }; l.H = cur; heads.push(cur); }
    });
    // which of them open a chapter: the PDF's own outline, "Chapter …" and named parts, or else the biggest size used more than once
    const flat = (o, d) => (o || []).flatMap((x) => [[shapeOf(x.title || ''), d]].concat(flat(x.items, d + 1))), outline = new Map(flat(opt.outline, 0).filter((x) => x[0]).reverse());
    const usable = heads.filter((h) => outline.has(shapeOf(h.t))).length >= 3, sizes = new Map(); heads.forEach((h) => tally(sizes, h.h, 1));
    const top = [...sizes].filter(([h, n]) => n >= 2 && h > H * 1.12).map((x) => x[0]).sort((a, b) => b - a), labelH = heads.filter((h) => /^(chapter|book|part|canto|letter|lecture|sermon)\b/i.test(h.t) && LABEL.test(h.t) || /^(chapter|part|book) \w+[.:—-]/i.test(h.t)).map((h) => h.h), chapH = labelH.length > 1 ? Math.min(...labelH) : 0;
    heads.forEach((h) => {
      h.level = usable ? (outline.has(shapeOf(h.t)) ? Math.min(3, outline.get(shapeOf(h.t)) + 1) : 3)
        : chapH ? (h.h >= chapH - 0.3 && (LABEL.test(h.t) || h.h > H * 1.12 || NAMED.test(h.t)) ? 1 : 2) : top.length ? (h.h >= top[0] - 0.3 ? 1 : h.h > H * 1.12 ? 2 : 3) : LABEL.test(h.t) || NAMED.test(h.t) ? 1 : 2;
    });
    lines.forEach((l) => { if (l.sub && l.H) l.H.level = 3; });
    if (blocks.length) {
      // below the chapters, each style of heading in use takes the next level down; numbers ("2.1") say it outright
      heads.forEach((h) => { h.key = [Math.round(h.h), h.l.bold ? 1 : 0, h.t === h.t.toUpperCase() ? 1 : 0, h.l.slant ? 0 : 1, h.l.font === F ? 0 : 1]; });
      const one = paper ? heads.filter((h) => h.l.title) : heads.filter((h) => h.level === 1), rest = heads.filter((h) => !one.includes(h)), ks = [...new Set(rest.filter((h) => rest.filter((g) => g.key + '' === h.key + '').length > 1).map((h) => h.key.join()))].map((k) => k.split(',').map(Number)).sort((x, y) => y[0] - x[0] || y[2] - x[2] || y[1] - x[1] || y[3] - x[3] || y[4] - x[4]).map(String);
      const numbered = rest.filter((h) => /^\d{1,2}\.\d/.test(h.t)).length > 1;
      if (paper || !usable) rest.forEach((h) => { const m = h.t.match(/^(\d{1,2}(?:\.\d{1,2})*)\.?\s/), r = ks.indexOf(h.key.join()); h.level = numbered && m ? Math.min(3, 1 + m[1].split('.').length) : r < 0 ? 3 : Math.min(3, 2 + r); if (REFS.test(h.t) || paper && BACK.test(h.t)) h.level = 2; });
      if (paper) one.forEach((h) => { h.level = 1; });
    }
    // "CHAPTER I" with its title under it, and a line announcing it above, are one opening
    heads.forEach((h, q) => {
      const n = heads[q + 1], between = n && lines.slice(h.i + 1, n.i).some((l) => !l.gone && !l.head);
      if (!n || between || n.page !== h.page) return;
      if (h.level === 1 && LABEL.test(h.t) && !LABEL.test(n.t)) n.level = 1;
      else if (n.level === 1 && (LABEL.test(n.t) || LABEL.test(h.t)) && h.level > 1) h.level = 1;
    });

    // "SECTION II" over its title is one heading as well
    heads.forEach((h, q) => {
      const n = heads[q + 1]; if (!n || h.level < 2 || n.level !== h.level || n.page !== h.page || !LABEL.test(h.t) || LABEL.test(n.t) || lines.slice(h.i + 1, n.i).some((l) => !l.gone)) return;
      h.t = h.t.replace(/\.$/, '') + (/^\d+\.?$/.test(h.t) ? '. ' : ': ') + n.t; n.l.gone = true;
    });
    if (!heads.some((h) => h.level === 2)) heads.forEach((h) => { if (h.level === 3) h.level = 2; });

    // "Methods. We asked…": a paragraph that opens with its own heading in another letter. Not a speaker's name, which comes back.
    if (blocks.length) {
      const c = lines.filter((l, i) => !l.gone && !l.head && !l.note && !l.toc && l.run && l.run.length < l.t.length && l.runFont !== F && l.runFont && l.run.length > 2 && l.run.length < 90 && /^["“(]?(\d+(\.\d+)*\.?\s+)?\p{Lu}/u.test(l.run) && /\p{L}{3}/u.test(l.run)
        && (/[.:—–]\s*$/.test(l.run) || /^\s*[.:—–]?\s*["“(]?[\p{Lu}\d]/u.test(l.t.slice(l.run.length))) && (!i || lines[i - 1].blk !== l.blk || END.test(lines[i - 1].t) || lines[i - 1].head));
      const say = new Map(), by = new Map(); c.forEach((l) => { const k = shapeOf(l.run); tally(say, k, 1); });
      const ok = c.filter((l) => say.get(shapeOf(l.run)) < 4 && (l.run.match(/\p{Lu}/gu) || []).length < 14 || BACK.test(l.run.trim())); ok.forEach((l) => tally(by, l.runFont, 1));
      const speakers = c.length > 8 && ok.length < c.length * 0.6;
      if (!speakers) ok.forEach((l) => { if (by.get(l.runFont) > 2) l.runin = l.run.length; });
    }
    if (opt.look) opt.look({ lines, blocks, heads, H, LEAD, F, paper, usable });

    /* ---- lines -> paragraphs, in sections ---- */
    // Italics: the line's text, as cleaned by now, walked beside its letters as they stood on the page. Whole words only.
    const EM = '\uE010', ME = '\uE011', plainF = !SLANT.test(F);
    const styled = (l) => {
      const t = l.t.replace(/([*_])/g, '\\$1'); if (!l.em || !plainF || uneven || l.note) return t;
      let at = 0; const on = [...l.t].map((c) => { if (/\s/.test(c)) return null; for (let k = at; k < Math.min(l.em.length, at + 14); k++) if (l.em[k][0] === c) { at = k + 1; return l.em[k][1]; } return null; });
      let pos = 0; const w = l.t.split(' ').map((x) => { const f = on.slice(pos, pos + [...x].length).filter((v, k) => v != null && /[\p{L}\d]/u.test([...x][k])); pos += [...x].length + 1; return f.length ? f.filter(Boolean).length > f.length * 0.6 : null; });
      const ws = t.split(' '), out = []; let open = false;
      ws.forEach((x, i) => {
        let y = x; const nx = w.slice(i + 1).find((v) => v != null);
        if (w[i] && !open) { y = y.replace(/^([“"‘'(\[]*)/, '$1' + EM); open = true; }
        if (open && (!nx || i === ws.length - 1)) { y = i === ws.length - 1 && nx === undefined ? y.replace(/([.,;:!?”"’')\]]*)$/, ME + '$1') : w[i] ? y.replace(/([.,;:!?”"’')\]]*)$/, ME + '$1') : y + ME; open = false; }
        out.push(y);
      });
      return out.join(' ');
    };
    const finish = (t) => { const bare = t.replace(/[\uE010\uE011]/g, ''), m = t.match(/\uE010([^\uE011]*)\uE011/); if (m && m[1].length > bare.length * 0.9) return bare; return t.replace(/\uE010([“"‘'(\s]*)\uE011/g, '$1').replace(/[\uE010\uE011]/g, '*'); };
    // Verse: lines that stop where the poet stopped them, not at the margin
    const isVerse = (k) => k && (k.verse == null ? (k.verse = k.lines.length > 2 && !k.lines.some((l) => l.num || l.runin) && k.lines.filter((l) => l.x1 < R(l) - (R(l) - L(l)) * 0.1).length > k.lines.length * 0.85 && k.lines.filter((l) => /^["“‘'(—–]*\p{Lu}/u.test(l.t)).length > k.lines.length * 0.7 && k.long > 12 && Math.max(...k.lines.map((l) => l.x1)) - Math.min(...k.lines.map((l) => l.x1)) > H * 1.5 && !/^\s*(\d+[.)]|[•▪])/.test(k.t)) : k.verse);

    const sections = []; let sec = null, para = null, last = null;
    const open = (title, page) => { sec = { title, parts: [], notes: [], page, blocks: 0 }; sections.push(sec); para = null; };
    const join = (a, b) => { if (/\uE011$/.test(a) && /^\uE010/.test(b)) { a = a.slice(0, -1); b = b.slice(1); } const h = a.match(/(\p{L}+)[-\u00AD]$/u), n = b.match(h && /\p{Lu}{2,}[-\u00AD]$/u.test(a) ? /^\p{Lu}{2,}/u : /^\p{Ll}\p{L}*/u); if (h && n) { const hy = (h[1] + '-' + n[0]).toLowerCase(), one = (h[1] + n[0]).toLowerCase(); return known.has(hy) && !known.has(one) ? a + b : a.slice(0, -1) + b; } return a + (/[—–]$/.test(a) ? '' : ' ') + b; };
    // a heading all in capitals reads better in ordinary title case
    const SMALL = /^(a|an|and|as|at|but|by|for|from|in|into|is|nor|of|on|or|the|to|with|which)$/;
    const calm = (t) => ((t.match(/\p{Ll}/gu) || []).length > (uneven ? t.length * 0.08 : 0) || !/\p{L}{4}/u.test(t) ? t : t.toLowerCase().replace(/[\p{L}\d’']+/gu, (w, i, all) => (w.length > 0 && ROMAN.test(w) && w !== 'mix' && w !== 'did' ? w.toUpperCase() : i && SMALL.test(w) && !/[:.?!]\s*$/.test(all.slice(0, i)) ? w : w[0].toUpperCase() + w.slice(1))));
    const say = (h) => '#'.repeat(h.level) + ' ' + h.t.replace(/\s+/g, ' ').replace(/^(\d{1,2}(?:\.\d{1,2})*)\s*\|\s*(?=\p{Lu})/u, '$1. ');
    lines.forEach((l) => {
      if (l.gone || !l.t) return;
      if (l.head) {
        const h = l.H; para = null; last = null;
        h.t = calm(h.t).replace(/(?<=\p{L}{4})\.$/u, '');
        if (h.level === 1 && !(sec && sec.opening && sec.page === h.page)) {
          const m = h.t.match(/^((?:chapter|part|book)\s+[ivxlcdm\d]+)\s?[.:—–-]+\s+(\S.{2,})$/i); open(m ? m[1] + ': ' + m[2] : h.t, h.page); sec.opening = true;
          if (m) { sec.label = m[1]; sec.name = m[2]; } sec.parts.push(m ? `# ${m[1]}\n\n# ${m[2]}` : '# ' + h.t); return;
        }
        // the list of references, and a paper's closing statements, stand by themselves so that they can be left out
        const aside = h.level > 1 && blocks.length ? (REFS.test(h.t) ? 'References' : paper && BACK.test(h.t) && h.i > lines.length * 0.4 ? 'Closing notes' : '') : '';
        if (aside || (sec && sec.aside && (sec.aside !== 'References' || h.level <= sec.level))) { const s0 = sec; open(h.t, h.page); sec.level = h.level; sec.aside = aside; sec.on = aside ? '' : s0 && s0.name; sec.parts.push(say(h)); return; }
        if (!sec) open('', l.page);
        if (sec.opening && h.level === 1) {
          // one opening for the lot; a line announcing the chapter goes just under it
          if (!LABEL.test(h.t) && LABEL.test(sec.title)) { sec.label = sec.title.replace(/\.$/, '').replace(/^(?=\w+$)/, 'Chapter '); sec.name = h.t; sec.title = sec.title.replace(/\.$/, '') + (/^\d+\.?$/.test(sec.title) ? '. ' : ': ') + h.t; }
          else if (LABEL.test(h.t) && !LABEL.test(sec.title)) { sec.parts.push('### ' + sec.title); sec.title = h.t; }
          else { sec.parts.push('## ' + h.t); return; }
          // two stacked headings: the reader shows the first as a small label over the second
          sec.parts[0] = sec.label ? `# ${sec.label}\n\n# ${sec.name}` : '# ' + sec.title; return;
        }
        sec.parts.push(say(h)); return;
      }
      if (!sec) open('', l.page);
      if (l.note) { const N = sec.notes, m = l.t.match(/^(\d{1,3}|[*†‡§])/) || l.marks.length; if (m || !N.length) N.push((l.marks.length && !/^\d/.test(l.t) ? l.marks[0] + ' ' : '') + l.t); else N[N.length - 1] = join(N[N.length - 1], l.t); return; }
      sec.opening = false;
      if (l.num) { para = null; l.t = `${l.num}. ${l.t}`; }
      const left = L(l); let fresh = para == null || !last;
      if (!fresh) {
        const moved = last.page !== l.page || last.col !== l.col, indent = l.x0 - left > H * 0.7 && l.x0 - left < H * 5, wasIn = last.x0 - L(last) > H * 0.7, short = last.x1 < R(last) - (R(last) - L(last)) * 0.08;
        if (Math.abs(last.h - l.h) > 1.2) fresh = true;
        else if (!moved && last.y - l.y > LEAD * 1.45) fresh = true;
        else if (indent && !wasIn && (END.test(last.t) || short)) fresh = true;
        else if (indent && wasIn && (short && END.test(last.t) || Math.abs(l.x0 - last.x0) < 2 && /^\d+[.)]\s/.test(l.t))) fresh = true;
        else if (short && END.test(last.t) && !/^\p{Ll}/u.test(l.t)) fresh = true;
        else if (/^[•▪◦‣]\s/.test(l.t)) fresh = true;
        if (moved && /^\p{Ll}/u.test(l.t) && !END.test(last.t)) fresh = false;
      }
      if (fresh && l.runin && sec.aside !== 'References' && !(sec.aside && !BACK.test(l.run.trim()))) {
        const t = l.t.slice(0, l.runin).replace(/[\s.:—–]+$/, ''), rest = l.t.slice(l.runin).replace(/^[\s.:—–]+/, ''), back = paper && BACK.test(t) && lines.indexOf(l) > lines.length * 0.4;
        if (back || sec.aside === 'Closing notes') { const s0 = sec; open(t, l.page); sec.level = 3; sec.aside = back ? 'Closing notes' : ''; sec.name = s0.name; }
        sec.parts.push('### ' + calm(t)); l.t = rest;
      }
      const vs = isVerse(l.blk); if (vs && last && !l.runin) fresh = last.blk !== l.blk;
      if (fresh) { para = sec.parts.length; sec.parts.push(styled(l)); } else if (vs) sec.parts[para] += '\\\n' + styled(l); else sec.parts[para] = join(sec.parts[para], styled(l));
      sec.lines = (sec.lines || 0) + 1; if (/(\. ?){4,}|\.{4,}/.test(l.t) || /\s\d{1,4}$/.test(l.t) && l.t.length < 80) sec.dots = (sec.dots || 0) + 1;
      last = l;
    });

    const words = (t) => (t.match(/\S+/g) || []).length;
    // "Part I" on a page of its own opens the chapter after it
    for (let i = sections.length - 2; i >= 0; i--) { const s = sections[i], n = sections[i + 1]; if (s.label && !s.notes.length && s.parts.length === 1 && /^# /.test(n.parts[0] || '')) { n.parts.unshift(s.parts[0]); sections.splice(i, 1); } }
    let begun = false;
    const res = sections.map((s) => {
      s.parts = s.parts.map(finish); const body = s.parts.filter((x) => !/^#{1,3} /.test(x)), text = s.parts.concat(s.notes.length ? ['### Notes'].concat(s.notes) : []).join('\n\n'), n = words(body.join(' ')), all = s.parts.join(' ');
      const long = body.filter((x) => words(x) > 25).length; let why = s.aside || '';
      if (why) ; else if (/^(general )?index\b/i.test(s.title) && long < 3) why = 'Index';
      else if ((s.dots || 0) > 3 && s.dots > s.lines * 0.4 || /^(table of )?contents[.:]?$/i.test(s.title)) why = 'Printed contents';
      else if (/\bISBN\b|all rights reserved|library of congress|\bcopyright ©|public domain|https?:\/\/\S+/i.test(all) && n < 600 && !begun) why = 'About this edition';
      else if (!begun && !long && n < 150) why = n > 0 || s.parts.length ? 'Title page' : '';
      else if (!n && !s.level) why = begun ? 'Heading with no text' : 'Title page';
      if (!s.aside && REFS.test(s.title)) why = 'References';
      if (/^transcriber/i.test(s.title)) why = 'About this edition';
      if (/^about the (author|translator|editor|publisher)/i.test(s.title)) why = 'About the author';
      if (!why) begun = true;
      return { title: s.title.replace(/\s+/g, ' ') || (body[0] || '').split(' ').slice(0, 6).join(' '), text, words: n, on: !why, why, page: s.page + 1 };
    }).filter((s) => s.text.trim());
    const front = heads.filter((h) => h.page < 3 && !LABEL.test(h.t) && !NAMED.test(h.t)).sort((a, b) => b.h - a.h)[0], tidy = (t) => (/\p{L}/u.test(t || '') && !/\.(docx?|pdf|indd|tex|qxd)$|^(untitled|microsoft word)/i.test(t.trim()) ? t.trim() : '');
    // headers that only repeat the title, the author or a chapter's name are one entry
    const same = (t) => t.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim(), names = heads.map((h) => same(h.t)).concat(same(info.Title || ''), same(info.Author || ''), same(front ? front.t : ''), same((info.Title || '') + ' ' + (info.Author || ''))).concat(res.map((s) => same(s.title)));
    const known2 = (o) => o.key.startsWith('top:') && names.includes(o.key.slice(4)), run = f.out.filter(known2);
    if (run.length > 1) f.out.splice(0, f.out.length, { key: 'running', keys: run.map((o) => o.key), why: 'Page headers', text: '', pages: run.reduce((a, o) => a + o.pages, 0) }, ...f.out.filter((o) => !known2(o)));
    return { title: tidy(info.Title) || (front && front.t) || '', author: tidy(info.Author), sections: res, out: f.out, words: res.reduce((a, s) => a + s.words, 0) };
  }
  // The ticked sections as one text, ready to shape.
  const text = (book) => {
    const line = (k, v) => (v ? `${k}: ${v.replace(/\s+/g, ' ')}\n` : ''), meta = line('title', book.title) + line('author', book.author);
    return (meta ? `---\n${meta}---\n\n` : '') + book.sections.filter((s) => s.on).map((s) => s.text).join('\n\n') + '\n';
  };
  const api = { build, text, linesOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else (root.CS = root.CS || {}).pdfbook = api;
})(typeof self !== 'undefined' ? self : this);
