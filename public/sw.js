/*
 * Service worker do PWA (Glowly).
 *
 * Objetivo: o app abrir rápido e não ficar em branco com internet ruim,
 * SEM prender ninguém numa versão velha:
 *  - Páginas (HTML): rede primeiro; sem rede, usa a última cópia salva.
 *  - Arquivos com hash do build (/_expo/static, /assets): cache primeiro
 *    (o nome muda a cada versão, então nunca ficam desatualizados).
 *  - Outros arquivos do próprio site (ícones, manifest): cache e atualiza por trás.
 *  - Chamadas para outros domínios (API, fontes, mapas) NÃO passam pelo cache.
 *
 * Ao mudar a estratégia deste arquivo, troque VERSION para limpar o cache antigo.
 */
const APP = "glowly-cliente";
const VERSION = "v1";
const CACHE = `${APP}-${VERSION}`;
const MAX_ENTRIES = 80;

const SHELL = [
  "/",
  "/manifest.json",
  "/favicon.ico",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(`${APP}-`) && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function put(request, response) {
  if (!response || !response.ok || response.type === "opaque") return;
  const cache = await caches.open(CACHE);
  await cache.put(request, response);
  const keys = await cache.keys();
  // Evita o cache crescer para sempre com bundles de versões antigas.
  for (let i = 0; i < keys.length - MAX_ENTRIES; i++) {
    if (!SHELL.includes(new URL(keys[i].url).pathname)) await cache.delete(keys[i]);
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navegação (abrir o app / recarregar): rede primeiro.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          event.waitUntil(put("/", response.clone()));
          return response;
        })
        .catch(() => caches.match("/").then((hit) => hit || Response.error())),
    );
    return;
  }

  // Arquivos versionados do build: cache primeiro.
  if (url.pathname.startsWith("/_expo/") || url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            event.waitUntil(put(request, response.clone()));
            return response;
          }),
      ),
    );
    return;
  }

  // Demais arquivos do site: devolve o que tem e atualiza por trás.
  event.respondWith(
    caches.match(request).then((hit) => {
      const network = fetch(request)
        .then((response) => {
          event.waitUntil(put(request, response.clone()));
          return response;
        })
        .catch(() => hit || Response.error());
      return hit || network;
    }),
  );
});

// ---------------------------------------------------------------------------
// Notificações (Web Push). O backend manda {title, body, url, tag} criptografado.
// ---------------------------------------------------------------------------

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(data.title || "Glowly", {
        body: data.body || "",
        icon: "/icon-192.png",
        tag: data.tag || undefined,
        renotify: !!data.tag,
        data: { url: data.url || "/" },
      }),
      // Telas abertas podem se atualizar na hora (ex.: a Agenda).
      self.clients
        .matchAll({ type: "window", includeUncontrolled: true })
        .then((clients) => clients.forEach((client) => client.postMessage({ source: "glowly-push", data }))),
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      // Já tem o app aberto? Só traz para a frente.
      for (const client of clients) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
