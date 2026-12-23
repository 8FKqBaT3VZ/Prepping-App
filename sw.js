/* Service worker: keeps the whole app available offline.
 * App files are cached on install and served cache-first.
 * Open Food Facts lookups are never cached here (the app keeps its own copy).
 * Bump CACHE when any app file changes so phones pick up the new version. */
const CACHE = 'pst-v1.4.0';
const FILES = [
  './', 'index.html', 'styles.css', 'app.js', 'csv.js', 'scanner.js', 'openfoodfacts.js', 'meals.js', 'firstaid.js', 'templates.js', 'gaps.js',
  'manifest.webmanifest', 'vendor/zxing-browser.min.js',
  'vendor/LICENSE-zxing-browser.txt', 'vendor/LICENSE-zxing-library.txt',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return; // network as normal
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match('index.html')))
  );
});
