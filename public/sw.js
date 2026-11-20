/**
 * TicketHive PWA service worker (master plan view 12):
 * - offline shell: app shell precached
 * - cache-first for event covers + static assets
 * - network-first for engine APIs, with successful GETs cached so passes
 *   and confirmations remain readable with no network (the core offline
 *   promise) — POSTs are never cached (server-authoritative holds).
 */
const SHELL_CACHE = "tickethive-shell-v1";
const DATA_CACHE = "tickethive-data-v1";
const SHELL_ASSETS = ["/", "/manifest.webmanifest", "/logo.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== SHELL_CACHE && k !== DATA_CACHE).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET") return; // never cache writes

  const isEngineApi = url.searchParams.has("XTransformPort");
  const isCover = url.pathname.startsWith("/events/") || url.pathname.startsWith("/brand/");

  if (isEngineApi) {
    // network-first; fall back to the last successful response (passes,
    // confirmations and discovery stay readable offline)
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(DATA_CACHE).then((cache) => cache.put(event.request, copy));
          return response;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  if (isCover || url.pathname.startsWith("/_next/static")) {
    // cache-first for static imagery + build assets (low-data mode)
    event.respondWith(
      caches.match(event.request).then(
        (cached) =>
          cached ??
          fetch(event.request).then((response) => {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(event.request, copy));
            return response;
          })
      )
    );
  }
});
