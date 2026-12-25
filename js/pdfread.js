/* Opens a PDF on the device with Mozilla's PDF.js (vendor/, Apache 2.0; fetched the first time a PDF is added, then kept
 * offline) and hands its pieces of text to js/pdfbook.js. The file never leaves the phone. */
(function () {
  'use strict';
  let lib = null;
  // On the very first visit the offline helper (sw.js) is not in charge yet and would miss these two files.
  const keepOffline = () => { if (window.caches) caches.open('codeshape').then((c) => Promise.all(['vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs'].map((u) => c.match(u).then((hit) => hit || c.add(u))))).catch(() => {}); };
  const load = () => (lib = lib || import('../vendor/pdf.min.mjs').then((m) => { m.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.mjs', document.baseURI).href; keepOffline(); return m; }).catch((e) => { lib = null; throw new Error('the PDF reader could not load, try again online'); }));
  // tell(done): 0 to 1. Resolves { info, outline, pages }.
  async function open(file, tell) {
    const m = await load(), task = m.getDocument({ data: new Uint8Array(await file.arrayBuffer()), verbosity: 0, disableFontFace: true, fontExtraProperties: true });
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
      if (chars < pages.length * 40) throw new Error('this PDF is a scan: pictures of pages, with no text in them');
      return { info: (await doc.getMetadata().catch(() => ({}))).info || {}, outline: await doc.getOutline().catch(() => null), pages };
    } finally { task.destroy(); }
  }
  (window.CS = window.CS || {}).pdfread = { open };
})();
