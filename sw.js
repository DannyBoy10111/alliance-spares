// Alliance Service and Spares: works offline and picks up updates.
// tools/publish.py sets VERSION to the page's build number on every update.
const VERSION = "2026121007";
const CACHE = "alliance-spares-" + VERSION;
const CORE = ["./", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/maskable-512.png"];
const WAIT = 6000; // after this many ms without an answer, use the saved copy and keep loading in the background

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("alliance-spares-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// The newest copy from the website when online (checked every time, so updates show at once),
// the saved copy when offline or when the connection is very slow.
function networkFirst(e, req, key) {
  const net = fetch(req).then(res => {
    if (res && res.ok && res.type === "basic") {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then(c => c.put(key, copy)).catch(() => {}));
    }
    return res;
  });
  e.waitUntil(net.then(() => {}, () => {}));
  const saved = () => caches.open(CACHE).then(c => c.match(key));
  const slow = new Promise(r => setTimeout(r, WAIT)).then(saved).then(hit => hit || net);
  return Promise.race([net.catch(() => saved().then(hit => hit || Promise.reject(new Error("offline")))), slow])
    .catch(() => new Response("You are offline, and this page has not been saved on this device yet.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }));
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname.slice(new URL(self.registration.scope).pathname.length);
  // App downloads and the big diagrams go straight to the website (the page keeps the diagrams
  // it has shown in its own cache, so they open offline afterwards).
  if (path.startsWith("downloads/") || path.startsWith("img/")) return;
  if (path === "" || path === "index.html") {
    e.respondWith(networkFirst(e, new Request("./", { cache: "no-cache", credentials: "same-origin" }), "./"));
    return;
  }
  if (req.mode === "navigate") return; // other pages on the website, such as a preview, are not the app
  if (path === "version.txt" || path === "added-parts.json") {
    e.respondWith(networkFirst(e, req, "./" + path));
    return;
  }
  e.respondWith(caches.open(CACHE).then(c => c.match(req)).then(hit => hit || fetch(req)));
});
