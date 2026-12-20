// Service worker: makes the library installable as an app (PWA) and lets it open without internet.
// - The app shell (pages, CSS, JS, fonts, icons) is cached when the app is installed.
// - Pages: network first, so users always get the newest version; the cached copy is used offline.
// - CSS/JS/fonts/icons: served from the cache and refreshed in the background.
// - /api/... is NEVER cached: loans, fines and accounts are personal and must always be current.
// Change VERSION whenever these files change, so phones download the new version.
const VERSION = 'library-v1';
const SHELL = [
  '/', '/app', '/offline.html', '/manifest.webmanifest', '/favicon.svg',
  '/css/styles.css', '/js/api.js', '/js/app.js', '/js/login.js', '/js/pwa.js',
  '/fonts/atkinson-hyperlegible-latin-400-normal.woff2', '/fonts/atkinson-hyperlegible-latin-700-normal.woff2',
  '/icons/icon-192.png', '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return; // covers, POSTs: normal network
  if (url.pathname.startsWith('/api/')) return; // personal data: always from the server

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((cache) => cache.put(request, copy));
          return res;
        })
        .catch(async () => (await caches.match(request)) || caches.match('/offline.html')),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const fresh = fetch(request)
        .then((res) => {
          if (res.ok) caches.open(VERSION).then((cache) => cache.put(request, res.clone()));
          return res;
        })
        .catch(() => cached);
      return cached || fresh;
    }),
  );
});
