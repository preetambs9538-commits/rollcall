const cacheName = "rollcall-shell-20b0e1860308abd9";
const base = new URL(self.registration.scope).pathname;
const files = ["/assets/index-DJgg7CDx.css","/assets/index-DNgqx4SC.js","/assets/manrope-cyrillic-wght-normal-DfGDO6bq.woff2","/assets/manrope-greek-wght-normal-DYTlBpHj.woff2","/assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","/assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","/assets/manrope-vietnamese-wght-normal-CYN2vEce.woff2","/icon-180.png","/icon-192.png","/icon-512.png","/icon.svg","/index.html","/manifest.webmanifest","/rollcall-tab.zip"].map((path) => base + path.slice(1));
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) =>
        cache.addAll(
          files.map((path) => new Request(path, { cache: "reload" })),
        ),
      ),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("rollcall-shell-") && name !== cacheName)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  const path = url.pathname === base ? base + "index.html" : url.pathname;
  if (!files.includes(path)) return;
  event.respondWith(
    caches
      .open(cacheName)
      .then(async (cache) => (await cache.match(path)) ?? fetch(req)),
  );
});
