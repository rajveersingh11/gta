/* NCR FreightOS Service Worker — static shell only.
 * Never cache /api/*, /admin/*, /client/*, /partner/*, or /driver/* responses.
 */
const SHELL_CACHE = 'ncr-freightos-shell-v1';
const STATIC_ASSETS = [
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-512-maskable.png',
  '/icons/icon-192.svg',
  '/icons/icon-512.svg',
];

const SENSITIVE_PREFIXES = ['/api/', '/admin', '/client', '/partner', '/driver', '/login'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== SHELL_CACHE).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Strictly bypass API and all authenticated/portal routes.
  if (SENSITIVE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    return;
  }

  // Only cache explicitly allowlisted static PWA assets.
  if (STATIC_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const clone = response.clone();
              caches.open(SHELL_CACHE).then((cache) => cache.put(request, clone));
            }
            return response;
          })
      )
    );
    return;
  }

  // Friendly offline fallback for navigations when offline (never store portal HTML).
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(
            '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline — NCR FreightOS</title><style>body{font-family:system-ui,sans-serif;background:#f6f4f1;color:#24211f;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px}main{max-width:420px;background:#fff;border:1px solid #d6d3d1;border-radius:16px;padding:24px;text-align:center}h1{font-size:18px;margin:0 0 8px}p{font-size:13px;color:#57534e;line-height:1.5;margin:0 0 16px}button{background:#e85d3f;color:#fff;border:0;border-radius:10px;padding:10px 16px;font-weight:700;cursor:pointer}</style></head><body><main><h1>You are offline</h1><p>NCR FreightOS requires a connection for live dispatch, billing, and trip status. Any driver check-ins or photos saved while offline stay safely queued on this device until reconnected.</p><button onclick="location.reload()">Retry</button></main></body></html>',
            {
              status: 503,
              headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'no-store',
              },
            }
          )
      )
    );
  }
});
