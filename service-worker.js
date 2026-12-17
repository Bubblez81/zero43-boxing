const CACHE_NAME = "zero43-promoter-field-all-profiles-20261217";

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

// Load saved files when offline
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  // Always fetch live API data; never serve or store old fighter-search results.
  const requestUrl = new URL(event.request.url);
  if (requestUrl.pathname.includes("/api/")) {
    event.respondWith(fetch(event.request));
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (response && response.status === 200) {
          const copy = response.clone();

          caches.open(CACHE_NAME).then(cache => {
            cache.put(event.request, copy);
          });
        }

        return response;
      })
      .catch(() => {
        return caches.match(event.request).then(cached => {
          return cached || caches.match("./index.html");
        });
      })
  );
});