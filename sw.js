// Descarga · funciona sin internet. Primero intenta la red (para tener siempre lo último)
// y si no hay conexión usa la copia guardada.
const VERSION = "descarga-v1.1.1";
const ARCHIVOS = [
  "./", "index.html", "estilos.css", "manifest.webmanifest",
  "js/app.js", "js/analisis.js", "js/datos.js", "js/github.js", "js/sincronizar.js", "js/voz.js", "js/foto.js", "js/qr.js", "js/demo.js",
  "iconos/icono.svg", "iconos/icon-192.png", "iconos/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // "no-cache": siempre pregunta al servidor si hay algo nuevo (si no cambió, responde rápido sin bajarlo otra vez).
  // Sin esto, el navegador puede seguir usando una versión vieja de un archivo hasta 10 minutos después de publicar.
  const pedido = e.request.mode === "navigate" ? new Request(e.request.url, { cache: "no-cache", credentials: "same-origin" }) : new Request(e.request, { cache: "no-cache" });
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const red = await Promise.race([
        fetch(pedido),
        new Promise((_, mal) => setTimeout(() => mal(new Error("lento")), 3500)),
      ]);
      if (red.ok) cache.put(e.request, red.clone());
      return red;
    } catch {
      return (await cache.match(e.request, { ignoreSearch: true })) || (await cache.match("index.html")) || Response.error();
    }
  })());
});
