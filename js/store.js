/* Persistence: books in IndexedDB (falls back to localStorage), small settings/positions/pins in localStorage. */
(function (root) {
  'use strict';
  const CS = (root.CS = root.CS || {});

  const kv = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} },
  };

  let dbp = null;
  function db() {
    if (!dbp) dbp = new Promise((res, rej) => {
      if (!root.indexedDB) return rej(new Error('IndexedDB unavailable'));
      const r = indexedDB.open('codeshape', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('books', { keyPath: 'id' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('IndexedDB blocked'));
    });
    return dbp;
  }
  function run(mode, fn) {
    return db().then((d) => new Promise((res, rej) => {
      const t = d.transaction('books', mode);
      const req = fn(t.objectStore('books'));
      t.oncomplete = () => res(req ? req.result : undefined);
      t.onerror = t.onabort = () => rej(t.error);
    }));
  }

  // localStorage fallback (private browsing, file://, very old Safari)
  const LS = 'cs:books';
  const lsAll = () => kv.get(LS, []);
  const fallback = {
    all: () => Promise.resolve(lsAll()),
    get: (id) => Promise.resolve(lsAll().find((b) => b.id === id)),
    putAll: (list) => { const ids = new Set(list.map((b) => b.id)); try { localStorage.setItem(LS, JSON.stringify(lsAll().filter((x) => !ids.has(x.id)).concat(list))); return Promise.resolve(); } catch (e) { return Promise.reject(e); } },
    put: (b) => { const a = lsAll().filter((x) => x.id !== b.id); a.push(b); kv.set(LS, a); return Promise.resolve(); },
    del: (id) => { kv.set(LS, lsAll().filter((x) => x.id !== id)); return Promise.resolve(); },
  };

  const idb = {
    all: () => run('readonly', (s) => s.getAll()),
    get: (id) => run('readonly', (s) => s.get(id)),
    put: (b) => run('readwrite', (s) => s.put(b)),
    putAll: (list) => run('readwrite', (s) => { list.forEach((b) => s.put(b)); }), // one transaction: all of them, or none
    del: (id) => run('readwrite', (s) => s.delete(id)),
  };

  let backend = null;
  function pick() {
    if (!backend) backend = idb.all().then(() => ({ api: idb, persistent: true }), () => ({ api: fallback, persistent: false }));
    return backend;
  }

  CS.kv = kv;
  // Collections (a named group of articles: { id: 'col:…', kind: 'col', title, cover?, added }) live in the same store
  // as the books; an article points at its collection with `col`. books.all() returns books and articles only.
  const isCol = (x) => !!x && x.kind === 'col';
  CS.cols = { all: () => pick().then((b) => b.api.all()).then((a) => a.filter(isCol)) };
  CS.books = {
    all: () => pick().then((b) => b.api.all()).then((a) => a.filter((x) => !isCol(x))),
    get: (id) => pick().then((b) => b.api.get(id)),
    put: (x) => pick().then((b) => b.api.put(x)),
    del: (id) => pick().then((b) => b.api.del(id)),
    // Every record, collections included (for the backup).
    raw: () => pick().then((b) => b.api.all()),
    putAll: (list) => pick().then((b) => b.api.putAll(list)),
    usingIndexedDB: () => pick().then((b) => b.persistent),
  };
  CS.hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return 'b' + (h >>> 0).toString(36) + s.length.toString(36); };
})(typeof self !== 'undefined' ? self : this);
