/* The finished shelf in the Library: what a book's spine looks like and how spines are packed onto shelves.
 * Pure functions, no DOM: tested in Node (test/shelf.test.js). app.js hands over the pixels of a small copy of a cover
 * and draws what comes back.
 *
 *   a tone: { g: spine colour, ink: title colour, x: where across the cover the panel of art is centred (0..1) }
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

  // The part of the cover seen in a spine's panel: its size, and how far down its middle is (0..1 of the cover).
  const PANEL = { w: 0.27, h: 0.54, y: 0.505 };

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
     - the panel shows the tall slice of the picture that stands out most. */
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

    // How much each column stands out from the rest of its rows; the slice with the most wins, the middle preferred.
    const col = new Float32Array(w), x0 = Math.round(w * 0.1), x1 = Math.round(w * 0.9), pw = w * PANEL.w;
    for (let y = Math.round(h * (PANEL.y - PANEL.h / 2)); y < h * (PANEL.y + PANEL.h / 2); y++) {
      const at = (x) => { const i = (y * w + x) * 4; return [px[i], px[i + 1], px[i + 2]]; }, mean = [0, 0, 0];
      for (let x = x0; x < x1; x++) at(x).forEach((v, j) => { mean[j] += v / (x1 - x0); });
      for (let x = x0; x < x1; x++) col[x] += dist(at(x), mean);
    }
    let best = -1, at = 0.5;
    for (let x = x0; x + pw <= x1; x += 0.5) {
      let v = 0; for (let a = Math.round(x); a < x + pw; a++) v += col[a];
      const cx = (x + pw / 2) / w; v *= 1 - 1.4 * Math.abs(cx - 0.5);
      if (v > best) { best = v; at = cx; }
    }
    return { g: hex(g), ink: ink ? hex(ink.c) : plain, x: +at.toFixed(3) };
  }

  // Where a colour comes in the "by color" order: round the wheel from pink, then the greys from light to dark.
  function order(h) {
    const [r, g, b] = rgb(h), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
    if (d < 28 || (lo > 205 && d < 40)) return 1000 - (hi + lo) / 2;
    const hue = 60 * (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4);
    return (hue - 325 + 360) % 360;
  }

  // A spine is as wide as the book is long, and a little taller or shorter than its neighbours (always the same).
  const width = (words) => Math.round(Math.max(46, Math.min(58, 38 + 1.5 * Math.sqrt(Math.max(0, words || 0) / 1000))));
  const HEIGHTS = [250, 244, 254, 258, 242, 252, 246, 256, 244];
  const height = (title) => { let n = 0; for (const c of String(title || '')) n += c.charCodeAt(0); return HEIGHTS[n % HEIGHTS.length]; };
  // The title without its subtitle: "Walden; or, Life in the Woods" is "Walden" on the spine. An article before one
  // long word goes too ("The Metamorphosis"), or it would take a line of its own.
  function spineTitle(t) {
    t = String(t || '').trim() || 'Untitled';
    const m = /^(.{3,}?)(?:\s*[:;]\s+|\s+[–—-]\s+|\s+\()/.exec(t);
    return (m && t.length > 22 ? m[1] : t).replace(/^(?:The|An?)\s+(?=\S{10,}$)/i, '');
  }
  // The words on n lines, as even as they come (size(text): its length), or null when there are too few words.
  function split(t, n, size) {
    const w = t.split(/\s+/); if (w.length < n) return null;
    if (n === 1) return [w.join(' ')];
    let best = null, len = Infinity;
    for (let i = 1; i <= w.length - n + 1; i++) {
      const a = w.slice(0, i).join(' '), rest = split(w.slice(i).join(' '), n - 1, size), l = Math.max(size(a), ...rest.map(size));
      if (l < len) { len = l; best = [a, ...rest]; }
    }
    return best;
  }
  /* The title on a spine: one line if that stays easy to read, else the two or three lines that allow the largest type.
     size(text): its length at 1px type. w: the spine's width. room: the length of the title area. */
  function fit(t, w, room, size) {
    let best = null;
    for (let n = 1; n <= 3; n++) {
      const lines = split(t, n, size); if (!lines) break;
      const fs = Math.min(18, n === 1 ? (w - 12) * 0.5 : (w - 12) / (n * 1.1), room / Math.max(...lines.map(size)));
      if (!best || fs > best.fs + 0.5) best = { lines, fs };
      if (best.fs >= 13) break;
    }
    return best;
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

  CS.shelf = { PANEL, tone, order, width, height, spineTitle, fit, pack, contrast: (a, b) => contrast(rgb(a), rgb(b)), RECIPE };
  if (typeof module !== 'undefined' && module.exports) module.exports = CS.shelf;
})(typeof self !== 'undefined' ? self : this);
