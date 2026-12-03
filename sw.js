// CampusFix service worker — makes the site installable & loads fast offline.
// Data (Supabase) requests are never cached.
const CACHE = "campusfix-v7";
const SHELL = [
  "/product.html", "/product.css", "/product.js",
  "/",
  "/admin.css",
  "/admin.html",
  "/api.js",
  "/apple-touch-icon.png",
  "/backend-demo.js",
  "/backend-supabase.js",
  "/charts.js",
  "/config.js",
  "/constants.js",
  "/dashboard.html",
  "/dashboard.js",
  "/icon-192.png",
  "/icon-512.png",
  "/icon.svg",
  "/index.html",
  "/login.html",
  "/login.js",
  "/manifest.webmanifest",
  "/maskable-512.png",
  "/register.html",
  "/register.js",
  "/shell.js",
  "/staff-192.png",
  "/staff-512.png",
  "/staff-apple-touch-icon.png",
  "/staff-maskable-512.png",
  "/staff.webmanifest",
  "/styles.css",
  "/super.html",
  "/super.js",
  "/ui.js",
  "/user.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.hostname.endsWith("supabase.co") || url.hostname.endsWith("supabase.in")) return; // live data only
  const sameOrigin = url.origin === self.location.origin;
  const cdn = /jsdelivr|esm\.sh|fonts\.(googleapis|gstatic)/.test(url.hostname);
  if (!sameOrigin && !cdn) return;
  // network-first for our own files (always fresh after a deploy), cache-first for CDN libraries
  if (sameOrigin) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match("/index.html")))
    );
  } else {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok || res.type === "opaque") caches.open(CACHE).then((c) => c.put(req, res.clone()));
            return res;
          })
      )
    );
  }
});
