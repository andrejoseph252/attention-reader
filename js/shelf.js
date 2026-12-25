/* The finished shelf in the Library: what a book's spine looks like and how spines are packed onto shelves.
 * Pure functions, no DOM: tested in Node (test/shelf.test.js). app.js hands over the pixels of a small copy of a cover
 * and draws what comes back.
 *
 *   a tone: { g: spine colour, ink: title colour, x, y: where on the cover the strip of art is centred (0..1) }
 */
(function (root) {
  'use strict';
  const CS = (root.CS = root.CS || {});

  const hex = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  // Generated covers (styles.css .cv-*): spine and title colour of each recipe.
  const RECIPE = { amber: ['#7a2606', '#fff3e6'], orb: ['#dfe5f2', '#0b1430'], rings: ['#f1e9da', '#b5340f'], lilac: ['#6d4ce8', '#ffffff'], moss: ['#123527', '#e9f5ec'], cloud: ['#5c7199', '#ffffff'], mono: ['#191919', '#f3f1ec'] };

  // The commonest colours in the pixels: { c: average, n: weight }, the largest first.
  function groups(px, w, h, weight) {
    const bins = new Map();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, k = weight(x, y); if (!k) continue;
      const key = (px[i] >> 5) * 64 + (px[i + 1] >> 5) * 8 + (px[i + 2] >> 5);
      const b = bins.get(key) || bins.set(key, { s: [0, 0, 0], n: 0 }).get(key);
      for (let j = 0; j < 3; j++) b.s[j] += px[i + j] * k;
      b.n += k;
    }
    return [...bins.values()].map((b) => ({ c: b.s.map((v) => v / b.n), n: b.n })).sort((a, b) => b.n - a.n);
  }

  // The same picture, k times smaller (each pixel the average of k x k).
  function shrink(px, w, h, k) {
    const W = Math.floor(w / k), H = Math.floor(h / k), out = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let j = 0; j < 4; j++) {
      let v = 0;
      for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) v += px[((y * k + b) * w + x * k + a) * 4 + j];
      out[(y * W + x) * 4 + j] = v / (k * k);
    }
    return [out, W, H];
  }

  /* From the RGBA pixels of a small copy of the cover (about 144 x 216, so the title's letters keep their colour):
     - the spine is the cover's ground: the commonest colour, the border counting more, averaged over its near shades;
     - the title is the colour the cover's own title uses (the commonest contrasting one near the top), else black or
       white, whichever reads better;
     - the strip shows the busiest, most colourful spot around the middle of the cover. */
  function tone(big, bw, bh) {
    const [px, w, h] = bw > 72 ? shrink(big, bw, bh, Math.floor(bw / 48)) : [big, bw, bh];
    const edge = (x, y) => (x < w * 0.12 || x >= w * 0.88 || y < h * 0.08 || y >= h * 0.92 ? 4 : 1);
    const top = groups(px, w, h, edge)[0].c;
    let s = [0, 0, 0], n = 0;
    for (let i = 0; i < w * h * 4; i += 4) { const c = [px[i], px[i + 1], px[i + 2]]; if (dist(c, top) < 44) { s = s.map((v, j) => v + c[j]); n++; } }
    const g = n ? s.map((v) => v / n) : top;

    const inks = groups(big, bw, bh, (x, y) => (y < bh * 0.24 && y > bh * 0.03 ? 1 : 0)).filter((a) => a.n >= bw * bh * 0.004 && contrast(a.c, g) >= 2.6);
    const ink = inks[0];
    const plain = contrast([255, 255, 255], g) >= contrast([17, 17, 17], g) ? '#ffffff' : '#111111';

    let best = -1, at = [0.5, 0.45];
    const sw = Math.max(2, Math.round(w * 0.3)), sh = Math.max(2, Math.round(h * 0.21));
    const cost = new Float32Array(w * h);
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const i = (y * w + x) * 4, c = [px[i], px[i + 1], px[i + 2]];
      const step = (j) => dist(c, [px[j], px[j + 1], px[j + 2]]);
      cost[y * w + x] = Math.min(120, dist(c, g)) * 0.5 + Math.min(120, step(i + 4)) + Math.min(120, step(i + w * 4));
    }
    for (let y = Math.round(h * 0.26); y + sh <= h * 0.8; y++) for (let x = Math.round(w * 0.1); x + sw <= w * 0.9; x++) {
      let v = 0;
      for (let b = y; b < y + sh; b++) for (let a = x; a < x + sw; a++) v += cost[b * w + a];
      const cx = (x + sw / 2) / w, cy = (y + sh / 2) / h;
      v *= 1 - 0.9 * Math.abs(cx - 0.5) - 0.7 * Math.abs(cy - 0.5);
      if (v > best) { best = v; at = [cx, cy]; }
    }
    return { g: hex(g), ink: ink ? hex(ink.c) : plain, x: +at[0].toFixed(3), y: +at[1].toFixed(3) };
  }

  // Where a colour comes in the "by color" order: round the wheel from pink, then the greys from light to dark.
  function order(h) {
    const [r, g, b] = rgb(h), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
    if (d < 28 || (lo > 205 && d < 40)) return 1000 - (hi + lo) / 2;
    const hue = 60 * (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4);
    return (hue - 325 + 360) % 360;
  }

  // A spine is as wide as the book is long, and a little taller or shorter than its neighbours (always the same).
  const width = (words) => Math.round(Math.max(40, Math.min(64, 35 + 1.9 * Math.sqrt(Math.max(0, words || 0) / 1000))));
  const HEIGHTS = [238, 232, 242, 246, 228, 240, 234, 244, 230];
  const height = (title) => { let n = 0; for (const c of String(title || '')) n += c.charCodeAt(0); return HEIGHTS[n % HEIGHTS.length]; };
  // The title without its subtitle: "Walden; or, Life in the Woods" is "Walden" on the spine.
  function spineTitle(t) {
    t = String(t || '').trim() || 'Untitled';
    const m = /^(.{3,}?)(?:\s*[:;]\s+|\s+[–—-]\s+|\s+\()/.exec(t);
    return m && t.length > 22 ? m[1] : t;
  }
  // Two lines as even as they come, or null for a single word. size(text) gives a line's length.
  function halves(t, size) {
    const w = t.split(/\s+/); let best = null, len = Infinity;
    for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), n = Math.max(size(a), size(b)); if (n < len) { len = n; best = [a, b]; } }
    return best;
  }
  /* The largest type that fits a spine: one line if it stays readable, else two on a slightly wider spine.
     size(text): its length at 1px type. room: the length of the title area. */
  function fit(t, w, room, size) {
    const one = Math.min(18, (w - 12) * 0.62, room / size(t));
    if (one >= 11.5) return { lines: [t], fs: one, w };
    const two = halves(t, size); if (!two) return { lines: [t], fs: Math.max(9, one), w };
    const fs = Math.min(14, room / Math.max(size(two[0]), size(two[1])));
    return fs > one ? { lines: two, fs: Math.max(9.5, fs), w: Math.max(w, 48) } : { lines: [t], fs: Math.max(9, one), w };
  }

  // Finished books, the latest first, as shelves: a new shelf for each year and whenever one is full.
  // list: [{ at, w, ... }] -> [{ year, n (books that year, on its first shelf only), items }]
  function pack(list, room, gap) {
    const out = [];
    let year = null, used = 0;
    for (const x of list.slice().sort((a, b) => b.at - a.at)) {
      const y = new Date(x.at).getFullYear();
      if (y !== year || used + gap + x.w > room) {
        out.push({ year: y, n: y !== year ? list.filter((o) => new Date(o.at).getFullYear() === y).length : 0, items: [] });
        year = y; used = -gap;
      }
      out[out.length - 1].items.push(x); used += gap + x.w;
      out[out.length - 1].used = used;
    }
    return out;
  }

  CS.shelf = { tone, order, width, height, spineTitle, fit, pack, contrast: (a, b) => contrast(rgb(a), rgb(b)), RECIPE };
  if (typeof module !== 'undefined' && module.exports) module.exports = CS.shelf;
})(typeof self !== 'undefined' ? self : this);
