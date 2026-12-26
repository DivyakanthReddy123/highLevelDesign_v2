/*
 * Offline support.
 * - On install: the page, both designs, and the pictures they need to look right are cached.
 * - When it takes over a page, that page lists everything it has loaded (modules, content, fonts), and
 *   those files are cached too. So one visit is enough to use the app offline (see src/main.js).
 * - From then on every GET of the app and its fonts uses stale-while-revalidate: served instantly from
 *   the cache, refreshed in the background. Content updates arrive on the next visit without a manual
 *   cache-name bump. Change VERSION when the code changes, so old and new modules never mix.
 * - Only caches with this app's prefix are ever deleted, so other apps on the same
 *   origin (e.g. another GitHub Pages project) are left alone.
 */
const PREFIX = 'hld-mastery-v2';
const VERSION = '2.1.0';
const CACHE = `${PREFIX}-${VERSION}`;
const HEROES = [
  ...['timer', 'calc', 'servers', 'bolt', 'db', 'replicas', 'shards', 'rings', 'nodes', 'queue'],
  ...['ring', 'plug', 'lock', 'monitor', 'puzzle', 'chat', 'play', 'pin', 'bars', 'card'],
];
// The other angles of these objects (assets/icons3d/turn) are left out, 1 MB each. They are cached when an object first turns.
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/boot.js',
  './assets/css/base.css',
  './assets/css/board.css',
  './assets/css/deck.css',
  './assets/vendor/gsap/gsap.min.js',
  './assets/vendor/gsap/DrawSVGPlugin.min.js',
  './assets/icons/favicon.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons3d/small.webp',
  './assets/icons3d/map.webp',
  ...HEROES.map((name) => `./assets/icons3d/hero/${name}.avif`),
];
const FONTS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

const isOurs = (url) => [self.location.origin, ...FONTS].includes(new URL(url).origin);

/** Loads a file and keeps a copy. `event` holds the worker open until the copy is written. */
async function refresh(request, event) {
  const response = await fetch(request);
  if (response.ok) {
    const copy = response.clone();
    event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
  }
  return response;
}

async function answer(request, fresh) {
  const cache = await caches.open(CACHE);
  const isPage = request.mode === 'navigate';
  const kept = await cache.match(request, { ignoreSearch: isPage, ignoreVary: true });
  if (kept) return kept;
  try {
    return await fresh;
  } catch {
    return (isPage && (await cache.match('./index.html'))) || Response.error();
  }
}

/** Caches what a page loaded before this worker was there. A file that is gone by now is skipped. */
async function keep(urls) {
  const cache = await caches.open(CACHE);
  // "no-cache" asks the server whether the browser's copy is still the current one.
  const add = async (url) => (await cache.match(url, { ignoreVary: true })) ?? cache.add(new Request(url, { cache: 'no-cache' }));
  await Promise.allSettled(urls.filter(isOurs).map(add));
}

self.addEventListener('install', (event) => {
  // "reload" skips the browser's own cache, which may still hold the previous version.
  const files = SHELL.map((url) => new Request(url, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(files)));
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

self.addEventListener('message', (event) => {
  if (Array.isArray(event.data?.keep)) event.waitUntil(keep(event.data.keep));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !isOurs(request.url)) return;
  const fresh = refresh(request, event);
  event.waitUntil(fresh.catch(() => {})); // without a network the cached copy is all there is
  event.respondWith(answer(request, fresh));
});
