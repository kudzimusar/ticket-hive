/**
 * TicketHive PWA service worker (master plan view 12):
 * - offline shell: app shell precached
 * - network-first for engine APIs (same-origin /api/engine/* and the legacy
 *   ?XTransformPort shape), with successful GETs cached so passes and
 *   confirmations remain readable with no network (the core offline
 *   promise) — POSTs are never cached (server-authoritative holds).
 * - static assets: network-first, cached ONLY when the server marks them
 *   immutable (production hashed chunks). UID 2026-11-23: this file
 *   previously served /_next/static cache-first — in dev, chunk URLs are
 *   not content-hashed, so after code changes every registered browser
 *   kept executing STALE compiled bundles: broken hydration, dead
 *   handlers, an empty home body under a rendered shell (founder report +
 *   screenshot 2026-11-23 12:51). Cache versions bumped to v2 so every
 *   existing client drops the poisoned caches on first update check.
 */

const SHELL_CACHE = "tickethive-shell-v2";
const DATA_CACHE = "tickethive-data-v2";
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

/** Engine API traffic: same-origin proxy paths (current) + legacy
 * XTransformPort URLs (drills/ops scripts still use them). */
function isEngineApi(url) {
  return url.pathname.startsWith("/api/engine") || url.searchParams.has("XTransformPort");
}

function isImmutable(response) {
  const cc = response.headers.get("cache-control") ?? "";
  return cc.includes("immutable");
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET") return; // never cache writes

  if (isEngineApi(url)) {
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

  const isCover = url.pathname.startsWith("/events/") || url.pathname.startsWith("/brand/");
  if (isCover || url.pathname.startsWith("/_next/static")) {
    // network-first always (dev chunks must never be served stale); cache
    // the response only when the server marks it immutable (prod builds)
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response.ok && (isCover || isImmutable(response))) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match(event.request))
    );
  }
});
