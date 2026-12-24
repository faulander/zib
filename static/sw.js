const CACHE_NAME = 'zib-v2';
const STATIC_ASSETS = [
	'/',
	'/manifest.json'
];

self.addEventListener('install', (event) => {
	event.waitUntil(
		caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
	);
	self.skipWaiting();
});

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

self.addEventListener('fetch', (event) => {
	const { request } = event;
	const url = new URL(request.url);

	// Skip non-GET requests
	if (request.method !== 'GET') return;

	// Let version checks reach the server so cached metadata cannot trigger a false update.
	if (url.pathname.startsWith('/api/') || url.pathname === '/_app/version.json') return;

	// Network-first for pages: SSR output (e.g. the color theme) must be fresh.
	// Fall back to the cached copy when offline.
	if (request.mode === 'navigate') {
		// An explicit update must never silently open an offline copy.
		const updating = url.searchParams.has('__zib_update');
		if (updating) url.searchParams.delete('__zib_update');
		event.respondWith(
			fetch(request, { cache: updating ? 'no-store' : 'no-cache' })
				.then((response) => {
					if (response.ok) {
						const clone = response.clone();
						caches.open(CACHE_NAME).then((cache) => cache.put(url.href, clone));
					}
					return response;
				})
				.catch(() => updating ? Response.error() : caches.match(request).then((cached) => cached || Response.error()))
		);
		return;
	}

	// Cache-first for static assets, with network update
	event.respondWith(
		caches.match(request).then((cached) => {
			const fetched = fetch(request).then((response) => {
				if (response.ok) {
					const clone = response.clone();
					caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
				}
				return response;
			});
			return cached || fetched;
		})
	);
});
