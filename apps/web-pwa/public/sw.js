// NEXUS PWA Service Worker - Optimized for 24/7 iPadOS 16 WebKit Kiosk
const CACHE_NAME = 'nexus-kiosk-v1';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/css/variables.css',
  '/css/layout.css',
  '/css/components.css',
  '/js/app.js',
  '/js/stream.js',
  '/js/kiosk.js',
  '/js/components/canvas-chart.js',
  '/js/components/stream-deck.js',
  '/js/components/digital-twin.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(SHELL_ASSETS).catch((err) => {
        console.warn('[SW] Pre-caching asset failed, continuing:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // NEVER cache API requests, SSE streams, or live telemetry
  if (url.pathname.startsWith('/api/') || url.pathname.includes('/stream')) {
    return event.respondWith(fetch(event.request));
  }

  // Network-first with cache fallback for UI shell
  event.respondWith(
    fetch(event.request)
      .then((networkRes) => {
        if (networkRes.status === 200) {
          const resClone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, resClone));
        }
        return networkRes;
      })
      .catch(() => caches.match(event.request))
  );
});
