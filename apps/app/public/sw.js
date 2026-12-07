// Service worker de TCG Hits: permite instalar la web como app y abrirla sin conexión.
// - Páginas: primero la red (siempre la versión nueva); sin red, la última copia guardada.
// - Archivos de /_expo/static: llevan huella en el nombre, se guardan y se sirven desde caché.
// - La API (/api) nunca se guarda: los precios y tu portafolio siempre vienen frescos.
// - Avisos push de alertas de precio: los muestra como notificación del sistema y al tocarla abre la carta.
const CACHE = "tcghits-v4"; // v4: avisos push
const SHELL = ["/", "/manifest.webmanifest", "/icons/icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api")) return;

  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) caches.open(CACHE).then((c) => c.put("/", res.clone()));
          return res;
        })
        .catch(() => caches.match("/")),
    );
    return;
  }

  if (url.pathname.startsWith("/_expo/static/") || url.pathname.startsWith("/icons/")) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
        return res;
      })),
    );
  }
});

// Aviso push del servidor (apps/api/src/push.ts): { title, body, url, tag }.
self.addEventListener("push", (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { body: e.data ? e.data.text() : "" };
  }
  e.waitUntil(self.registration.showNotification(d.title || "TCG Hits", {
    body: d.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: d.tag || undefined,
    data: { url: d.url || "/alertas" },
  }));
});

// Al tocar el aviso: abre la carta en una pestaña del sitio que ya esté abierta, o en una nueva.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  let path = "/alertas";
  try {
    const u = new URL((e.notification.data && e.notification.data.url) || "/alertas", self.location.origin);
    path = u.pathname + u.search; // siempre en este mismo sitio
  } catch {}
  const url = new URL(path, self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin === self.location.origin && "focus" in c) {
          return c.focus().then((w) => (w && "navigate" in w ? w.navigate(url) : null)).catch(() => self.clients.openWindow(url));
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
