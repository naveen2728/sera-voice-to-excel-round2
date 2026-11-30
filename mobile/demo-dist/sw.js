const CACHE = "sera-phone-1635fe40e8ec";
const FILES = ["/", "/manifest.webmanifest", "/static/sera.c113638f5995.css", "/static/trackers.3983b4e3a6c7.css", "/static/trackers.49e29e9353c9.js", "/static/pwa.6de3b7fb366e.js", "/static/sera-192.png", "/static/sera-512.png", "/static/apple-touch-icon.png", "/static/phone.0207ef7944b6.js", "/static/excel.d93c1ceaae2e.js", "/static/quick-rows.1b44d8fc1995.js", "/static/phone.958c3d0f04eb.css"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("sera-phone-") && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (event.request.mode === "navigate" && url.pathname === "/") {
    event.respondWith(fetch(event.request).catch(async () => (await caches.open(CACHE)).match("/")));
  } else if (FILES.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname).then(cached => cached || fetch(event.request)));
  }
});
