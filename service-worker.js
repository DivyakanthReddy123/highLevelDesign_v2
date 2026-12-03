/*
 * Offline support.
 * - App shell is precached on install.
 * - Every other same-origin GET (ES modules, content files) uses stale-while-revalidate:
 *   served instantly from cache, refreshed in the background, so content updates arrive
 *   on the next visit without a manual cache-name bump.
 * - Only caches with this app's prefix are ever deleted, so other apps on the same
 *   origin (e.g. another GitHub Pages project) are left alone.
 */
const PREFIX = 'hld-mastery-v2';
const VERSION = '2.0.0';
const CACHE = `${PREFIX}-${VERSION}`;
const SHELL = [
  './',
  './index.html',
  './assets/css/app.css',
  './manifest.webmanifest',
  './assets/icons/icon-192.svg',
  './assets/icons/icon-512.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
      const network = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => cached || (request.mode === 'navigate' ? cache.match('./index.html') : Response.error()));
      return cached || network;
    }),
  );
});
