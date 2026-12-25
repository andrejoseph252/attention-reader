/* Opens a PDF on the device with Mozilla's PDF.js (vendor/, Apache 2.0; fetched the first time a PDF is added, then kept
 * offline) and hands its pieces of text to js/pdfbook.js. Pages that are only pictures are read by js/ocr.js. The file
 * never leaves the phone. */
(function () {
  'use strict';
  let lib = null;
  // On the very first visit the offline helper (sw.js) is not in charge yet and would miss these two files.
  const keepOffline = () => { if (window.caches) caches.open('codeshape').then((c) => Promise.all(['vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs', 'vendor/wasm/openjpeg.wasm', 'vendor/wasm/jbig2.wasm'].map((u) => c.match(u).then((hit) => hit || c.add(u))))).catch(() => {}); };
  const load = () => (lib = lib || import('../vendor/pdf.min.mjs').then((m) => { m.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.mjs', document.baseURI).href; keepOffline(); return m; }).catch((e) => { lib = null; throw new Error('the PDF reader could not load, try again online'); }));
  // Text that is there but means nothing: a scan's empty layer, or letters whose codes were never mapped to real ones.
  const COMMON = /^(the|of|and|to|in|a|is|that|it|for|as|was|with|be|by|on|not|he|his|but|are|this|from|or|have|which|de|la|et|le|der|die|und|que|el|il|di)$/i;
  const garbled = (pages) => { const t = pages.slice(0, 60).map((p) => p.items.map((i) => i.s).join(' ')).join(' ').slice(0, 60000), all = t.replace(/\s/g, ''), w = t.match(/\p{L}+/gu) || []; return all.length > 2000 && ((all.match(/\p{L}/gu) || []).length < all.length * 0.55 && w.filter((x) => COMMON.test(x)).length < w.length * 0.04 || /[\uFFFD\uE000-\uF8FF]/.test(t) && (t.match(/[\uFFFD\uE000-\uF8FF]/g) || []).length > all.length * 0.3); };
  // Reading pictures takes a few seconds a page, so what has been read is kept until the book is done: closing the app loses nothing.
  const NOTES = 'codeshape-scan', noteOf = (id, p) => new URL(`scan/${id}/${p}`, document.baseURI).href;
  const forget = () => (window.caches ? caches.delete(NOTES).catch(() => {}) : null);
  async function readScan(doc, pages, need, id, tell) {
    const box = window.caches ? await caches.open(NOTES).catch(() => null) : null; let done = 0;
    if (box) await box.keys().then((ks) => Promise.all(ks.filter((k) => !k.url.includes(`/scan/${id}/`)).map((k) => box.delete(k)))).catch(() => {});
    const left = []; for (const p of need) { const hit = box && await box.match(noteOf(id, p)).catch(() => null); if (hit) { pages[p].items = await hit.json(); done++; } else left.push(p); }
    const say = () => tell && tell(done, need.length); say(); if (!left.length) return;
    const n = Math.min(left.length, 3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)), R = await window.CS.ocr.reader(n); let lock = null, next = 0;
    const awake = () => { if (navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').then((l) => { lock = l; }).catch(() => {}); }; awake(); document.addEventListener('visibilitychange', awake);
    const lane = async () => {
      const c = document.createElement('canvas');
      while (next < left.length) {
        const p = left[next++], pg = await doc.getPage(p + 1), v1 = pg.getViewport({ scale: 1 }), k = Math.min(300 / 72, Math.max(1, 1750 / Math.min(v1.width, v1.height) * (v1.width > v1.height ? 1.1 : 1))), v = pg.getViewport({ scale: k });
        c.width = Math.round(v.width); c.height = Math.round(v.height); const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        await pg.render({ canvasContext: g, viewport: v }).promise; pg.cleanup();
        const items = await R.read(c, k, v1.height); pages[p].w = v1.width; pages[p].h = v1.height; pages[p].items = items;
        if (box) await box.put(noteOf(id, p), new Response(JSON.stringify(items))).catch(() => {}); done++; say();
      }
      c.width = c.height = 0;
    };
    try { await Promise.all(Array.from({ length: n }, lane)); } finally { document.removeEventListener('visibilitychange', awake); if (lock) lock.release().catch(() => {}); R.close(); }
  }
  // tell(done, page, of): 0 to 1; page and of only while pictures are being read. Resolves { info, outline, pages, scan }.
  async function open(file, tell) {
    const m = await load(), bytes = new Uint8Array(await file.arrayBuffer()), id = bytes.length + '-' + [0.1, 0.3, 0.5, 0.7, 0.9].map((q) => bytes[bytes.length * q | 0]).join('-'), task = m.getDocument({ data: bytes, wasmUrl: new URL('vendor/wasm/', document.baseURI).href, verbosity: 0, disableFontFace: true, fontExtraProperties: true });
    try {
      let doc; try { doc = await task.promise; } catch (e) { throw new Error(e && e.name === 'PasswordException' ? 'this PDF is locked with a password' : 'this PDF could not be read'); }
      const names = {}, pages = [];
      for (let p = 1; p <= doc.numPages; p++) {
        const pg = await doc.getPage(p), [x0, y0, x1, y1] = pg.view, items = (await pg.getTextContent()).items.filter((i) => i.str && !(Math.abs(i.transform[1]) > 0.1 * Math.abs(i.transform[0])));
        // a font's real name (is it bold?) is known only once its page has been worked through
        if (items.some((i) => !(i.fontName in names))) { try { await pg.getOperatorList(); } catch { /* text is enough */ } for (const i of items) if (!(i.fontName in names)) { try { names[i.fontName] = pg.commonObjs.get(i.fontName).name || ''; } catch { names[i.fontName] = ''; } } }
        pages.push({ w: x1 - x0, h: y1 - y0, items: items.map((i) => ({ s: i.str, x: i.transform[4] - x0, y: i.transform[5] - y0, h: i.height || Math.hypot(i.transform[2], i.transform[3]), w: i.width, f: names[i.fontName] })) });
        pg.cleanup(); if (tell) tell(p / doc.numPages);
      }
      const chars = pages.reduce((n, p) => n + p.items.reduce((a, i) => a + i.s.trim().length, 0), 0);
      const bad = garbled(pages), need = pages.map((p, i) => (bad || p.items.reduce((a, i2) => a + i2.s.trim().length, 0) < 40 ? i : -1)).filter((i) => i >= 0), scan = bad || chars < pages.length * 40 || need.length > pages.length * 0.3 && need.length > 5;
      if (scan) {
        await readScan(doc, pages, need, id, tell && ((d, n) => tell(d / n, d, n))); window.CS.ocr.settle(need.map((i) => pages[i]));
        if (pages.reduce((n, p) => n + p.items.reduce((a, i) => a + i.s.length, 0), 0) < pages.length * 20) throw new Error('no text could be read on these pages');
      }
      return { info: (await doc.getMetadata().catch(() => ({}))).info || {}, outline: await doc.getOutline().catch(() => null), pages, scan };
    } finally { task.destroy(); }
  }
  (window.CS = window.CS || {}).pdfread = { open, forget };
})();
