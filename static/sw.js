const CACHE_NAME = 'zib-v3';
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const stale = keys.filter((key) => key.startsWith('zib-') && key !== CACHE_NAME);
      await Promise.all(stale.map((key) => caches.delete(key)));
      await self.clients.claim();
    })()
  );
});

// Private HTML, SvelteKit data, API responses and third-party resources
// must never enter Cache Storage. Immutable filenames include a content hash.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    request.method !== 'GET' ||
    request.mode === 'navigate' ||
    url.origin !== self.location.origin ||
    !url.pathname.startsWith('/_app/immutable/')
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (
        response.ok &&
        !response.redirected &&
        !response.headers.get('cache-control')?.includes('no-store')
      )
        await cache.put(request, response.clone()).catch(() => {});
      return response;
    })()
  );
});
