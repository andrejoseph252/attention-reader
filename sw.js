/* Offline support: app shell precached, then stale-while-revalidate for same-origin GETs. Bump VERSION on release. */
const VERSION = 'codeshape-v1';
const SHELL = ['./', 'index.html', 'styles.css', 'js/parser.js', 'js/store.js', 'js/sample.js', 'js/app.js', 'manifest.json', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then((cache) =>
    cache.match(req, { ignoreSearch: req.mode === 'navigate' }).then((hit) => {
      const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; });
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net.catch(() => (req.mode === 'navigate' ? cache.match('index.html') : Response.error()));
    })));
});
