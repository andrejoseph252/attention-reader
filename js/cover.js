/* Covers for books without a picture of their own, in the format of the drawn cover series: a bold title at the top,
 * a framed picture, the book's opening line, and a footer with the author and the number of chapters.
 *
 * The words on it are only ever the book's own. The picture is one of thirteen scenes, picked by the words of the title
 * and the text (a book about the sea gets the sea); the colours come from a hash of the title, so a cover never changes
 * by itself. The picture is drawn once per visit on a canvas (stitches, frayed edges and cloth grain are worked out
 * pixel by pixel, because SVG filters are slow on iPhones) and kept as an image; the words are live text over it.
 *
 * CS.cover.html({ title, author, part, chapters, words, md, about }, class) -> the markup. `about`: text to choose the
 * picture by when it isn't `md` (a collection's articles). <cover-art> fills itself in when it reaches the page. */
(function (root) {
  'use strict';
  const CS = (root.CS = root.CS || {});
  const plain = (s) => (CS.plain || require('./parser.js').plain)(s); // (require: only in the tests)
  const CREAM = '#fff3d8';

  /* ================= Colours ================= */
  // ground: the cloth. ink: title and footer. acc: subtitle and opening line. sky: from the far edge in to the light.
  // land: from far to near. dark: figures. glow: the two colours behind a large cover in the app.
  const PALETTES = [
    { id: 'lavender', ground: '#b9a2f7', ink: '#1f0a3d', acc: '#4b1d8f', sky: ['#4b1f9e', '#6b35bd', '#a04cc4', '#e76ba6', '#ffb05e'], sun: '#ffd447', land: ['#46a96f', '#1f7a55', '#135943', '#0b3a35'], dark: '#1d0b33', glow: ['150,115,250', '225,105,165'] },
    { id: 'cobalt', ground: '#1f2fae', ink: '#fbeed2', acc: '#ffc84a', sky: ['#121c80', '#1f43c4', '#3472e4', '#69b6f0', '#ffe39a'], sun: '#ffc23d', land: ['#f2714a', '#d9413f', '#a32450', '#561650'], dark: '#0e0f3d', glow: ['50,85,240', '225,95,70'] },
    { id: 'mustard', ground: '#f8bf1c', ink: '#2a1208', acc: '#8a2f12', sky: ['#0e6a78', '#128c93', '#43b8aa', '#a9debb', '#fff0b8'], sun: '#f2542d', land: ['#ec8a2c', '#c4551f', '#8a2f1c', '#4a1712'], dark: '#2a0f0a', glow: ['248,185,40', '40,150,150'] },
    { id: 'orange', ground: '#f4622a', ink: '#fff0d2', acc: '#5a1406', sky: ['#33207f', '#5f2c9e', '#a83b98', '#f0607a', '#ffb45a'], sun: '#ffe27a', land: ['#2fafb6', '#12808f', '#0c5a72', '#0a3a55'], dark: '#1c0d3a', glow: ['246,110,50', '170,60,155'] },
    { id: 'raspberry', ground: '#d62a66', ink: '#fff0d6', acc: '#ffd48c', sky: ['#5a0f4a', '#8f1a5c', '#e0476f', '#ff8a6a', '#ffcf70'], sun: '#fff0b8', land: ['#4478d8', '#2a4bab', '#232f85', '#1b1a55'], dark: '#1c0a30', glow: ['226,55,115', '255,140,100'] },
    { id: 'green', ground: '#0f5c46', ink: '#f8edd0', acc: '#f8bf45', sky: ['#0a4239', '#137259', '#2e9c6e', '#93cd76', '#ffe48a'], sun: '#ff8a3d', land: ['#e85d40', '#b5363c', '#7a2140', '#3f1238'], dark: '#0a2521', glow: ['45,165,120', '240,165,70'] },
    { id: 'chartreuse', ground: '#c9dc33', ink: '#360c40', acc: '#7a1160', sky: ['#8f1a66', '#b3247a', '#e2406c', '#f7655a', '#ff9150'], sun: '#ffd447', land: ['#8cc63c', '#3ea24b', '#0f7d5c', '#0b3b45'], dark: '#1d0526', glow: ['195,215,60', '225,65,110'] },
    { id: 'turquoise', ground: '#2bbdb5', ink: '#07263a', acc: '#0a4055', sky: ['#e8482c', '#f4702f', '#fb9f3a', '#fdc95a', '#ffe9a0'], sun: '#fff6dc', land: ['#2080bb', '#17579a', '#14386c', '#0e2148'], dark: '#0b1a3a', glow: ['45,195,185', '245,120,55'] },
    { id: 'pink', ground: '#ff9db5', ink: '#4a0d2e', acc: '#9c1c4e', sky: ['#143f8f', '#2563b8', '#4f95d6', '#9accec', '#fff0d0'], sun: '#ff5a3c', land: ['#3bab70', '#1d8159', '#135e50', '#0d3d42'], dark: '#10183c', glow: ['255,140,170', '70,135,215'] },
    { id: 'sky', ground: '#6cc0ee', ink: '#0d1f4a', acc: '#1c3f8f', sky: ['#efa31c', '#f7bd35', '#fbd35f', '#fde597', '#fff6d6'], sun: '#ef4f3a', land: ['#9a5ed0', '#6d38a8', '#46217a', '#2a1250'], dark: '#1c0d3d', glow: ['100,185,240', '245,185,60'] },
  ];

  /* ================= Which picture ================= */
  // [scene, how many of its words turn up in 1,000 words of ordinary prose, the words]. Only words that point at a
  // thing the scene shows; a scene must be well above ordinary to be picked from the text.
  const SCENES = [
    ['sea', .9, 'sea seas ocean oceans ship ships sail sails sailor sailors whale whales boat boats island islands shore wave waves voyage fish harbor harbour captain gulf tide lighthouse'],
    ['mountain', .7, 'mountain mountains mount peak peaks summit summits climb climbed climbing ascent height heights valley cliff cliffs snow zarathustra alps wilderness'],
    ['forest', .7, 'forest forests wood woods pine pines wolf wolves jungle wild path paths leaves branches hunter walden'],
    ['night', 1.6, 'night nights moon star stars dark darkness midnight dream dreams sleep heavens universe planet planets space cosmos dreaming astronomy'],
    ['city', 1.2, 'city cities street streets town towns apartment bridge crowd traffic london paris york petersburg dublin office shop shops neighbors skyscraper metropolis urban'],
    ['candle', 2.2, 'god lord prayer pray prayers church holy spirit soul souls faith religion religious saint saints confession confessions divine sin grace heaven christ gospel psalms sacred worship'],
    ['road', 1.6, 'road roads journey journeys travel travels traveller traveler walk walked walking pilgrim pilgrimage wander wandering progress odyssey route horse'],
    ['arch', 2.2, 'philosophy philosopher philosophers reason truth knowledge mind consciousness thought idea ideas logic argument metaphysics ethics existence essence perception virtue republic socrates plato aristotle meditations'],
    ['tree', 1, 'tree trees root roots nature species evolution garden gardens orchard fruit seed seeds apple grow grows growth ecology soil farm genealogy origin'],
    ['book', 1.8, 'book books reading read reader library author writing write written word words language story stories letter letters essay essays literature text poem poems poetry attention'],
    ['flower', 1.3, 'love loved lover lovers flower flowers rose roses heart marriage beauty beautiful kiss passion bride pride prejudice lilac bloom'],
    ['castle', 1.1, 'king kings queen prince princess castle kingdom war wars army battle knight knights soldier soldiers sword throne empire crown lords duke'],
    ['hourglass', 1.7, 'time times hour hours clock age ages death die dying dead mortal mortality shortness years memory past future eternity century machine'],
  ];
  const WORDS = new Map();
  SCENES.forEach(([id, , ws], i) => ws.split(' ').forEach((w) => { if (!WORDS.has(w)) WORDS.set(w, []); WORDS.get(w).push(i); }));
  const wordsOf = (s) => String(s || '').toLowerCase().match(/[a-z]+/g) || [];

  function hash(s) { let h = 2166136261; for (const c of String(s || '')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } h ^= h >>> 15; h = Math.imul(h, 2246822507) >>> 0; return (h ^ (h >>> 13)) >>> 0; }
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  function sceneOf(title, md) {
    const score = SCENES.map(() => 0), h = hash('scene ' + title);
    for (const w of wordsOf(title)) for (const i of WORDS.get(w) || []) score[i] += 6;
    // The opening stretch is enough to tell, and sections added at the end later don't change the picture.
    const ws = wordsOf(String(md || '').slice(0, 60000)), n = SCENES.map(() => 0);
    for (const w of ws) for (const i of WORDS.get(w) || []) n[i]++;
    if (ws.length) n.forEach((c, i) => { const usual = SCENES[i][1] * Math.max(ws.length, 1500) / 1000; if (c > usual) score[i] += Math.min(5.8, 1.6 * Math.log2(c / usual)); });
    let best = -1;
    score.forEach((s, k) => { const i = (k + h) % score.length; if (score[i] > (best < 0 ? .8 : score[best])) best = i; });
    return SCENES[best < 0 ? h % SCENES.length : best][0];
  }

  /* ================= The words on it ================= */
  // Letter widths (1/100 em) of the two cover fonts, space to ~, so lines can be broken before the fonts have loaded.
  const W_TITLE = [17, 30, 44, 58, 52, 90, 73, 24, 37, 37, 40, 60, 28, 30, 28, 29, 56, 54, 56, 56, 56, 56, 56, 55, 56, 56, 30, 30, 60, 60, 60, 55, 90, 67, 66, 67, 68, 62, 56, 73, 70, 30, 56, 68, 56, 84, 70, 73, 63, 73, 67, 62, 61, 69, 65, 89, 66, 65, 61];
  const W_ITALIC = [21, 28, 38, 58, 51, 95, 70, 21, 36, 36, 41, 63, 28, 33, 28, 29, 57, 53, 57, 57, 56, 57, 57, 56, 57, 57, 30, 30, 63, 63, 63, 58, 100, 68, 70, 73, 73, 68, 61, 80, 74, 27, 56, 66, 54, 85, 74, 79, 66, 79, 73, 67, 61, 73, 65, 93, 68, 66, 64, 30, 29, 30, 63, 49, 18, 56, 57, 52, 57, 55, 28, 56, 56, 23, 22, 52, 23, 86, 56, 56, 57, 57, 34, 51, 30, 56, 51, 73, 52, 51, 50];
  const width = (s, table, gap) => { let w = 0; for (const c of s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) w += (table[c.charCodeAt(0) - 32] || 66) / 100 + (gap || 0); return w; };

  // Break words over exactly n lines so that the widest line is as short as it can be.
  function breakInto(words, n, wide) {
    if (n === 1) return [words.join(' ')];
    let best = null, bw = Infinity;
    for (let i = 1; i <= words.length - n + 1; i++) {
      const first = words.slice(0, i).join(' '), rest = breakInto(words.slice(i), n - 1, wide);
      const w = Math.max(wide(first), ...rest.map(wide));
      if (w <= bw) { bw = w; best = [first, ...rest]; }
    }
    return best;
  }
  // "The Varieties of Religious Experience" -> THE VARIETIES / of Religious Experience, as on the drawn covers. A real
  // subtitle (after a colon, a semicolon or a dash) comes first. Never adds or drops a word.
  function splitTitle(title) {
    const t = title.replace(/\s+/g, ' ').trim();
    let m = /^(.{3,}?)(?:\s*[:;]\s+|\s+[–—-]\s+)(.{2,})$/.exec(t);
    if (m) return [m[1], m[2]];
    m = /^((?:the |a |an |on |on the )?\S{5,}(?: \S+){0,4}?) ((?:of|into|from|upon|concerning) .{3,})$/i.exec(t);
    if (m && t.length > 16) return [m[1], m[2][0].toLowerCase() + m[2].slice(1)];
    return [t, ''];
  }
  const cut = (s, max, wide) => { if (wide(s) <= max) return s; let out = s; while (out && wide(out + '…') > max) out = out.slice(0, -1); return out.replace(/[\s,;:.·–—-]+$/, '') + '…'; };

  const ROOM = 1022; // the picture's width, which every line keeps to
  function layout(title) {
    let [head, sub] = splitTitle(title);
    const wide = (s) => width(s, W_TITLE, -.008);
    const words = head.toUpperCase().split(' ');
    let size = 0, lines = null;
    for (const [n, max, min] of [[1, 186, 128], [2, 128, 100], [3, 112, 84], [4, 88, 66], [5, 72, 30]]) {
      if (n > words.length) break;
      const l = breakInto(words, n, wide), s = Math.min(max, ROOM / Math.max(...l.map(wide)));
      if (s > size * 1.12 || !lines) { size = s; lines = l; }
      if (s >= min) break;
    }
    if (lines.length === 5 && size < 40) { size = 60; lines = lines.map((l) => cut(l, ROOM / size, wide)); }
    let y = 100 + size * .686;
    const out = lines.map((s, i) => ({ s, y: y + i * size * .9 }));
    y = out[out.length - 1].y;
    const subs = [];
    if (sub) {
      const wi = (s) => width(s, W_ITALIC), sz = wi(sub) * 56 <= ROOM ? 56 : 46;
      let l = [sub];
      if (wi(sub) * sz > ROOM) l = breakInto(sub.split(' '), 2, wi).map((s) => cut(s, ROOM / sz, wi));
      l.forEach((s, i) => subs.push({ s, sz, y: y + 20 + sz * .9 + i * sz * 1.1 }));
      y = subs[subs.length - 1].y;
    }
    return { size, lines: out, subs, top: Math.round(y + (sub ? 50 : 56)) };
  }

  // The opening sentence, as written: the first real line of prose, shortened with … when it doesn't fit two lines.
  function opening(md, title) {
    const src = String(md || '').slice(0, 12000).replace(/^\uFEFF?\s*---\n[\s\S]*?\n---\s*\n/, '');
    const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
    for (const para of src.split(/\n\s*\n/)) {
      if (/^\s*(#|\||```|!\[|[-*_]{3,}\s*$|\[\^)/.test(para)) continue;
      const raw = para.split('\n').filter((l) => !/^\s*#/.test(l)).map((l) => l.replace(/^[\s>]+/, '').replace(/^(?:\d+\\?[.)]|[-*+])\s+/, '')).join(' ');
      const text = (plain(raw)).replace(/\[\^?\d+\]/g, '').replace(/\s+/g, ' ').trim();
      if (text.split(' ').length < 3 || !/[a-z]/.test(text) || norm(text) === norm(title)) continue;
      if (/©|copyright|isbn|all rights|https?:|gutenberg|translated by/i.test(text.slice(0, 200))) continue;
      // The first full stop that ends a sentence (not one after "Mr." or an initial).
      const end = /[.?!…]+["”’')\]]*(?=\s|$)/g; let m;
      while ((m = end.exec(text)) && /(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|St|vs|cf|etc|No|Vol|[A-Z])$/.test(text.slice(0, m.index)));
      return m ? text.slice(0, m.index + m[0].length) : text;
    }
    return '';
  }
  const QS = 38;
  function quoteLines(q) {
    if (!q) return [];
    const wide = (s) => width(s, W_ITALIC), max = ROOM / QS, words = q.split(' ');
    const fits = (ws) => { let l = ''; const out = []; for (const w of ws) { if (l && wide(l + ' ' + w) > max) { out.push(l); l = w; } else l = l ? l + ' ' + w : w; } out.push(l); return out; };
    let ws = words, l = fits(ws);
    if (l.length > 2) {
      while (ws.length > 1 && fits(ws.concat('…')).length > 2) ws = ws.slice(0, -1);
      // Stop at a comma or semicolon if there is one in the last part of what fits.
      for (let i = ws.length; i > ws.length * .6; i--) if (/[,;:]$/.test(ws[i - 1])) { ws = ws.slice(0, i); break; }
      while (ws.length > 3 && /^(?:and|or|but|the|a|an|of|to|in|with|that|which|as|by|for|from)$/i.test(ws[ws.length - 1])) ws = ws.slice(0, -1);
      ws = ws.slice(); ws[ws.length - 1] = ws[ws.length - 1].replace(/[,;:.–—-]+$/, '') + ' …';
      l = fits(ws);
    }
    return l.length === 2 ? breakInto(ws, 2, wide) : l;
  }

  const roman = (n) => { let o = ''; for (const [v, s] of [[50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) while (n >= v) { o += s; n -= v; } return o; };
  function footer(b) {
    const n = b.chapters || 0, k = Math.round((b.words || 0) / 1000);
    const right = b.part && b.part.length < 22 ? b.part : n > 1 ? `${n < 90 ? roman(n) : n} chapters` : k ? `${k}k words` : '';
    const wide = (s) => width(s, W_TITLE, .15), R = right.toUpperCase();
    return [cut(String(b.author || '').toUpperCase(), ROOM / 24 - wide(R) - 1.5, wide), R];
  }

  // Everything one cover needs. Same book in, same cover out.
  const specs = new Map();
  function spec(b) {
    const title = String(b.title || 'Untitled').trim() || 'Untitled', md = b.md || '';
    const key = [title, b.author, b.part, b.chapters, Math.round((b.words || 0) / 1000), md.length, (b.about || '').length].join('\u0001');
    let s = specs.get(key);
    if (!s) {
      const h = hash(title), pal = h % PALETTES.length, L = layout(title), scene = sceneOf(title, b.about || md), quote = quoteLines(opening(md, title));
      s = { title, pal, scene, seed: h, L, quote, foot: footer(b), art: [scene, pal, h, L.top, quote.length ? 1410 : 1590].join('-') };
      if (specs.size > 400) specs.clear();
      specs.set(key, s);
    }
    return s;
  }

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function html(b, cls) {
    const s = spec(b), p = PALETTES[s.pal], L = s.L;
    const t = (c, x, y, size, str, ex) => `<text class="${c}" x="${x}" y="${y.toFixed(1)}" font-size="${size.toFixed(1)}"${ex || ''}>${esc(str)}</text>`;
    return `<div class="cover gen ${cls || ''}" data-glow="${p.glow.join('|')}" style="background:${p.ground}"><cover-art data-art="${s.art}"></cover-art>` +
      `<svg class="ct" viewBox="0 0 1200 1800" aria-hidden="true" style="--ci:${p.ink};--ca:${p.acc}">` +
      L.lines.map((l) => t('ti', 87, l.y, L.size, l.s)).join('') + L.subs.map((l) => t('it', 91, l.y, l.sz, l.s)).join('') +
      s.quote.map((q, i) => t('it', 92, (s.quote.length === 1 ? 1564 : 1538) + i * 50, QS, q)).join('') +
      (s.foot[0] ? t('fo', 90, 1714, 24, s.foot[0]) : '') + (s.foot[1] ? t('fo', s.foot[0] ? 1114 : 90, 1714, 24, s.foot[1], s.foot[0] ? ' text-anchor="end"' : '') : '') + '</svg></div>';
  }

  CS.cover = { html, spec, layout, splitTitle, opening, quoteLines, sceneOf, PALETTES, SCENES: SCENES.map((s) => s[0]) };
  if (typeof document === 'undefined') return;

  /* ================= The picture ================= */
  // Everything below is in the drawn covers' own units: 1200 x 1800, the picture from x 90 to 1110, down to y 1410, or 1590 when
  // there is no opening line to go under it.
  const X0 = 90, X1 = 1110, OUT = 600; // OUT: the image's width in pixels
  const mixc = (a, b, t) => { const p = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16); return '#' + [0, 1, 2].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t).toString(16).padStart(2, '0')).join(''); };

  function painter(g, P, rnd, top, Y1) {
    const TAU = Math.PI * 2, H = Y1 - top;
    const R = (a, b) => a + rnd() * (b - a), pick = (a) => a[Math.floor(rnd() * a.length)];
    const trace = (pts, close) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); };
    const fill = (pts, c) => { trace(pts, true); g.fillStyle = c; g.fill(); };
    const line = (pts, c, w) => { trace(pts); g.strokeStyle = c; g.lineWidth = w; g.stroke(); };
    const ell = (x, y, rx, ry, c, rot) => { g.beginPath(); g.ellipse(x, y, rx, ry === undefined ? rx : ry, rot || 0, 0, TAU); g.fillStyle = c; g.fill(); };
    const within = (pts, fn) => { g.save(); trace(pts, true); g.clip(); fn(); g.restore(); };
    const curve = (f, a, b, n) => Array.from({ length: (n || 40) + 1 }, (_, i) => f(a + (b - a) * i / (n || 40)));
    // A smooth line through points.
    const smooth = (p, closed) => {
      const n = p.length, out = [], at = (i) => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        for (let k = 0; k < 10; k++) { const t = k / 10; out.push([0, 1].map((q) => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t))); }
      }
      if (!closed) out.push(p[n - 1]);
      return out;
    };
    // Running stitch along a line: the thread the whole series is drawn with. col: a colour, or a function giving one.
    const stitch = (pts, col, w, on, off) => {
      const [a, b] = on || [20, 34], [c, d] = off || [12, 20];
      let left = R(0, d), down = false, cur = [];
      const flush = () => { if (cur.length > 1) line(cur, typeof col === 'function' ? col() : col, (w || 4.6) * R(.9, 1.12)); cur = []; };
      for (let i = 1; i < pts.length; i++) {
        let [x, y] = pts[i - 1]; const [x2, y2] = pts[i]; let len = Math.hypot(x2 - x, y2 - y);
        while (len > 0) {
          if (left <= 0) { if (down) { flush(); left = R(c, d); } else { cur = [[x, y]]; left = R(a, b); } down = !down; }
          const s = Math.min(left, len), nx = x + (x2 - x) * s / len, ny = y + (y2 - y) * s / len;
          x = nx; y = ny; len -= s; left -= s;
          if (down) cur.push([x, y]);
        }
      }
      flush();
    };
    const ring = (cx, cy, r, wob, ph) => { const n = Math.max(24, Math.round(r / 5)); return curve((a) => { const q = r + (wob || 0) * (Math.sin(3 * a + ph) + .6 * Math.sin(5 * a - ph)); return [cx + q * Math.cos(a), cy + q * Math.sin(a)]; }, 0, TAU, n); };
    const thread = () => { const v = rnd(); return v < .5 ? CREAM : v < .74 ? P.sun : v < .88 ? P.sky[4] : mixc(P.sky[3], '#ffffff', .25); };

    // The sky: bands of colour around the light, with stitched rings.
    const sky = (cx, cy, r0, opt) => {
      const o = opt || {}, c = o.sky || P.sky, far = Math.max(...[[X0, top], [X1, top], [X0, Y1], [X1, Y1]].map(([x, y]) => Math.hypot(x - cx, y - cy)));
      g.fillStyle = c[0]; g.fillRect(X0, top, X1 - X0, H);
      [.74, .53, .37, .24].forEach((k, i) => fill(ring(cx, cy, r0 + (far - r0) * k, 9, i * 1.7 + .3), c[i + 1]));
      for (let r = r0 + 24; r < far; r += 25) stitch(ring(cx, cy, r, 4, r * .01), o.thread || thread, 4.6);
    };
    const sun = (cx, cy, r, c, ring2) => {
      ell(cx, cy, r, r, c || P.sun);
      for (let q = r - 16; q > r * .42; q -= 21) stitch(ring(cx, cy, q, 0, 0), ring2 || mixc(c || P.sun, P.sky[3], .55), 4.2, [14, 22], [9, 14]);
      ell(cx, cy, r * .33, r * .33, CREAM);
    };
    // Ground: everything under y = f(x), with stitches that follow its edge.
    const hill = (f, c, st, step, w) => {
      const edge = curve((x) => [x, f(x)], X0 - 10, X1 + 10, 60), shape = edge.concat([[X1 + 10, Y1 + 10], [X0 - 10, Y1 + 10]]);
      fill(shape, c);
      if (st) within(shape, () => { for (let d = 18, k = 0; d < Y1 - Math.min(...edge.map((p) => p[1])); d += (step || 26) * (1 + k * .06), k++) stitch(edge.map(([x, y]) => [x, y + d + Math.sin(x / 90 + k) * 3]), st, w || 4.4, [22, 40], [14, 24]); });
    };
    const roll = (y, a, len, ph) => (x) => y + a * Math.sin(x / len + ph) + a * .35 * Math.sin(x / len * 2.3 + ph * 2);
    // A small cloaked walker with a staff, standing at x, y.
    const walker = (x, y, h, flip, c) => {
      const f = flip || 1, m = (p) => p.map(([a, b]) => [x + f * a * h, y - b * h]), col = c || P.dark;
      fill(smooth(m([[-.18, 0], [-.165, .2], [-.13, .48], [-.12, .66], [-.09, .76], [-.095, .88], [-.04, .985], [.03, .995], [.085, .93], [.095, .84], [.065, .765], [.115, .69], [.15, .52], [.15, .25], [.19, 0]]), true), col);
      line(m([[.08, .6], [.2, .5], [.285, .56]]), col, h * .1); line(m([[.3, 0], [.285, 1.02]]), col, Math.max(3.5, h * .05));
    };
    // Someone in a coat and hat, mid-step.
    const person = (x, y, h, flip, c) => {
      const f = flip || 1, m = (p) => p.map(([a, b]) => [x + f * a * h, y - b * h]), col = c || P.dark;
      line(m([[0, .4], [-.1, .02]]), col, h * .085); line(m([[.03, .4], [.12, .02]]), col, h * .085);
      fill(smooth(m([[-.17, .24], [-.12, .5], [-.12, .74], [-.05, .81], [.05, .81], [.11, .74], [.13, .5], [.17, .26]]), true), col);
      const [hx, hy] = m([[.01, .88]])[0]; ell(hx, hy, h * .07, h * .08, col); fill(m([[-.12, .925], [.14, .925], [.14, .95], [.07, .95], [.06, 1.02], [-.05, 1.02], [-.06, .95], [-.12, .95]]), col);
    };
    const bird = (x, y, s, c) => line(smooth([[x - s, y - s * .35], [x - s * .45, y - s * .5], [x, y], [x + s * .45, y - s * .5], [x + s, y - s * .35]]), c || P.dark, s * .16 + 1.5);

    const scenes = {
      sea() {
        const hz = Y1 - H * .32, sx = R(430, 540), r = 150; sky(sx, hz - 118, r); sun(sx, hz - 118, r);
        const L = P.land;
        fill([[X0, hz], [X1, hz], [X1, Y1], [X0, Y1]], L[1]);
        for (let y = hz + 14, k = 0; y < Y1 + 20; y += 20 + k * 1.3, k++) {
          const f = (x) => y + (2 + k * .55) * Math.sin(x / (26 + k * 3) + k * 1.9);
          if (k === 4 || k === 8) fill(curve((x) => [x, f(x) - 10], X0, X1, 80).concat([[X1, Y1], [X0, Y1]]), L[k === 4 ? 2 : 3]);
          const half = 60 + k * 17;
          stitch(curve((x) => [x, f(x)], X0, sx - half, 40), mixc(L[0], CREAM, .3), 4.6, [26, 44], [16, 30]);
          stitch(curve((x) => [x, f(x)], sx + half, X1, 40), mixc(L[0], CREAM, .3), 4.6, [26, 44], [16, 30]);
          stitch(curve((x) => [x, f(x)], sx - half, sx + half, 24), () => (rnd() < .6 ? P.sun : CREAM), 6, [22, 46], [16, 30]);
        }
        const bx = R(800, 900), by = hz + 62, s = 1.15; // the boat
        const m = (p) => p.map(([a, b]) => [bx + a * s, by - b * s]);
        fill(smooth(m([[4, 40], [6, 150], [8, 262]])).concat(smooth(m([[8, 262], [84, 150], [112, 44]]))), CREAM);
        fill(smooth(m([[-6, 226], [-52, 130], [-92, 48]])).concat(m([[-6, 44]])), P.sun);
        for (const d of [70, 105, 140, 175]) stitch(m([[12, d], [102 - (d - 40) * .42, d]]), P.sky[3], 3.8, [12, 20], [9, 13]);
        line(m([[0, 20], [0, 272]]), P.dark, 7);
        fill(smooth(m([[-124, 34], [0, 24], [136, 38]])).concat(smooth(m([[136, 38], [92, -10], [0, -22], [-84, -12], [-124, 34]]))), P.dark);
        stitch(m([[-96, 12], [0, 3], [104, 14]]), P.sun, 4, [14, 22], [9, 13]);
        stitch(curve((x) => [x, by + 34], bx - 150, bx + 170, 8), CREAM, 5);
        bird(250, top + H * .2, 28); bird(330, top + H * .27, 20); bird(905, top + H * .16, 22);
      },
      mountain() {
        const sx = R(330, 420), sy = top + H * .27; sky(sx, sy, 112); sun(sx, sy, 112);
        const L = P.land;
        const peak = (x, y, half, base, c, shade, snow) => {
          const j = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [a[0] + (b[0] - a[0]) * t + (i && i < n ? R(-15, 15) : 0), a[1] + (b[1] - a[1]) * t]; });
          const l = j([x, y], [x - half, base], 6), r = j([x, y], [x + half, base], 6), ridge = j([x, y], [x + half * .14, base], 7);
          fill(l.concat(r.slice().reverse()), c); fill(ridge.concat(r.slice().reverse()), shade);
          within(l.concat(r.slice().reverse()), () => {
            if (snow) { const d = (base - y) * .3, z = [[x - half, y - 30], [x + half, y - 30]]; for (let i = 8; i >= 0; i--) z.push([x - half * .5 + half * i / 8, y + d + (i % 2 ? 26 : -20)]); fill(z, CREAM); within(ridge.concat(r.slice().reverse()), () => fill(z, mixc(CREAM, shade, .25))); }
            for (let k = 1; k < 9; k++) { stitch([[x + (k - 1) * 30 + 26, y + 20 + k * 6], [x + half * .55 + k * 44, base]], mixc(shade, L[0], .6), 4.2); stitch([[x - k * 34 + 14, y + 40 + k * 26], [x - half * .5 - k * 40, base]], mixc(c, CREAM, .5), 4.2); }
          });
        };
        peak(905, top + H * .33, 330, Y1, mixc(L[0], P.sky[3], .35), mixc(L[1], P.sky[3], .3), true);
        peak(300, top + H * .5, 330, Y1, L[0], L[1], true);
        peak(650, top + H * .17, 430, Y1, L[1], L[2], true);
        const f = (x) => Y1 - H * .15 - (x - X0) * .07 + 14 * Math.sin(x / 120);
        hill(f, L[3], L[0]); walker(800, f(800) + 4, 104, -1, CREAM);
      },
      forest() {
        const sx = 600 + R(-40, 40), sy = top + H * .34; sky(sx, sy, 128); sun(sx, sy, 128);
        const L = P.land;
        const pine = (x, base, h, c, st) => {
          line([[x, base + 6], [x, base - h * .3]], P.dark, h * .05);
          for (let i = 0; i < 4; i++) {
            const y = base - h * .12 - i * h * .2, w = h * (.25 - i * .047), t = [[x, y - h * .33], [x + w, y], [x + w * .45, y - h * .03], [x, y + h * .015], [x - w * .45, y - h * .03], [x - w, y]];
            fill(t, c); if (h > 230) within(t, () => { for (const k of [-.7, -.35, 0, .35, .7]) stitch([[x + k * w * .1, y - h * .3], [x + k * w, y]], st, 4, [12, 20], [10, 16]); });
          }
        };
        hill(roll(Y1 - H * .36, 14, 150, 1), mixc(L[0], P.sky[3], .3));
        for (let x = 110; x < 1110; x += 62) pine(x + R(-12, 12), Y1 - H * .33, R(150, 220), mixc(L[0], P.sky[2], .25));
        hill(roll(Y1 - H * .27, 12, 170, 2), L[0], mixc(L[0], CREAM, .45));
        for (const x of [120, 215, 312, 400, 806, 893, 985, 1082]) pine(x + R(-10, 10), Y1 - H * .24, R(270, 345), L[1], mixc(L[0], CREAM, .3));
        hill(roll(Y1 - H * .17, 10, 190, 3), L[2], L[0]);
        fill(smooth([[588, Y1 - H * .275], [560, Y1 - H * .2], [600, Y1 - H * .12], [450, Y1 + 8]]).concat(smooth([[790, Y1 + 8], [690, Y1 - H * .12], [606, Y1 - H * .2], [612, Y1 - H * .275]])), P.sky[4]);
        for (let y = Y1 - H * .15; y < Y1; y += 24) stitch([[560 - (y - Y1 + H * .15) * .5, y], [690 + (y - Y1 + H * .15) * .6, y]], P.sky[2], 4.2, [18, 34], [16, 26]);
        walker(625, Y1 - H * .135, 118, 1);
        pine(150, Y1 + 30, 640, L[3], L[1]); pine(1062, Y1 + 40, 560, L[3], L[1]);
      },
      night() {
        const D = [mixc(P.sky[0], P.dark, .62), mixc(P.sky[0], P.dark, .45), mixc(P.sky[0], P.dark, .2), P.sky[0], P.sky[1]];
        const mx = R(770, 840), my = top + H * .27; sky(mx, my, 104, { sky: D, thread: () => { const v = rnd(); return v < .45 ? mixc(P.sky[2], CREAM, .35) : v < .8 ? P.sky[2] : CREAM; } });
        ell(mx, my, 104, 104, CREAM); ell(mx - 46, my - 20, 88, 88, D[4]); // a crescent
        for (let q = 76; q > 20; q -= 22) stitch(ring(mx - 46, my - 20, q, 0, 0), mixc(P.sky[2], CREAM, .3), 4, [14, 22], [10, 15]);
        const star = (x, y, s) => { for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, l = i % 2 ? s * .6 : s; line([[x + Math.cos(a) * s * .28, y + Math.sin(a) * s * .28], [x + Math.cos(a) * l, y + Math.sin(a) * l]], P.sun, 5); } ell(x, y, 5, 5, CREAM); };
        for (const [x, y, s] of [[200, .14, 34], [420, .3, 26], [560, .1, 30], [985, .1, 24], [1010, .47, 30], [250, .47, 24], [610, .45, 20]]) star(x + R(-20, 20), top + H * y, s);
        const L = P.land;
        hill(roll(Y1 - H * .34, 34, 210, R(0, 3)), L[1], L[0]); hill(roll(Y1 - H * .22, 26, 180, 4.4), L[2], L[1]);
        const hx = 380, hy = Y1 - H * .17; // the house, one window lit
        fill([[hx - 92, hy], [hx - 92, hy - 104], [hx + 92, hy - 104], [hx + 92, hy]], P.dark); fill([[hx - 122, hy - 98], [hx - 56, hy - 186], [hx + 70, hy - 186], [hx + 122, hy - 98]], mixc(P.sky[3], P.dark, .15));
        for (const d of [118, 142, 166]) stitch([[hx - 108 + (d - 98) * .7, hy - d], [hx + 108 - (d - 98) * .6, hy - d]], P.sky[4], 4.2, [16, 26], [10, 15]);
        fill([[hx + 34, hy - 180], [hx + 34, hy - 226], [hx + 62, hy - 226], [hx + 62, hy - 180]], P.dark);
        fill([[hx + 8, hy - 76], [hx + 62, hy - 76], [hx + 62, hy - 24], [hx + 8, hy - 24]], P.sun); line([[hx + 35, hy - 76], [hx + 35, hy - 24]], P.dark, 5); line([[hx + 8, hy - 50], [hx + 62, hy - 50]], P.dark, 5);
        fill([[hx - 60, hy], [hx - 60, hy - 68], [hx - 22, hy - 68], [hx - 22, hy]], P.sky[3]);
        stitch(smooth([[hx + 48, hy - 240], [hx + 76, hy - 290], [hx + 40, hy - 340], [hx + 74, hy - 400]]), CREAM, 6);
        hill(roll(Y1 - H * .15, 12, 150, 1.2), L[3], L[0]);
        fill([[hx + 8, Y1 - H * .125], [hx + 62, Y1 - H * .125], [hx + 130, Y1], [hx + 20, Y1]], mixc(P.sun, L[3], .45));
      },
      city() {
        const sx = R(520, 680), sy = top + H * .33; sky(sx, sy, 150); sun(sx, sy, 150);
        const L = P.land;
        const block = (x, w, h, c, lit, st, roof) => {
          const y = Y1 - h; fill([[x, Y1], [x, y], [x + w, y], [x + w, Y1]], c); fill([[x + w * .8, Y1], [x + w * .8, y], [x + w, y], [x + w, Y1]], mixc(c, P.dark, .3));
          if (roof === 1) fill([[x + w * .2, y + 2], [x + w * .5, y - 74], [x + w * .8, y + 2]], c);
          if (roof === 2) { line([[x + w * .5, y], [x + w * .5, y - 80]], c, 7); fill([[x + w * .22, y + 1], [x + w * .22, y - 26], [x + w * .78, y - 26], [x + w * .78, y + 1]], c); }
          if (roof === 3) { fill([[x + w * .22, y - 22], [x + w * .22, y - 74], [x + w * .66, y - 74], [x + w * .66, y - 22]], c); fill([[x + w * .16, y - 72], [x + w * .44, y - 104], [x + w * .72, y - 72]], c); for (const k of [.28, .6]) line([[x + w * k, y], [x + w * k, y - 26]], c, 5); }
          const n = Math.max(2, Math.floor(w * .74 / 34)), sw = w * .74 / n;
          for (let q = y + 26; q < Y1 - 20; q += 46) for (let i = 0; i < n; i++) { const a = x + 9 + i * sw, on = rnd() < lit; fill([[a, q], [a + sw * .56, q], [a + sw * .56, q + 25], [a, q + 25]], on ? (rnd() < .75 ? P.sun : CREAM) : st); }
        };
        for (let x = 80, i = 0; x < 1110; i++) { const w = R(74, 116); block(x, w, H * R(.36, .6), mixc(L[0], P.sky[3], .3), .25, mixc(L[1], P.sky[3], .25), i % 3); x += w + 4; }
        for (let x = 74, i = 0; x < 1110; i++) { const w = R(108, 158), mid = Math.abs(x + w / 2 - sx) < 150; block(x, w, H * (mid ? R(.2, .26) : R(.32, .5)), L[1 + i % 2], .45, L[3], [1, 0, 3, 2][i % 4]); x += w + 7; }
        const y = Y1 - H * .1; fill([[X0, y], [X1, y], [X1, Y1], [X0, Y1]], P.dark);
        stitch([[X0, y + 48], [X1, y + 48]], P.sun, 7, [40, 60], [26, 36]);
        for (const [x, s, f] of [[330, 100, 1], [815, 92, -1]]) person(x, y + 30, s, f, CREAM);
      },
      candle() {
        const fx = 600, fy = top + H * .3, L = P.land; sky(fx, fy, 96, { sky: [mixc(P.sky[0], P.dark, .35), P.sky[0], P.sky[1], P.sky[2], P.sky[3]] });
        ell(fx, fy, 96, 96, P.sky[4]); stitch(ring(fx, fy, 80, 0, 0), P.sky[2], 4.2, [14, 22], [9, 14]);
        const ty = Y1 - H * .18; // table
        fill([[X0, ty], [X1, ty], [X1, Y1], [X0, Y1]], L[2]); fill([[X0, ty], [X1, ty], [X1, ty + 16], [X0, ty + 16]], L[0]);
        for (let y = ty + 42; y < Y1; y += 27) stitch([[X0, y], [X1, y]], L[1], 4.6, [40, 80], [18, 30]);
        ell(fx, ty + 50, 215, 36, L[3]); ell(fx, ty + 34, 190, 40, P.dark); ell(fx, ty + 24, 158, 28, mixc(P.dark, P.sky[2], .45));
        stitch(ring(fx, ty + 30, 1, 0, 0).map((_, i, a) => [fx + 174 * Math.cos(i / (a.length - 1) * TAU), ty + 30 + 33 * Math.sin(i / (a.length - 1) * TAU)]), P.sun, 4.2, [14, 22], [10, 15]);
        const cw = 60, ct = fy + 118; // candle, with a run of wax
        const body = [[fx - cw, ty + 28], [fx - cw, ct + 12]].concat(smooth([[fx - cw, ct + 12], [fx - 24, ct - 5], [fx + 24, ct + 7], [fx + cw, ct - 7]]), smooth([[fx + cw, ct - 7], [fx + cw + 15, ct + 60], [fx + cw + 12, ct + 128], [fx + cw, ct + 150]]), [[fx + cw, ty + 28]]);
        fill(body, CREAM); within(body, () => { fill([[fx + 22, ct - 30], [fx + 90, ct - 30], [fx + 90, ty + 30], [fx + 22, ty + 30]], mixc(CREAM, P.sky[3], .4)); for (const x of [-40, -18, 4]) stitch([[fx + x, ct + 24], [fx + x, ty + 20]], P.sky[4], 4.4); for (const x of [36, 54]) stitch([[fx + x, ct + 24], [fx + x, ty + 20]], P.sky[2], 4.2); });
        line([[fx, ct + 4], [fx + 3, fy + 62]], P.dark, 7);
        fill(smooth([[fx - 4, fy - 118], [fx + 30, fy - 40], [fx + 48, fy + 24], [fx + 26, fy + 74], [fx, fy + 86], [fx - 28, fy + 74], [fx - 46, fy + 22], [fx - 24, fy - 40]], true), P.sun);
        fill(smooth([[fx - 2, fy - 40], [fx + 22, fy + 24], [fx + 14, fy + 62], [fx, fy + 70], [fx - 15, fy + 62], [fx - 22, fy + 24]], true), CREAM);
        // a moth
        const mx = 850, my = top + H * .2, w = (s) => { fill(smooth([[mx, my], [mx + s * 26, my - 32], [mx + s * 56, my - 26], [mx + s * 44, my + 8]], true), CREAM); fill(smooth([[mx, my + 4], [mx + s * 34, my + 10], [mx + s * 28, my + 36], [mx + s * 8, my + 26]], true), P.sun); }; w(1); w(-1); line([[mx, my - 16], [mx, my + 26]], P.dark, 9);
      },
      road() {
        const hz = Y1 - H * .42, sx = R(700, 800), L = P.land; sky(sx, hz - 80, 130); sun(sx, hz - 80, 130);
        hill(roll(hz - 4, 26, 160, 2.2), mixc(L[0], P.sky[3], .35), mixc(P.sky[4], L[0], .3));
        hill(roll(hz + H * .06, 20, 200, .4), L[0], mixc(L[0], CREAM, .45)); hill(roll(hz + H * .15, 16, 230, 2.4), L[1], L[0]); hill(roll(hz + H * .28, 14, 260, 4.6), L[2], L[1]);
        const c = [[sx - 30, hz + 8, 5], [sx - 90, hz + H * .05, 11], [sx - 260, hz + H * .1, 20], [sx - 300, hz + H * .15, 32], [sx - 90, hz + H * .21, 50], [sx - 10, hz + H * .28, 74], [sx - 190, hz + H * .36, 116], [sx - 420, Y1 + 30, 180]];
        const mid = smooth(c), l = mid.map(([x, y], i) => { const k = i / 10, a = c[Math.floor(k)], b = c[Math.min(c.length - 1, Math.floor(k) + 1)]; const w = a[2] + (b[2] - a[2]) * (k % 1); return [x, y, w]; });
        fill(l.map(([x, y, w]) => [x - w, y]).concat(l.map(([x, y, w]) => [x + w, y]).reverse()), P.sky[4]);
        l.forEach(([x, y, w], i) => { if (i % 2 === 0 && w > 14) stitch([[x - w * .85, y + 3], [x + w * .85, y + 3]], P.sky[2], Math.min(5, 1.5 + w / 26), [w * .3, w * .5], [w * .14, w * .26]); });
        const tree = (x, y, s) => { line([[x, y], [x, y - s * .5]], P.dark, s * .09); fill(smooth([[x, y - s * 1.7], [x + s * .3, y - s], [x + s * .24, y - s * .34], [x, y - s * .26], [x - s * .24, y - s * .34], [x - s * .3, y - s]], true), L[3]); for (const k of [-.12, .06]) stitch([[x + k * s, y - s * 1.35], [x + k * s * 1.4, y - s * .4]], L[0], 4, [11, 18], [9, 14]); };
        tree(236, hz + H * .1, 82); tree(300, hz + H * .11, 98); tree(1010, hz + H * .16, 112); tree(1072, hz + H * .19, 134); tree(160, hz + H * .24, 150);
        walker(sx - 40, hz + H * .315, 132, 1); bird(300, top + H * .2, 26); bird(372, top + H * .15, 18);
      },
      arch() {
        const cx = 600, L = P.land, fl = Y1 - H * .2, C = [mixc(P.sky[0], P.dark, .45), P.sky[0], P.sky[1], P.sky[2], P.sky[3], P.sky[4]];
        g.fillStyle = C[0]; g.fillRect(X0, top, X1 - X0, H);
        const vault = (w, base, h) => { const r = w; return [[cx - w, base]].concat(curve((a) => [cx - r * Math.cos(a), base - h + r - r * Math.sin(a) * 1.0], 0, Math.PI, 40), [[cx + w, base]]); };
        const N = 6, seg = (i) => { const t = 1 - i / N; return [70 + 400 * t * t + 60 * t, Y1 - H * .235 * (1 - t * t), H * (.2 + .73 * t * t * .9 + .1 * t)]; };
        for (let y = top + 18; y < Y1; y += 27) stitch([[X0, y], [X1, y]], C[2], 4.4, [36, 60], [14, 22]);
        for (let i = 0; i < N; i++) {
          const [w, b, h] = seg(i), v = vault(w, b, h); fill(v, C[Math.min(5, i + 1)]);
          const [w2, b2, h2] = seg(i + 1); void b2;
          if (i < N - 1) for (let k = 1; k * 24 < w - w2; k++) { const f = k * 24 / (w - w2); stitch(vault(w - k * 24, b + (seg(i + 1)[1] - b) * f, h + (h2 - h) * f), k % 2 ? mixc(C[Math.min(5, i + 1)], CREAM, .55) : P.sun, 4.4 - i * .3, [18, 30], [11, 18]); }
        }
        const [w, b, h] = seg(N - 1), v = vault(w, b, h); fill(v, P.sky[4]);
        within(v, () => { sun(cx + 14, b - h * .6, w * .42); hill((x) => b - h * .16 - 10 * Math.sin((x - cx) / 40), L[0]); });
        const floor = [[cx - w, b], [cx + w, b], [cx + 480, Y1 + 4], [cx - 480, Y1 + 4]]; fill(floor, L[2]);
        within(floor, () => { for (let y = b + 9, k = 0; y < Y1; y += 13 + k * 2.6, k++) stitch([[cx - 560, y], [cx + 560, y]], () => (rnd() < .6 ? P.sky[4] : L[0]), 4 + k * .5, [16 + k * 4, 30 + k * 6], [10 + k, 15 + k * 1.4]); });
        fill([[cx - 20, b + 30], [cx + 22, b + 30], [cx + 72, Y1 + 4], [cx - 76, Y1 + 4]], P.dark); walker(cx, b + 36, 150, 1);
      },
      tree() {
        const sx = R(300, 380), sy = top + H * .3, L = P.land; sky(sx, sy, 108); sun(sx, sy, 108);
        hill(roll(Y1 - H * .27, 20, 210, 1), mixc(L[0], P.sky[3], .3), CREAM); const gy = Y1 - H * .17; 
        const x = 660, T = [[x - 34, gy + 30], [x - 24, gy - 120], [x - 38, gy - 260]];
        const limb = (p, w) => line(smooth(p), P.dark, w);
        const blobs = [[x - 235, .46, 118], [x + 235, .43, 124], [x - 130, .29, 142], [x + 128, .27, 146], [x, .4, 158], [x + 5, .19, 122]];
        for (const [bx, by, r] of blobs) ell(bx, top + H * by + 16, r, r * .92, L[2]);
        for (const [bx, by, r] of blobs) ell(bx - 8, top + H * by - 4, r * .93, r * .84, L[1]);
        limb([[x, gy - 150], [x - 70, gy - 260], [x - 215, top + H * .47]], 26); limb([[x, gy - 170], [x + 80, gy - 280], [x + 215, top + H * .45]], 26); limb([[x, gy - 160], [x - 10, gy - 330], [x + 10, top + H * .3]], 30);
        limb([[x - 40, gy - 230], [x - 100, gy - 350], [x - 130, top + H * .3]], 16); limb([[x + 50, gy - 250], [x + 90, gy - 370], [x + 130, top + H * .28]], 16);
        fill(smooth([[x - 110, gy + 40], [x - 46, gy - 6], [x - 32, gy - 120], [x - 26, gy - 210]]).concat(smooth([[x + 26, gy - 210], [x + 32, gy - 120], [x + 48, gy - 6], [x + 118, gy + 40]])), P.dark);
        for (const k of [-14, 0, 14]) stitch(smooth([[x + k * 2.2, gy + 10], [x + k, gy - 90], [x + k * .8, gy - 210]]), mixc(P.dark, P.sky[3], .5), 4.2);
        for (const [bx, by, r] of blobs) for (let q = r * .86; q > 18; q -= 25) stitch(ring(bx - 8, top + H * by - 4, q, 3, q).map(([a, b]) => [a, top + H * by - 4 + (b - top - H * by + 4) * .9]), () => (rnd() < .7 ? L[0] : mixc(L[0], CREAM, .6)), 5.2, [12, 20], [14, 22]);
        for (const [bx, by, r] of blobs) for (let i = 0; i < 3; i++) { const a = R(0, TAU), q = R(.3, .75) * r, fx = bx + q * Math.cos(a), fy = top + H * by + q * Math.sin(a) * .85; ell(fx, fy, 19, 19, P.sky[3]); ell(fx - 5, fy - 6, 5, 5, CREAM); line([[fx, fy - 17], [fx + 5, fy - 28]], P.dark, 4); }
        hill((q) => gy + 16 * Math.sin(q / 170) + 14, L[3], L[1]); ell(420, gy + 40, 18, 18, P.sky[3]); ell(890, gy + 46, 18, 18, P.sky[3]);
        walker(330, gy + 38, 112, 1, CREAM);
      },
      book() {
        const cx = 600, sy = top + H * .43, L = P.land; sky(cx, sy, 140); sun(cx, sy, 140);
        const by = Y1 - H * .16;
        hill(roll(Y1 - H * .27, 16, 200, 1), L[0], mixc(L[0], CREAM, .4)); hill(roll(Y1 - H * .15, 10, 220, 3), L[2], L[1]);
        const page = (s, up, c, out) => { const a = smooth([[cx, by - 128 + up * .3], [cx + s * 120, by - 208 + up], [cx + s * 270, by - 176 + up], [cx + s * (400 + out), by - 196 + up]]), z = smooth([[cx + s * (430 + out), by - 6 + up * .4], [cx + s * 280, by + 12 + up * .4], [cx + s * 120, by - 18 + up * .4], [cx, by + 52]]); const p = a.concat(z); fill(p, c); return p; };
        fill([[cx - 462, by - 180], [cx + 462, by - 180], [cx + 492, by + 34], [cx + 60, by + 74], [cx - 60, by + 74], [cx - 492, by + 34]], P.dark); stitch([[cx - 476, by + 20], [cx - 50, by + 60], [cx + 50, by + 60], [cx + 476, by + 20]], P.sun, 4.6);
        for (const s of [-1, 1]) {
          page(s, 22, mixc(CREAM, P.sky[3], .5), 22); page(s, 11, mixc(CREAM, P.sky[4], .6), 12); page(s, 0, CREAM, 0);
          for (let k = 0; k < 6; k++) stitch(smooth([[cx + s * (34 + k * 1), by - 112 + k * 27], [cx + s * 130, by - 172 + k * 26], [cx + s * 270, by - 144 + k * 25], [cx + s * (372 + k * 5), by - 158 + k * 25]]).slice(2, k === 5 ? 18 : 31), P.sky[1], 5, [16, 46], [10, 15]);
        }
        line([[cx, by - 126], [cx, by + 50]], mixc(P.sky[2], P.dark, .2), 5);
        for (const [x, y, s] of [[330, .24, 34], [420, .13, 24], [820, .16, 30], [905, .3, 22], [250, .38, 20]]) bird(x, top + H * y, s, P.dark);
      },
      flower() {
        const cx = 600, sy = top + H * .36, L = P.land; sky(cx, sy, 200); ell(cx, sy, 200, 200, P.sky[4]); for (let q = 184; q > 20; q -= 24) stitch(ring(cx, sy, q, 0, 0), P.sky[3], 4.2, [14, 24], [12, 18]);
        const ty = Y1 - H * .15; fill([[X0, ty], [X1, ty], [X1, Y1], [X0, Y1]], L[2]); fill([[X0, ty], [X1, ty], [X1, ty + 15], [X0, ty + 15]], L[0]); for (let y = ty + 40; y < Y1; y += 27) stitch([[X0, y], [X1, y]], L[1], 4.6, [40, 80], [18, 30]);
        const vy = Y1 - H * .4;
        const leaf = (x, y, a, s, c) => { const m = ([u, v]) => [x + s * (u * Math.cos(a) - v * Math.sin(a)), y + s * (u * Math.sin(a) + v * Math.cos(a))]; fill(smooth([[0, 0], [.35, -.24], [.75, -.18], [1, 0], [.7, .2], [.3, .2]].map(m), true), c); stitch([[.08, 0], [.9, 0]].map(m), mixc(c, CREAM, .5), 4, [11, 18], [8, 12]); };
        const stems = [[cx - 215, .3, 92, P.sky[2]], [cx + 205, .27, 96, P.sky[2]], [cx - 10, .19, 116, P.sky[1]], [cx + 95, .44, 74, P.sky[1]], [cx - 105, .46, 70, P.sky[1]]];
        for (const [x, y] of stems) line(smooth([[cx + (x - cx) * .08, vy + 30], [cx + (x - cx) * .35, vy - 60], [x, top + H * y]]), L[2], 12);
        leaf(cx - 40, vy - 40, Math.PI * 1.12, 185, L[1]); leaf(cx + 40, vy - 40, -.3, 190, L[1]); leaf(cx - 10, vy - 120, Math.PI * 1.32, 150, L[2]); leaf(cx + 20, vy - 130, -.95, 150, L[2]); leaf(cx + 60, vy - 5, .12, 170, L[3]); leaf(cx - 60, vy - 5, Math.PI * .97, 170, L[3]);
        for (const [x, yy, r, c] of stems) { // a rose: petals, then the stitched spiral
          const y = top + H * yy; for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + r; ell(x + r * .5 * Math.cos(a), y + r * .5 * Math.sin(a), r * .58, r * .52, mixc(c, P.sky[3], i % 2 ? .25 : 0), a); }
          ell(x, y, r * .56, r * .56, P.sky[3]); ell(x, y, r * .2, r * .2, P.sun); stitch(curve((a) => { const q = r * (.14 + a * .052); return [x + q * Math.cos(a), y + q * Math.sin(a)]; }, 0, TAU * 2.5, 70), CREAM, 4.6, [14, 24], [8, 13]);
        }
        const vase = smooth([[cx - 74, vy + 6], [cx - 58, vy + 44], [cx - 138, vy + 130], [cx - 120, ty - 6], [cx - 66, ty + 42]]).concat(smooth([[cx + 66, ty + 42], [cx + 120, ty - 6], [cx + 138, vy + 130], [cx + 58, vy + 44], [cx + 74, vy + 6]]));
        ell(cx + 30, ty + 44, 190, 24, L[3]); fill(vase, P.ground === '#1f2fae' ? P.land[0] : mixc(P.ground, P.sky[1], .15));
        within(vase, () => { fill([[cx + 62, vy], [cx + 160, vy], [cx + 160, ty + 50], [cx + 62, ty + 50]], 'rgba(20,5,40,.22)'); for (let y = vy + 24, k = 0; y < ty + 40; y += 25, k++) stitch([[cx - 150, y], [cx + 150, y]], k % 3 === 1 ? P.sun : CREAM, 4.8, [16, 28], [10, 16]); });
      },
      castle() {
        const sx = R(330, 400), sy = top + H * .28, L = P.land; sky(sx, sy, 116); sun(sx, sy, 116);
        hill(roll(Y1 - H * .3, 28, 190, .5), mixc(L[0], P.sky[3], .35), mixc(L[0], CREAM, .5));
        const base = Y1 - H * .16, x = 660, stone = L[1], sh = L[2];
        const tower = (cx, w, h, cone, c) => {
          const y = base - h; fill([[cx - w, base + 30], [cx - w, y], [cx + w, y], [cx + w, base + 30]], c || stone); fill([[cx + w * .45, base + 30], [cx + w * .45, y], [cx + w, y], [cx + w, base + 30]], sh);
          for (let q = y + 30, k = 0; q < base + 20; q += 25, k++) stitch([[cx - w + 7, q], [cx + w - 7, q]], mixc(L[0], CREAM, .15), 4.2, [16, 26], [12, 19]);
          fill([[cx - w - 13, y + 4], [cx - w - 13, y - 22], [cx + w + 13, y - 22], [cx + w + 13, y + 4]], c || stone);
          if (cone) { fill([[cx - w - 24, y - 18], [cx, y - 18 - cone], [cx + w + 24, y - 18]], P.sky[2]); fill([[cx + w * .2, y - 18], [cx, y - 18 - cone], [cx + w + 24, y - 18]], P.sky[1]); for (const k of [-.55, -.1, .4]) stitch([[cx, y - cone], [cx + k * w * 1.4, y - 24]], P.sky[4], 4, [13, 20], [9, 14]);
            line([[cx, y - 10 - cone], [cx, y - 84 - cone]], P.dark, 5); fill([[cx, y - 84 - cone], [cx + 62, y - 68 - cone], [cx, y - 48 - cone]], P.sun);
          } else for (let i = 0; i < 4; i++) { const a = cx - w - 13 + i * (w * 2 + 26) / 3.5; fill([[a, y - 20], [a, y - 42], [a + (w * 2 + 26) / 7, y - 42], [a + (w * 2 + 26) / 7, y - 20]], c || stone); }
          fill(smooth([[cx - 13, y + 78], [cx - 13, y + 48], [cx, y + 32], [cx + 13, y + 48], [cx + 13, y + 78]]), P.sun);
        };
        hill((q) => base + 40 - 74 * Math.exp(-(((q - x) / 330) ** 2)), L[2]);
        tower(x, 72, H * .5, 175); tower(x - 122, 50, H * .34, 128); tower(x + 128, 54, H * .39, 140);
        fill([[x - 270, base + 30], [x - 270, base - 128], [x + 270, base - 128], [x + 270, base + 30]], stone); for (let i = 0; i < 11; i++) fill([[x - 270 + i * 49.5, base - 126], [x - 270 + i * 49.5, base - 154], [x - 245 + i * 49.5, base - 154], [x - 245 + i * 49.5, base - 126]], stone);
        for (let q = base - 104; q < base + 20; q += 25) stitch([[x - 262, q], [x + 262, q]], L[0], 4.4, [22, 34], [12, 18]);
        tower(x - 270, 56, H * .27, 0); tower(x + 270, 56, H * .27, 0);
        fill([[x - 48, base + 30]].concat(curve((a) => [x - 48 * Math.cos(a), base - 44 - 48 * Math.sin(a)], 0, Math.PI, 16), [[x + 48, base + 30]]), P.dark); for (const k of [-24, 0, 24]) line([[x + k, base + 30], [x + k, base - 84]], P.sky[3], 4);
        hill((q) => base + 62 - 40 * Math.exp(-(((q - x) / 260) ** 2)), L[3], L[1]);
        fill(smooth([[x - 44, base + 24], [x - 60, base + 70], [x - 200, base + 110], [x - 330, Y1 + 8]]).concat(smooth([[x - 110, Y1 + 8], [x - 40, base + 112], [x + 44, base + 70], [x + 46, base + 24]])), P.sky[4]);
        for (let y = base + 44; y < Y1; y += 22) stitch([[x - 60 - (y - base) * 1.5 + 60, y], [x + 40 - (y - base) * .7, y]], P.sky[2], 4, [16, 28], [14, 22]);
        bird(900, top + H * .2, 26); bird(970, top + H * .27, 18); bird(520, top + H * .12, 20);
      },
      hourglass() {
        const cx = 600, cy = top + H * .5, L = P.land, h = H * .37, w = 172; sky(cx, cy, 120); ell(cx, cy, 240, 240, P.sky[4]); for (let q = 226; q > 130; q -= 24) stitch(ring(cx, cy, q, 3, q), P.sky[2], 4.4, [16, 26], [12, 18]);
        const ty = Y1 - H * .1; fill([[X0, ty], [X1, ty], [X1, Y1], [X0, Y1]], L[2]); fill([[X0, ty], [X1, ty], [X1, ty + 14], [X0, ty + 14]], L[0]); for (let y = ty + 38; y < Y1; y += 25) stitch([[X0, y], [X1, y]], L[1], 4.6, [40, 80], [18, 30]);
        const side = (s, k) => smooth([[cx + s * w * k, cy - h], [cx + s * w * k, cy - h * .66], [cx + s * w * .66 * k, cy - h * .28], [cx + s * 14, cy], [cx + s * w * .66 * k, cy + h * .28], [cx + s * w * k, cy + h * .66], [cx + s * w * k, cy + h]]);
        const glass = side(-1, 1).concat(side(1, 1).reverse()); fill(glass, mixc(CREAM, P.sky[4], .35));
        within(side(-1, .9).concat(side(1, .9).reverse()), () => {
          const sand = P.sun === '#fff6dc' || P.sun === '#fff0b8' ? P.sky[1] : mixc(P.sun, P.sky[2], .25), A = [[cx - w, cy - h * .5], [cx, cy - h * .42], [cx + w, cy - h * .5], [cx + w, cy], [cx - w, cy]], B = smooth([[cx - w, cy + h * .74], [cx - 80, cy + h * .54], [cx, cy + h * .34], [cx + 80, cy + h * .54], [cx + w, cy + h * .74]]).concat([[cx + w, cy + h], [cx - w, cy + h]]);
          fill(A, sand); fill(B, sand); line([[cx, cy - 20], [cx, cy + h * .4]], sand, 9);
          for (let q = 0; q < 9; q++) { stitch([[cx - w, cy - h * .5 + 24 + q * 22], [cx, cy - h * .42 + 24 + q * 22], [cx + w, cy - h * .5 + 24 + q * 22]], CREAM, 4.4, [12, 22], [12, 20]); stitch(smooth([[cx - w, cy + h * .74 + 22 + q * 22], [cx - 80, cy + h * .54 + 24 + q * 22], [cx, cy + h * .34 + 28 + q * 22], [cx + 80, cy + h * .54 + 24 + q * 22], [cx + w, cy + h * .74 + 22 + q * 22]]), CREAM, 4.4, [12, 22], [12, 20]); }
        });
        line(side(-1, 1), P.dark, 9); line(side(1, 1), P.dark, 9);
        for (const s of [-1, 1]) { line([[cx + s * (w + 42), cy - h], [cx + s * (w + 42), cy + h]], P.dark, 17); stitch([[cx + s * (w + 42), cy - h + 20], [cx + s * (w + 42), cy + h - 20]], P.sun, 4.2, [13, 22], [10, 15]);
          const y = cy + s * (h + 18); fill([[cx - w - 74, y - 24], [cx + w + 74, y - 24], [cx + w + 74, y + 24], [cx - w - 74, y + 24]], P.dark); stitch([[cx - w - 60, y], [cx + w + 60, y]], P.sky[3], 5, [18, 28], [11, 16]); }
      },
    };
    return scenes;
  }

  /* ---- Cloth and print: worked out once, then laid over every picture ---- */
  let tex = null;
  function texture(w, h) {
    if (tex) return tex;
    const rnd = rng(11), n = w * h;
    // Smooth noise on a grid of cells cw x ch, -1..1.
    const noise = (cw, ch) => {
      const gw = Math.ceil(w / cw) + 2, gh = Math.ceil(h / ch) + 2, v = new Float32Array(gw * gh).map(() => rnd() * 2 - 1), out = new Float32Array(n);
      for (let y = 0; y < h; y++) { const fy = y / ch, iy = fy | 0; let ty = fy - iy; ty = ty * ty * (3 - 2 * ty);
        for (let x = 0; x < w; x++) { const fx = x / cw, ix = fx | 0; let tx = fx - ix; tx = tx * tx * (3 - 2 * tx); const i = iy * gw + ix; out[y * w + x] = (v[i] * (1 - tx) + v[i + 1] * tx) * (1 - ty) + (v[i + gw] * (1 - tx) + v[i + gw + 1] * tx) * ty; } }
      return out;
    };
    const a = noise(26, 1), b = noise(1, 26), c = noise(60, 60), dx = noise(3.4, 3.4), dy = noise(3.4, 3.4), gr = noise(2.4, 1);
    const cloth = new Float32Array(n), shift = new Int32Array(n), grain = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      cloth[i] = 1 + a[i] * .05 + b[i] * .022 + c[i] * .03;
      shift[i] = Math.round(dx[i] * 1.05) + w * Math.round(dy[i] * 1.05);
      grain[i] = 1 + (rnd() - .5) * .085 + gr[i] * .045;
    }
    return (tex = { cloth, shift, grain });
  }

  function draw(art) {
    const [scene, pal, seed, y0s, y1s] = art.split('-'), P = PALETTES[+pal], top = +y0s, Y1 = +y1s, rnd = rng(+seed);
    const c = document.createElement('canvas'), w = (c.width = OUT), h = (c.height = OUT * 1.5), k = OUT / 1200;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.scale(k, k); g.lineCap = 'round'; g.lineJoin = 'round';
    g.fillStyle = P.ground; g.fillRect(0, 0, 1200, 1800);
    g.save(); g.beginPath(); g.rect(X0, top, X1 - X0, Y1 - top); g.clip();
    if (rnd() < .5) { g.translate(1200, 0); g.scale(-1, 1); } // half of them face the other way
    painter(g, P, rnd, top, Y1)[scene]();
    g.restore();
    const rule = (y, t) => { g.fillStyle = P.ink; g.fillRect(X0, y - t / 2, X1 - X0, t); };
    g.strokeStyle = P.ink; g.lineWidth = 3.4; g.strokeRect(X0, top, X1 - X0, Y1 - top);
    if (Y1 === 1410) rule(1468, 2.4);
    rule(1646, 2.4); rule(1655, 1.4);
    const img = g.getImageData(0, 0, w, h), d = img.data, src = new Uint32Array(d.buffer.slice(0)), px = new Uint8ClampedArray(src.buffer), T = texture(w, h);
    const x0 = Math.floor(X0 * k) - 2, x1 = Math.ceil(X1 * k) + 2, y0 = Math.floor(top * k) - 2, y1 = Math.ceil(Y1 * k) + 2;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const pic = x > x0 && x < x1 && y > y0 && y < y1, m = pic ? T.grain[i] : T.cloth[i], j = (pic ? i + T.shift[i] : i) * 4, o = i * 4;
      d[o] = px[j] * m; d[o + 1] = px[j + 1] * m; d[o + 2] = px[j + 2] * m;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  // One picture at a time, between frames, and each only once.
  const urls = new Map(), queue = [];
  let busy = false;
  function next() {
    const job = queue.shift(); if (!job) { busy = false; return; }
    busy = true;
    const go = (url) => { urls.set(job.art, url); job.done.forEach((f) => f(url)); setTimeout(next, 0); };
    try { const c = draw(job.art); if (c.toBlob) c.toBlob((b) => { c.width = c.height = 0; go(b ? URL.createObjectURL(b) : ''); }, 'image/jpeg', .9); else go(c.toDataURL('image/jpeg', .9)); } catch (e) { console.error(e); go(''); }
  }
  function artUrl(art, done) {
    if (urls.has(art)) { done(urls.get(art)); return; }
    const had = queue.find((q) => q.art === art); if (had) { had.done.push(done); return; }
    queue.push({ art, done: [done] }); if (!busy) { busy = true; setTimeout(next, 0); }
  }
  class CoverArt extends HTMLElement {
    connectedCallback() {
      if (this.firstChild) return;
      const seen = urls.has(this.dataset.art);
      artUrl(this.dataset.art, (url) => {
        if (!url || this.firstChild) return;
        const i = new Image(); i.alt = ''; i.draggable = false; i.decoding = 'sync'; i.src = url; if (!seen) i.className = 'in'; this.appendChild(i);
      });
    }
  }
  if (root.customElements && !customElements.get('cover-art')) customElements.define('cover-art', CoverArt);
  CS.cover.draw = draw;
})(typeof self !== 'undefined' ? self : this);
