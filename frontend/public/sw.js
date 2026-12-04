const CACHE_NAME = 'taskcloud-pwa-v1';
const PRECACHE_URLS = [
  '/',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

const OFFLINE_HTML = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#2563eb" />
  <title>TaskCloud — Sem conexão</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f8fafc;color:#0f172a;font-family:system-ui,-apple-system,sans-serif;padding:24px}
    .card{max-width:420px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:28px;text-align:center;box-shadow:0 4px 20px rgba(15,23,42,.06)}
    .badge{display:inline-flex;align-items:center;justify-content:center;width:52px;height:52px;border-radius:14px;background:#2563eb;color:#fff;font-weight:800;font-size:24px;margin-bottom:16px}
    h1{margin:0 0 8px;font-size:20px}
    p{margin:0 0 20px;color:#475569;font-size:14px;line-height:1.5}
    button{border:0;border-radius:10px;background:#2563eb;color:#fff;font-weight:600;font-size:14px;padding:10px 18px;cursor:pointer}
  </style>
</head>
<body>
  <main class="card">
    <div class="badge">✓</div>
    <h1>Você está offline</h1>
    <p>O TaskCloud precisa de conexão com a internet para sincronizar suas tarefas com a API na AWS.</p>
    <button type="button" onclick="window.location.reload()">Tentar novamente</button>
  </main>
</body>
</html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Nunca interceptar chamadas para a API Gateway, Amazon Cognito ou outros domínios
  if (url.origin !== self.location.origin) return;

  // Nunca interferir no callback OAuth 2.0 + PKCE do Amazon Cognito (?code=... / ?error=...)
  if (url.searchParams.has('code') || url.searchParams.has('error')) return;

  // Navegações HTML: Network-First com fallback em cache ou página offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('/');
          return (
            cached ||
            new Response(OFFLINE_HTML, {
              status: 200,
              headers: { 'Content-Type': 'text/html; charset=utf-8' },
            })
          );
        }),
    );
    return;
  }

  // Assets estáticos da mesma origem: Stale-While-Revalidate
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    }),
  );
});
