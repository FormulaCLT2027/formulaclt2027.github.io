const CACHE_PREFIX = 'formula-clt-2027';
const SHELL_CACHE = CACHE_PREFIX + '-shell-v1';
const ASSET_CACHE = CACHE_PREFIX + '-assets-v1';
const APP_BASE = new URL('./', self.location).pathname;
const APP_SHELL = [
  APP_BASE,
  APP_BASE + 'index.html',
  APP_BASE + 'favicon.svg',
  APP_BASE + 'pwa-icon.svg',
  APP_BASE + 'pwa-192.png',
  APP_BASE + 'pwa-512.png',
  APP_BASE + 'apple-touch-icon.png',
  APP_BASE + 'site.webmanifest',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== SHELL_CACHE && key !== ASSET_CACHE)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(APP_BASE)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then(cache => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => (await caches.match(request)) || caches.match(APP_BASE + 'index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;
      return fetch(request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(ASSET_CACHE).then(cache => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
