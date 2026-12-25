/* Reads the text off pictures of pages, on the device: Tesseract (vendor/ocr, Apache 2.0, 7 MB, fetched the first time a
 * scanned PDF is added, then kept offline). Pages go in as canvases, pieces of text come out as js/pdfbook.js wants them.
 *   even(grey, w, h)      even light, straight lines, black on white; pure
 *   lines(blocks, k, H, thick)   Tesseract's answer -> [{ s, x, y, h, w }] in points, a piece for each word; pure
 *   settle(pages)         letter sizes that differ only by the reading of them become one; pure
 *   reader(n)             n workers -> { read(canvas, k, H), close() } */
(function (root) {
  'use strict';
  const FILES = ['tesseract.min.js', 'worker.min.js', 'tesseract-core-simd-lstm.wasm.js', 'eng.traineddata.gz'].map((f) => 'vendor/ocr/' + f);

  /* A photographed page is darker on one side and leans. Dividing by the paper's own brightness evens the light; the lean is
   * the one that gives the sharpest rows of text. */
  function even(g, w, h) {
    const S = 8, sw = Math.ceil(w / S), sh = Math.ceil(h / S), sm = new Float32Array(sw * sh), n = new Uint16Array(sw * sh);
    for (let y = 0; y < h; y++) { const r = (y / S | 0) * sw; for (let x = 0, i = y * w; x < w; x++, i++) { const k = r + (x / S | 0); sm[k] += g[i]; n[k]++; } }
    for (let k = 0; k < sm.length; k++) sm[k] /= n[k];
    const pass = (a, W, H, dx, R, f) => { const o = new Float32Array(a.length); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) o[y * W + x] = f(a, W, H, x, y, dx, R); return o; };
    const max = (a, W, H, x, y, dx, R) => { let m = 0; for (let q = -R; q <= R; q++) { const X = dx ? x + q : x, Y = dx ? y : y + q; if (X >= 0 && Y >= 0 && X < W && Y < H) m = Math.max(m, a[Y * W + X]); } return m; };
    const avg = (a, W, H, x, y, dx, R) => { let m = 0, c = 0; for (let q = -R; q <= R; q++) { const X = Math.min(W - 1, Math.max(0, dx ? x + q : x)), Y = Math.min(H - 1, Math.max(0, dx ? y : y + q)); m += a[Y * W + X]; c++; } return m / c; };
    let bg = pass(pass(sm, sw, sh, true, 3, max), sw, sh, false, 3, max); for (let k = 0; k < 2; k++) bg = pass(pass(bg, sw, sh, true, 6, avg), sw, sh, false, 6, avg);
    const a = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const fy = Math.min(sh - 1, Math.max(0, (y + 0.5) / S - 0.5)), y0 = fy | 0, y1 = Math.min(sh - 1, y0 + 1), v = fy - y0;
      for (let x = 0; x < w; x++) { const fx = Math.min(sw - 1, Math.max(0, (x + 0.5) / S - 0.5)), x0 = fx | 0, x1 = Math.min(sw - 1, x0 + 1), u = fx - x0, b = (bg[y0 * sw + x0] * (1 - u) + bg[y0 * sw + x1] * u) * (1 - v) + (bg[y1 * sw + x0] * (1 - u) + bg[y1 * sw + x1] * u) * v; a[y * w + x] = Math.min(255, g[y * w + x] / Math.max(20, b) * 255); }
    }
    // paper grain would be taken for hundreds of specks: a light blur, each point with its neighbours
    const line = new Float32Array(Math.max(w, h)); for (let y = 0; y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) line[x] = a[o + x]; for (let x = 1; x < w - 1; x++) a[o + x] = line[x] * 0.5 + (line[x - 1] + line[x + 1]) * 0.25; }
    let up = a.slice(0, w); for (let y = 1; y < h - 1; y++) { const o = y * w, was = a.slice(o, o + w); for (let x = 0; x < w; x++) a[o + x] = was[x] * 0.5 + (up[x] + a[o + w + x]) * 0.25; up = was; }
    // the lean, looked for on a smaller copy
    const D = 3, dw = w / D | 0, dh = h / D | 0, ink = []; for (let y = 1; y < dh - 1; y++) for (let x = 1; x < dw - 1; x++) { const i = y * D * w + x * D, m = 255 - (a[i] + a[i + 1] + a[i + w] + a[i + w + 1]) / 4; if (m > 90) ink.push(x - dw / 2, y); }
    let lean = 0, top = -1; const row = new Float32Array(dh + 200), score = (deg) => { row.fill(0); const t = Math.tan(deg * Math.PI / 180); for (let i = 0; i < ink.length; i += 2) { const y = Math.round(ink[i + 1] - ink[i] * t) + 100; if (y >= 0 && y < row.length) row[y]++; } let s = 0; for (let y = 1; y < row.length; y++) s += (row[y] - row[y - 1]) ** 2; return s; };
    if (ink.length > 600) { for (let d = -3; d <= 3.01; d += 0.25) { const s = score(d); if (s > top * 1.0001) { top = s; lean = d; } } const at = lean; for (const d of [at - 0.12, at + 0.12]) { const s = score(d); if (s > top) { top = s; lean = d; } } if (score(0) > top * 0.97) lean = 0; }
    // black and white points from the page itself
    const hist = new Uint32Array(256); for (let i = 0; i < a.length; i += 3) hist[a[i] | 0]++; let lo = 0, c = 0; const all = Math.ceil(a.length / 3); while (lo < 110 && (c += hist[lo]) < all * 0.002) lo++;
    const out = new Uint8ClampedArray(w * h), t = Math.tan(lean * Math.PI / 180), f = 255 / Math.max(40, 235 - lo);
    // a small lean is straightened by sliding: columns down, rows along
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v; if (!lean) v = a[y * w + x]; else { const X = x - (y - h / 2) * t, Y = y + (x - w / 2) * t, x0 = Math.floor(X), y0 = Math.floor(Y); if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) v = 255; else { const u = X - x0, q = Y - y0, i = y0 * w + x0; v = (a[i] * (1 - u) + a[i + 1] * u) * (1 - q) + (a[i + w] * (1 - u) + a[i + w + 1] * u) * q; } } out[y * w + x] = (v - lo) * f; }
    return { grey: out, lean };
  }

  // How thick the strokes in a box are, against the height of its letters: this is how bold print is known.
  const thickness = (g, w) => (b) => { let ink = 0, runs = 0; for (let y = b.y0; y < b.y1; y++) { let on = false; for (let x = b.x0, i = y * w + b.x0; x < b.x1; x++, i++) { const d = g[i] < 128; if (d) { ink++; if (!on) runs++; } on = d; } } return runs > 20 ? ink / runs / (b.y1 - b.y0) : 0; };
  // k: pixels to a point. A piece for each word, so that columns are found the same way as in any PDF (js/pdfbook.js); a word
  // knows its line (l) and how wide the line's letters are (cw). Specks read as letters are dropped.
  function lines(blocks, k, H, thick) {
    const out = []; let n = 0;
    for (const b of blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
      const ws = (l.words || []).filter((w) => w.text.trim() && !(w.confidence < 35 && !/[\p{L}\d]{3}/u.test(w.text))); if (!ws.length) continue;
      const len = ws.reduce((a, w) => a + w.text.length, 0), sure = ws.reduce((a, w) => a + w.confidence * w.text.length, 0) / len; if (sure < 40) continue;
      const r = l.rowAttributes || l.row_attributes || {}, tall = (r.rowHeight || r.row_height || (l.bbox.y1 - l.bbox.y0)) / k, base = l.baseline || { x0: l.bbox.x0, y0: l.bbox.y1, x1: l.bbox.x1, y1: l.bbox.y1 };
      const cw = ws.reduce((a, w) => a + w.bbox.x1 - w.bbox.x0, 0) / len / k, st = thick ? ws.map((w) => thick(w.bbox)).filter(Boolean).sort((a, c) => a - c) : [], b0 = st.length ? st[st.length >> 1] : 0; n++;
      ws.forEach((w, i) => {
        const x0 = w.bbox.x0, mid = (x0 + w.bbox.x1) / 2, y = base.x1 > base.x0 ? base.y0 + (base.y1 - base.y0) * (mid - base.x0) / (base.x1 - base.x0) : base.y0, nx = ws[i + 1], x1 = nx ? Math.max(x0 + 1, Math.min(w.bbox.x1, nx.bbox.x0 - 0.22 * tall * k)) : w.bbox.x1;
        out.push({ s: w.text, x: x0 / k, y: H - y / k, h: tall, w: (x1 - x0) / k, f: 'scan', l: n, cw, b: b0 });
      });
    }
    return out;
  }
  const middle = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1] || 0;
  function settle(pages) {
    const n = new Map(), all = pages.flatMap((p) => p.items); all.forEach((i) => { const h = Math.round(i.h * 4) / 4; n.set(h, (n.get(h) || 0) + i.s.length); });
    // the usual size: the quarter point with most letters around it
    let usual = 0, most = 0; for (const h of n.keys()) { let s = 0; for (const [q, c] of n) if (Math.abs(q - h) <= h * 0.08) s += c; if (s > most) { most = s; usual = h; } }
    const body = all.filter((i) => Math.abs(i.h - usual) <= usual * 0.08), wide = middle(body.map((i) => i.cw)), dark = middle(body.map((i) => i.b).filter(Boolean));
    const chars = new Map(); pages.forEach((p, q) => p.items.forEach((i) => { i.l = q + '|' + i.l; chars.set(i.l, (chars.get(i.l) || 0) + i.s.length); }));
    all.forEach((i) => {
      // a curled page makes a line look taller than it is, but not wider: larger print is both
      let r = i.h / usual; const c = i.cw / wide * (i.s === i.s.toUpperCase() ? 0.8 : 1); if (r > 1) r = Math.max(1, Math.min(r, c * 1.04)); else r = Math.min(1, Math.max(r, c * 0.9));
      if (dark && i.b > dark * 1.42 && chars.get(i.l) > 7) i.f = 'scan-Bold';
      i.h = r > 0.86 && r < 1.16 ? usual : r > 0.7 && r <= 0.86 ? usual * 0.8 : Math.round(r * 5) / 5 * usual; delete i.cw; delete i.b; delete i.l;
    });
    return pages;
  }

  let script = null;
  const load = () => (script = script || new Promise((ok, no) => { const s = document.createElement('script'); s.src = FILES[0]; s.onload = ok; s.onerror = () => { script = null; no(new Error('the page reader could not load, try again online')); }; document.head.appendChild(s); }));
  const keepOffline = () => { if (root.caches) caches.open('codeshape').then((c) => Promise.all(FILES.map((u) => c.match(u).then((hit) => hit || c.add(u))))).catch(() => {}); };
  async function reader(n) {
    await load(); keepOffline(); const at = (f) => new URL('vendor/ocr/' + f, document.baseURI).href, make = () => root.Tesseract.createWorker('eng', 1, { workerPath: at('worker.min.js'), corePath: at('tesseract-core-simd-lstm.wasm.js'), langPath: at('').replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none', gzip: true });
    let list; try { list = [await make()]; } catch { throw new Error('the page reader could not load, try again online'); }
    for (let i = 1; i < n; i++) list.push(await make());
    const free = list.slice(), wait = [], take = () => (free.length ? Promise.resolve(free.pop()) : new Promise((ok) => wait.push(ok))), give = (w) => { const q = wait.shift(); if (q) q(w); else free.push(w); };
    return {
      size: n,
      async read(canvas, k, H) {
        const w = canvas.width, h = canvas.height, g = canvas.getContext('2d', { willReadFrequently: true }), d = g.getImageData(0, 0, w, h), grey = new Uint8ClampedArray(w * h);
        for (let i = 0, j = 0; i < grey.length; i++, j += 4) grey[i] = (d.data[j] * 77 + d.data[j + 1] * 150 + d.data[j + 2] * 29) >> 8;
        const e = even(grey, w, h).grey; for (let i = 0, j = 0; i < e.length; i++, j += 4) d.data[j] = d.data[j + 1] = d.data[j + 2] = e[i]; g.putImageData(d, 0, 0);
        // a page it cannot get through (a photo of leaves, say) is left out rather than waited for
        let t = await take(), clock; const late = new Promise((ok) => { clock = setTimeout(ok, 45000); });
        try {
          const r = await Promise.race([t.recognize(canvas, {}, { blocks: true, text: false }), late]); if (r) return lines(r.data.blocks, k, H, thickness(e, w));
          list.splice(list.indexOf(t), 1); t.terminate(); t = await make(); list.push(t); return [];
        } finally { clearTimeout(clock); give(t); }
      },
      close: () => Promise.all(list.map((w) => w.terminate())),
    };
  }
  const api = { even, lines, settle, reader };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else (root.CS = root.CS || {}).ocr = api;
})(typeof self !== 'undefined' ? self : this);
