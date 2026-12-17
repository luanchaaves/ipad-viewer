// NEXUS PWA Service Worker - Optimized for 24/7 iPadOS 16 WebKit Kiosk
// Bumping CACHE_NAME automatically invalidates stale caches across all clients on deploy.
const CACHE_NAME = 'nexus-kiosk-v2-infinity';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/css/variables.css',
  '/css/layout.css',
  '/css/components.css',
  '/css/proposals.css',
  '/js/app.js',
  '/js/stream.js',
  '/js/kiosk.js'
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

  // NEVER cache API requests, SSE streams, auth endpoints, or CA profiles
  if (
    event.request.method !== 'GET' ||
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('/stream') ||
    url.pathname.startsWith('/ca/')
  ) {
    return event.respondWith(fetch(event.request));
  }

  // Network-first with fresh revalidation for UI shell & JS/CSS so updates apply immediately
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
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
