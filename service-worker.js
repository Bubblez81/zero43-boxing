const CACHE_NAME = "zero43-speed-cache-20261227-2";

const APP_FILES = [
  "./",
  "./index.html",
  "./manifest.json",
  "./zero43-icon-192.png",
  "./zero43-icon-512.png",
  "./assets/fighters/siyabulela-hem.jpg"
];

// Install and save the essential app files
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(APP_FILES);
    })
  );

  self.skipWaiting();
});

// Activate the new service worker
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys => {
      return Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => caches.delete(key))
      );
    })
  );

  self.clients.claim();
});

// Keep API responses live. Serve versioned same-origin assets from cache
// immediately on repeat visits, while retaining network-first page navigation.
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  const requestUrl = new URL(event.request.url);
  if (requestUrl.pathname.includes("/api/")) {
    event.respondWith(fetch(event.request));
    return;
  }

  const isVersionedStaticAsset =
    requestUrl.origin === self.location.origin &&
    /\.(?:js|css|png|jpe?g|webp|svg|ico|woff2?)$/i.test(requestUrl.pathname);

  if (isVersionedStaticAsset) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        if (cached) return cached;
        return fetch(event.request).then(response => {
          if (response && response.status === 200) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy)));
          }
          return response;
        });
      })
    );
    return;
  }

  event.respondWith(
    fetch(event.request).then(response => {
      if (response && response.status === 200) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy)));
      }
      return response;
    }).catch(() => caches.match(event.request).then(cached => cached || caches.match("./index.html")))
  );
});
