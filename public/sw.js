/* Super Organizer H5 — Lightweight PWA Service Worker with Automatic Icon & Release Update */
const ICON_VERSION = "__ICON_HASH__";
const BUILD_VERSION = "__BUILD_HASH__";
const ICON_CACHE = `super-organizer-icons-${ICON_VERSION}`;

const VERSIONED_ICONS = [
  `./favicon.svg?v=${ICON_VERSION}`,
  `./favicon.ico?v=${ICON_VERSION}`,
  `./icons/icon-192.png?v=${ICON_VERSION}`,
  `./icons/icon-512.png?v=${ICON_VERSION}`,
  `./icons/icon-maskable-192.png?v=${ICON_VERSION}`,
  `./icons/icon-maskable-512.png?v=${ICON_VERSION}`,
  `./icons/apple-touch-icon.png?v=${ICON_VERSION}`,
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(ICON_CACHE)
      .then((cache) => cache.addAll(VERSIONED_ICONS))
      .catch(() => {
        // Ignore transient network errors during icon pre-warm
      })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith("super-organizer-icons-") && k !== ICON_CACHE)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clients) {
        client.postMessage({
          type: "PWA_ICON_VERSION",
          version: ICON_VERSION,
          buildVersion: BUILD_VERSION,
        });
      }
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.endsWith("/version.json")) return;

  // Network-First (no HTTP stale cache) for HTML navigations & manifest.webmanifest so
  // installed PWAs always see fresh manifest icon URLs and auto-update their launcher icon!
  if (req.mode === "navigate" || url.pathname.endsWith("/manifest.webmanifest")) {
    event.respondWith(
      fetch(new Request(req, { cache: "no-cache" })).catch(() => caches.match(req))
    );
    return;
  }

  // Cache-First for content-hashed ?v=<ICON_VERSION> icons (automatic cache bust on any icon update)
  if (
    (url.pathname.includes("/icons/") || url.pathname.endsWith("/favicon.svg") || url.pathname.endsWith("/favicon.ico")) &&
    url.searchParams.get("v") === ICON_VERSION
  ) {
    event.respondWith(
      caches.open(ICON_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const fresh = await fetch(req);
        if (fresh.ok) cache.put(req, fresh.clone());
        return fresh;
      })
    );
  }
});
