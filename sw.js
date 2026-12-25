/* Offline support, network-first.
 * Every request goes to the network first (revalidating past the browser's HTTP cache), so a normal
 * refresh always shows the latest deploy. The cached copy is used only when offline or when the
 * network is very slow. No version bump is needed for updates to appear. */
const CACHE = 'codeshape';
const SHELL = ['./', 'index.html', 'styles.css', 'js/parser.js', 'js/store.js', 'js/sample.js', 'js/review.js', 'js/backup.js', 'js/shelf.js', 'js/grammar.js', 'js/clause.js', 'js/breaks.js', 'js/shape.js', 'js/shape-worker.js', 'js/paste.js', 'js/pdfbook.js', 'js/pdfread.js', 'js/epub.js', 'js/ocr.js', 'data/breaks.json', 'data/english.bin', 'js/marks.js', 'js/mdedit.js', 'js/app.js', 'manifest.json', 'icons/fold-32.png', 'icons/fold-180.png', 'icons/fold-192.png', 'icons/fold-512.png', 'icons/fold-maskable-512.png',
  'fonts/newsreader.woff2', 'fonts/newsreader-italic.woff2', 'fonts/literata.woff2', 'fonts/literata-italic.woff2', 'fonts/geist.woff2', 'fonts/geist-mono.woff2', 'fonts/archivo-narrow-bold.woff2',
  'fonts/newsreader-ext.woff2', 'fonts/newsreader-ext-italic.woff2', 'fonts/literata-ext.woff2', 'fonts/literata-ext-italic.woff2'];
const SLOW_MS = 4000;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => Promise.all(SHELL.map((u) => fetch(u, { cache: 'no-cache' }).then((r) => r.ok && c.put(u, r)).catch(() => {}))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== 'codeshape-scan').map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const nav = req.mode === 'navigate';
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const net = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
      if (res.ok) cache.put(nav ? './' : req, res.clone());
      return res;
    });
    const first = await Promise.race([net.catch(() => null), new Promise((r) => setTimeout(() => r(undefined), SLOW_MS))]);
    if (first) return first;
    const hit = nav ? (await cache.match('./')) || (await cache.match('index.html')) : await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    return net.catch(() => Response.error());
  })());
});
