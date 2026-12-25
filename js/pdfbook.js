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

  /* ---- pieces -> lines ---- */
  // hint: where the second column starts on this book's other pages
  function linesOf(page, n, hint) {
    const it = page.items.filter((i) => i.s.trim() && i.h > 0 && i.x > -20 && i.x < page.w + 20 && i.y > -5 && i.y < page.h + 5).map((i) => Object.assign({}, i, { s: i.s.replace(/[\u00A0\u2000-\u200A\u202F]/g, ' ') }));
    const usual = mode(it.reduce((m, i) => { tally(m, Math.round(i.h * 2) / 2, i.s.length); return m; }, new Map())), tiny = (i) => (i.h < usual * 0.82 ? 1 : 0);
    it.sort((a, b) => tiny(a) - tiny(b) || b.y - a.y || a.x - b.x);
    // pieces on (nearly) the same baseline; small raised ones belong to the bigger line beside them
    const rows = [];
    for (const i of it) {
      const fits = rows.filter((q) => Math.abs(q.y - i.y) < 0.55 * Math.max(q.h, i.h) && (Math.abs(q.y - i.y) < 0.2 * Math.max(q.h, i.h) || i.h < q.h * 0.85 || q.h < i.h * 0.85)), gap = (q) => Math.min(...q.p.map((k) => Math.abs(i.x - k.x - k.w)));
      const r = fits.length > 1 ? fits.reduce((a, b) => (gap(b) < gap(a) ? b : a)) : fits[0];
      if (r) { r.p.push(i); if (i.h > r.h) { r.h = i.h; r.y = i.y; } } else rows.push({ y: i.y, h: i.h, p: [i] });
    }
    rows.sort((a, b) => b.y - a.y);
    // a wide gap splits a row: two columns, or a header's two ends
    const segs = [];
    for (const r of rows) {
      r.p.sort((a, b) => a.x - b.x); let cur = null;
      for (const i of r.p) {
        if (cur && i.x - cur.x1 > Math.max(1.1 * r.h, 9) && !(i.h < r.h * 0.82 && i.s.trim().length < 4)) cur = null;
        if (!cur) { cur = { y: r.y, h: r.h, x0: i.x, x1: i.x, p: [], row: r }; segs.push(cur); }
        cur.p.push(i); cur.x1 = Math.max(cur.x1, i.x + i.w);
      }
    }
    // two columns: most pieces keep to one side of a gutter
    const mid = page.w / 2, body = segs.filter((s) => s.x1 - s.x0 > page.w * 0.2), L = body.filter((s) => s.x1 < mid + 8), R = body.filter((s) => s.x0 > mid - 8);
    const edge = (a) => mode(a.reduce((m, s) => { tally(m, Math.round(s.x0), 1); return m; }, new Map())), near = (a, b) => Math.abs(a - b) < 3;
    const two = (L.length > 7 && R.length > 7 && (L.length + R.length) / body.length > 0.75) || (hint > 0 && segs.some((s) => near(s.x0, hint)) && !body.some((s) => s.x0 < mid - 20 && s.x1 > mid + 20 && s.p.length > 0 && s.h <= usual + 0.6 && s.y < page.h * 0.8));
    const e1 = two && L.length ? edge(L) : 0, e2 = two ? (R.length > 2 ? edge(R) : hint || 0) : 0;
    let list;
    if (two) {
      // justified lines in a narrow column have wide gaps of their own: put those back together
      const side = (s) => (s.x1 < mid + 8 ? 1 : s.x0 > mid - 8 ? 2 : 0);
      for (let k = segs.length - 1; k > 0; k--) { const a = segs[k - 1], b = segs[k]; if (a.row === b.row && side(a) && side(a) === side(b)) { a.p.push(...b.p); a.x1 = Math.max(a.x1, b.x1); segs.splice(k, 1); } }
      // the page's own first and last rows, standing apart, run across both columns
      const lone = new Set([[rows[0], rows[1]], [rows[rows.length - 1], rows[rows.length - 2]]].filter(([r, q]) => q && Math.abs(r.y - q.y) > Math.max(r.h, q.h) * 1.7).map((x) => x[0]));
      for (const r of lone) { const q = segs.filter((s) => s.row === r); if (q.length > 1 && !(q.length === 2 && near(q[1].x0, e2))) { const a = q[0]; for (const b of q.slice(1)) { a.p.push(...b.p); a.x1 = b.x1; segs.splice(segs.indexOf(b), 1); } } }
      const inner = segs.filter((s) => (near(s.x0, e1) && s.x1 < mid + 8 || near(s.x0, e2)) && !lone.has(s.row)).map((s) => s.y), top = Math.max(...inner), low = Math.min(...inner), wide = (s) => lone.has(s.row) || (s.x0 < mid - 20 && s.x1 > mid + 20);
      const bands = [[]]; for (const s of segs.sort((a, b) => b.y - a.y || a.x0 - b.x0)) { if (wide(s) || s.y > top || s.y < low) bands.push([s], []); else bands[bands.length - 1].push(s); }
      list = bands.flatMap((b) => b.filter((s) => (s.x0 + s.x1) / 2 < mid).concat(b.filter((s) => (s.x0 + s.x1) / 2 >= mid)));
      for (const s of list) if (!wide(s) && s.y <= top && s.y >= low) s.col = (s.x0 + s.x1) / 2 < mid ? 1 : 2;
    } else {
      list = []; for (const r of rows) { const q = segs.filter((s) => s.row === r); if (!q.length) continue; list.push(q.length === 1 ? q[0] : { y: r.y, h: r.h, x0: q[0].x0, x1: q[q.length - 1].x1, p: q.flatMap((s) => s.p), parts: q }); }
    }
    return Object.assign(list.map((s) => {
      let t = '', x = null; const marks = [];
      s.p.forEach((i, q) => {
        const small = i.h < s.h * 0.82 && i.y > s.y + s.h * 0.12 && /^\s*(\d{1,3}|[*†‡§])\s*$/.test(i.s) && t;
        if (small) { marks.push(i.s.trim()); t = t.trimEnd() + '\uE000' + i.s.trim() + '\uE001'; x = i.x + i.w; return; } // a raised note number
        if (x != null && i.x - x > 0.13 * s.h && !/\s$/.test(t) && !/^\s/.test(i.s)) t += ' ';
        t += i.s; x = i.x + i.w;
      });
      const big = s.p.reduce((a, b) => (b.s.length > a.s.length ? b : a)), len = s.p.reduce((a, i) => a + i.s.length, 0);
      const h = mode(s.p.reduce((m, i) => { tally(m, Math.round(i.h * 2) / 2, i.s.trim().length); return m; }, new Map()));
      return { page: n, pw: page.w, y: s.y, h, x0: s.x0, x1: s.x1, col: s.col || 0, parts: s.parts && s.parts.map((q) => q.p.map((i) => i.s).join(' ').trim()), marks,
        t: t.replace(/\s+/g, ' ').trim(), bold: s.p.reduce((a, i) => a + (/bold|black|heavy|semibold|demi/i.test(i.f) ? i.s.length : 0), 0) > len * 0.6, font: big.f };
    }).filter((l) => l.t || l.marks.length), { e2 });
  }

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
      if (key && !/^\d*$/.test(key)) { l.key = edge + ':' + key; l.bare = words.replace(/\s+/g, ' ').trim(); if (!seen.has(l.key)) seen.set(l.key, []); seen.get(l.key).push(l); }
    }));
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
      if (drop.has(l) || !l.edge || !l.outer || !l.key || !slots.some((q) => q.e === l.edge && Math.abs(q.y - l.y) < 1.5 && Math.abs(q.h - l.h) < 0.6)) return;
      const next = l.edge === 'top' ? l.down : l.up; if (next && Math.abs(next.y - l.y) > l.h * 1.7) put(l, l.edge === 'top' ? 'Repeated at the top' : 'Repeated at the foot', 'slot:' + l.edge);
    }));
    // numbers that go up with the pages
    const nums = near.flat().filter((l) => l.num != null && !drop.has(l)), step = new Map();
    nums.forEach((l) => tally(step, l.num - l.page, 1));
    nums.forEach((l) => { const o = l.num - l.page; if (nums.length > 4 && !nums.some((q) => q !== l && q.num - q.page === o && Math.abs(q.y - l.y) < 3)) return; if (step.get(l.num - l.page) >= 3 || (step.get(l.num - l.page) >= 2 && l.edge === 'foot') || (nums.length > 3 && l.edge === 'foot')) put(l, 'Page numbers', 'num'); });
    return { drop, out: [...out.values()] };
  }

  /* ---- the book ---- */
  const LABEL = /^(?:(?:chapter|book|part|section|canto|letter|lecture|sermon|homily|volume)\s+(?:[ivxlcdm]+|\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|the \w+)|[ivxlcdm]+|\d{1,3})\.?$/i;
  const NAMED = /^(prologue|epilogue|preface|foreword|introduction|conclusion|afterword|appendix|notes|bibliography|index|acknowledg\w+|contents|table of contents|dedication)\b/i;
  /* A photographed book with computer-read text behind it: letter sizes wobble from line to line and say nothing about bold.
   * So sizes are evened out first: a line is a heading only if it is clearly larger and stands apart (or opens with "§ 2."). */
  function steady(lines) {
    const all = lines.flatMap((l) => Array(Math.ceil(l.t.length / 10)).fill(l.h)).sort((a, b) => a - b), H = all[all.length >> 1] || 10;
    if (all.filter((h) => Math.abs(h - H) < 0.3).length > all.length * 0.6) return false;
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
    opt = opt || {}; const info = opt.info || {}, all = pages.map((p, n) => linesOf(p, n)), split = all.filter((l) => l.e2);
    if (split.length > 1 && split.length > all.length * 0.35) { const hint = split.map((l) => l.e2).sort((a, b) => a - b)[split.length >> 1]; all.forEach((l, n) => { if (!l.e2) all[n] = linesOf(pages[n], n, hint); }); }
    const f = furniture(all, pages, opt.keep);
    const lines = all.flatMap((ls) => ls.filter((l) => !f.drop.has(l)));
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
    const uneven = steady(lines);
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
    lines.forEach((l) => tally(hs, l.h, l.t.length)); const H = mode(hs);
    const isBody = (l) => Math.abs(l.h - H) <= 0.6;
    lines.forEach((l) => { if (isBody(l) && l.t.length > 25) { const k = l.col + (l.col ? '' : l.page % 2 ? 'o' : 'e'); if (!lefts.has(k)) { lefts.set(k, new Map()); rights.set(k, new Map()); } tally(lefts.get(k), Math.round(l.x0), 1); tally(rights.get(k), Math.round(l.x1 / 3) * 3, 1); } });
    const L = (l) => { const m = lefts.get(l.col + (l.col ? '' : l.page % 2 ? 'o' : 'e')); return m ? mode(m) : l.x0; }, R = (l) => { const m = rights.get(l.col + (l.col ? '' : l.page % 2 ? 'o' : 'e')); return m ? mode(m) : l.x1; };
    for (let i = 1; i < lines.length; i++) { const a = lines[i - 1], b = lines[i]; if (a.page === b.page && a.col === b.col && isBody(a) && isBody(b) && a.y > b.y) tally(leads, Math.round((a.y - b.y) * 2) / 2, 1); }
    const LEAD = mode(leads) || H * 1.2;

    // footnotes: smaller print running to the foot of a page (or column), opening with a number or mark
    const known = new Set(lines.map((l) => l.t).join(' ').toLowerCase().match(/\p{L}+(?:-\p{L}+)*/gu) || []);
    let before = false; // did the column before this one end in notes? then small print can open this one
    for (const ls of all) for (const col of [0, 1, 2]) {
      const c = ls.filter((l) => !f.drop.has(l) && l.col === col); let i = c.length; while (i > 0 && c[i - 1].h < H * 0.93) i--;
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

    // headings: bigger than the text; or bold, capitals or a bare "IV", standing alone and centred
    const lone = (l, i) => { const a = lines[i - 1], b = lines[i + 1]; return (!a || a.page !== l.page || a.col !== l.col || a.y - l.y > LEAD * 1.25 || a.head) && (!b || b.page !== l.page || b.col !== l.col || l.y - b.y > LEAD * 1.15 || b.h !== l.h || (b.bold && l.bold)); };
    lines.forEach((l, i) => {
      if (l.note || l.toc || l.gone || !/\p{L}|\d/u.test(l.t) || l.t.length > 160) return;
      if (uneven) { if (l.big) l.head = 1; else if (l.sub) l.head = 3; return; }
      const c = (l.x0 + l.x1) / 2, w = R(l) - L(l), centred = (Math.abs(c - (L(l) + R(l)) / 2) < 14 && l.x0 > L(l) + 12) || (!l.col && Math.abs(c - l.pw / 2) < 6 && l.x1 - l.x0 < l.pw * 0.5), caps = l.t === l.t.toUpperCase() && /\p{L}{3}/u.test(l.t), full = l.x1 - l.x0 > w * 0.94;
      if (/(\. ?){4,}/.test(l.t)) return;
      if (l.h > H * 1.12) l.head = 1;
      else if (Math.abs(l.h - H) < 1.2 && l.t.length < 110 && lone(l, i) && (caps || l.bold || LABEL.test(l.t) || NAMED.test(l.t) && l.t.length < 30) && (centred || l.bold || caps) && !/[,;]$/.test(l.t)) l.head = 2;
      else if (caps && l.t.length > 12 && Math.abs(l.h - H) < 1.2 && full && lines[i + 1] && lines[i + 1].t === lines[i + 1].t.toUpperCase() && Math.abs(l.y - lines[i + 1].y) < LEAD * 1.4) l.head = 2;
      else if (caps && centred && lines[i - 1] && lines[i - 1].head) l.head = 2;
    });
    // one heading over several lines
    const heads = []; let cur = null;
    lines.forEach((l, i) => {
      const p = lines[i - 1];
      if (l.head && cur && p && p.head === l.head && p.page === l.page && Math.abs(p.h - l.h) < 0.6 && p.y - l.y < l.h * 1.7 && !LABEL.test(p.t) && !LABEL.test(l.t)) { cur.t += (/[\p{L}]-$/u.test(cur.t) ? '' : ' ') + l.t; l.head = 0; l.gone = true; return; }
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

    /* ---- lines -> paragraphs, in sections ---- */
    const sections = []; let sec = null, para = null, last = null;
    const open = (title, page) => { sec = { title, parts: [], notes: [], page, blocks: 0 }; sections.push(sec); para = null; };
    const join = (a, b) => { const h = a.match(/(\p{L}+)[-\u00AD]$/u), n = b.match(h && /\p{Lu}{2,}[-\u00AD]$/u.test(a) ? /^\p{Lu}{2,}/u : /^\p{Ll}\p{L}*/u); if (h && n) { const hy = (h[1] + '-' + n[0]).toLowerCase(), one = (h[1] + n[0]).toLowerCase(); return known.has(hy) && !known.has(one) ? a + b : a.slice(0, -1) + b; } return a + (/[—–]$/.test(a) ? '' : ' ') + b; };
    // a heading all in capitals reads better in ordinary title case
    const SMALL = /^(a|an|and|as|at|but|by|for|from|in|into|is|nor|of|on|or|the|to|with|which)$/;
    const calm = (t) => ((t.match(/\p{Ll}/gu) || []).length > (uneven ? t.length * 0.08 : 0) || !/\p{L}{4}/u.test(t) ? t : t.toLowerCase().replace(/[\p{L}\d’']+/gu, (w, i, all) => (w.length > 0 && ROMAN.test(w) && w !== 'mix' && w !== 'did' ? w.toUpperCase() : i && SMALL.test(w) && !/[:.?!]\s*$/.test(all.slice(0, i)) ? w : w[0].toUpperCase() + w.slice(1))));
    const say = (h) => '#'.repeat(h.level) + ' ' + h.t.replace(/\s+/g, ' ');
    lines.forEach((l) => {
      if (l.gone || !l.t) return;
      if (l.head) {
        const h = l.H; para = null; last = null;
        h.t = calm(h.t).replace(/(?<=\p{L}{4})\.$/u, '');
        if (h.level === 1 && !(sec && sec.opening && sec.page === h.page)) {
          const m = h.t.match(/^((?:chapter|part|book)\s+[ivxlcdm\d]+)\s?[.:—–-]+\s+(\S.{2,})$/i); open(m ? m[1] + ': ' + m[2] : h.t, h.page); sec.opening = true;
          if (m) { sec.label = m[1]; sec.name = m[2]; } sec.parts.push(m ? `# ${m[1]}\n\n# ${m[2]}` : '# ' + h.t); return;
        }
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
      if (fresh) { para = sec.parts.length; sec.parts.push(l.t); } else sec.parts[para] = join(sec.parts[para], l.t);
      sec.lines = (sec.lines || 0) + 1; if (/(\. ?){4,}|\.{4,}/.test(l.t) || /\s\d{1,4}$/.test(l.t) && l.t.length < 80) sec.dots = (sec.dots || 0) + 1;
      last = l;
    });

    const words = (t) => (t.match(/\S+/g) || []).length;
    // "Part I" on a page of its own opens the chapter after it
    for (let i = sections.length - 2; i >= 0; i--) { const s = sections[i], n = sections[i + 1]; if (s.label && !s.notes.length && s.parts.length === 1 && /^# /.test(n.parts[0] || '')) { n.parts.unshift(s.parts[0]); sections.splice(i, 1); } }
    let begun = false;
    const res = sections.map((s) => {
      const body = s.parts.filter((x) => !/^#{1,3} /.test(x)), text = s.parts.concat(s.notes.length ? ['### Notes'].concat(s.notes) : []).join('\n\n'), n = words(body.join(' ')), all = s.parts.join(' ');
      const long = body.filter((x) => words(x) > 25).length; let why = '';
      if (/^(general )?index\b/i.test(s.title) && long < 3) why = 'Index';
      else if ((s.dots || 0) > 3 && s.dots > s.lines * 0.4 || /^(table of )?contents[.:]?$/i.test(s.title)) why = 'Printed contents';
      else if (/\bISBN\b|all rights reserved|library of congress|\bcopyright ©|public domain|https?:\/\/\S+/i.test(all) && n < 600 && !begun) why = 'About this edition';
      else if (!begun && !long && n < 150) why = n > 0 || s.parts.length ? 'Title page' : '';
      else if (!n) why = begun ? 'Heading with no text' : 'Title page';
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
