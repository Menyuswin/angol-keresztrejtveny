// Egyszerű cache-first service worker + push-értesítések fogadása: az app teljesen statikus (nincs fetch
// a futása során), így az összes fájlt egyszer letöltjük, utána internet
// nélkül is működik. Frissítéskor a CACHE_NAME verziót kell emelni.
const CACHE_NAME = "keresztrejtveny-v5";
const ASSETS = [
  "./",
  "index.html",
  "manifest.json",
  "css/style.css",
  "js/data.js",
  "js/data-gyakori.js",
  "js/crossword.js",
  "js/megerosites.js",
  "js/tarolo.js",
  "js/emlekezteto.js",
  "js/app.js",
  "js/panel.js",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  // Csak a saját fájlokat gyorsítótárazzuk; az emlékeztető-szerver hívásai mennek át.
  if (new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      }).catch(() => cached);
    })
  );
});

// ---- Emlékeztető push-értesítés (a worker/ mappában lévő Cloudflare Worker küldi) ----
self.addEventListener("push", (event) => {
  let adat = {};
  try { adat = event.data ? event.data.json() : {}; } catch (e) { adat = { body: event.data && event.data.text() }; }
  const cim = adat.title || "Angol keresztrejtvény";
  const opciok = {
    body: adat.body || "Egy gyors rejtvény az angol szókincshez? 🔤",
    icon: "icons/icon-192.png",
    badge: "icons/icon-192.png",
    tag: adat.tag || "emlekezteto",
    data: { url: adat.url || "./" },
  };
  event.waitUntil(Promise.all([
    self.registration.showNotification(cim, opciok),
    self.navigator && self.navigator.setAppBadge ? self.navigator.setAppBadge(1).catch(() => {}) : Promise.resolve(),
  ]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const cel = new URL((event.notification.data && event.notification.data.url) || "./", self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ablakok) => {
      for (const ablak of ablakok) {
        if (ablak.url.startsWith(self.registration.scope) && "focus" in ablak) return ablak.focus();
      }
      return self.clients.openWindow(cel);
    })
  );
});
