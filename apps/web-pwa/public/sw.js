/**
 * NEXUS AURA — Service Worker (iPadOS 16 Safari WebKit Safe)
 * Cache-invalidated on deploy; NEVER caches authenticated /api/* or /ca/* responses.
 */
const CACHE_NAME = 'nexus-aura-v13';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/css/aura.css',
  '/vendor/echarts/echarts.min.js',
  '/js/app.js',
  '/js/kiosk.js',
  '/js/stream.js',
  '/js/aura/icons.js',
  '/js/aura/charts.js',
  '/js/aura/living-engine.js',
  '/js/aura/ambient.js',
  '/js/aura/studio-integrations.js',
  '/js/aura/views.js',
  '/manifest.webmanifest'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.pathname.startsWith('/api/') || url.pathname.startsWith('/ca/')) {
    return;
  }
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
