/* One backup file with everything the app keeps: books, covers and collections (the records), and every small saved
 * value (places, highlights and notes, reviews, reading time, settings: the cs: keys, as the exact strings stored).
 * Pure functions, no DOM: tested in Node (test/backup.test.js). read() checks a file before anything is touched.
 */
(function (root) {
  'use strict';
  const CS = (root.CS = root.CS || {});
  const FORMAT = 'codeshape-backup', VERSION = 1;
  const SKIP = new Set(['cs:books', 'cs:flow', 'cs:backup', 'cs:tones']); // the no-IndexedDB copy of the records; a removed feature; when the last backup was made; spine colours, worked out from the covers
  const okId = (v) => typeof v === 'string' && /^[\w:.-]{1,80}$/.test(v);
  const okKey = (k) => /^cs:[\w:.-]{1,120}$/.test(k) && !SKIP.has(k);
  const COVER = /^data:image\/[\w.+-]+;base64,[A-Za-z0-9+/=]+$/;
  // Values kept per book, which a restored book replaces as a set.
  const PER_BOOK = ['pos', 'place', 'hl', 'pins', 'pins-old', 'opened', 'review', 'started', 'time'];

  function pack(records, values, at) {
    const kv = {};
    for (const k of Object.keys(values)) if (okKey(k)) kv[k] = values[k];
    return JSON.stringify({ format: FORMAT, version: VERSION, at, records, kv });
  }

  // Ids, covers and counts go into the page as they are, so they must look like what the app itself writes.
  function record(r) {
    if (!r || typeof r !== 'object' || !okId(r.id) || typeof r.title !== 'string') return null;
    const col = r.kind === 'col';
    if (col ? !/^col:/.test(r.id) : typeof r.md !== 'string') return null;
    const out = Object.assign({}, r);
    if (out.cover != null && !(typeof out.cover === 'string' && COVER.test(out.cover))) delete out.cover;
    if (out.col != null && !okId(out.col)) delete out.col;
    for (const k of ['chapters', 'words', 'clauses', 'added']) if (out[k] != null && !Number.isFinite(out[k])) delete out[k];
    return out;
  }
  function read(text) {
    let d;
    try { d = JSON.parse(text); } catch { throw new Error('That file is not a Codeshape backup, or it is incomplete'); }
    if (!d || d.format !== FORMAT || !Array.isArray(d.records) || !d.kv || typeof d.kv !== 'object') throw new Error('That file is not a Codeshape backup');
    if (!(d.version <= VERSION)) throw new Error('That backup is from a newer version. Get the latest version first');
    const records = d.records.map(record).filter(Boolean), kv = {};
    let notes = 0;
    for (const k of Object.keys(d.kv)) {
      if (!okKey(k) || typeof d.kv[k] !== 'string') continue;
      let v; try { v = JSON.parse(d.kv[k]); } catch { continue; }
      if (/^cs:hl:/.test(k)) {
        if (!Array.isArray(v)) continue;
        const good = v.filter((a) => a && okId(a.id)); notes += good.length;
        kv[k] = good.length === v.length ? d.kv[k] : JSON.stringify(good); continue;
      }
      kv[k] = d.kv[k];
    }
    const cols = records.filter((r) => r.kind === 'col').length;
    return { at: Number.isFinite(d.at) ? d.at : null, records, kv, count: { books: records.length - cols, cols, notes, lost: d.records.length - records.length } };
  }
  // Stored keys to clear first: everything kept for a book that the backup brings back.
  const stale = (data, keys) => {
    const ids = new Set(data.records.map((r) => r.id));
    return keys.filter((k) => { const m = /^cs:([a-z-]+):(.+)$/.exec(k); return !!m && PER_BOOK.includes(m[1]) && ids.has(m[2]); });
  };

  CS.backup = { pack, read, stale, okKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = CS.backup;
})(typeof self !== 'undefined' ? self : this);
