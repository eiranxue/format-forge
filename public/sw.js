/* FormatForge Unified Service Worker:
 * 1. Cross-Origin Isolation (COOP/COEP) headers for SharedArrayBuffer / FFmpeg WASM MT
 * 2. Offline PWA caching (app shell, versioned assets, and FFmpeg WASM CDN bundles)
 */

const CACHE_VERSION = 'formatforge-v3';
const CACHE_SHELL = `${CACHE_VERSION}-shell`;
const CACHE_ASSETS = `${CACHE_VERSION}-assets`;
const CACHE_WASM = 'formatforge-wasm-v1';
const CACHE_RUNTIME = `${CACHE_VERSION}-runtime`;

const EXPECTED_CACHES = new Set([CACHE_SHELL, CACHE_ASSETS, CACHE_WASM, CACHE_RUNTIME]);

const SHELL_PATHS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/icon.svg',
  './icons/icon-192.svg',
  './icons/icon-512.svg',
];

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

const WASM_CDN_HOSTS = new Set([
  'unpkg.com',
  'cdn.jsdelivr.net',
  'cdnjs.cloudflare.com',
]);

const FONT_HOSTS = new Set([
  'fonts.googleapis.com',
  'fonts.gstatic.com',
]);

function isVersionedAsset(pathname) {
  return (
    pathname.includes('/assets/') ||
    /\.(?:js|mjs|css|wasm|svg|png|jpe?g|webp|avif|ico|woff2?|ttf|webmanifest)$/i.test(pathname)
  );
}

function isWasmBundle(url) {
  const lowerPath = url.pathname.toLowerCase();
  if (lowerPath.endsWith('.wasm')) return true;
  if (
    WASM_CDN_HOSTS.has(url.hostname) &&
    (lowerPath.includes('ffmpeg') || lowerPath.includes('@ffmpeg'))
  ) {
    return true;
  }
  return false;
}

function isFontRequest(url) {
  return FONT_HOSTS.has(url.hostname);
}

async function withCrossOriginIsolation(response, { isCrossOrigin = false } = {}) {
  if (!response || response.status === 0 || response.type === 'opaque' || response.type === 'error') {
    return response;
  }
  if (NULL_BODY_STATUSES.has(response.status)) {
    return response;
  }

  const headers = new Headers(response.headers);
  if (isCrossOrigin) {
    if (!headers.has('Cross-Origin-Resource-Policy')) {
      headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
    }
  } else {
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
    headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
  }

  const body = response.redirected ? await response.arrayBuffer() : response.body;
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function canCacheResponse(response) {
  return Boolean(
    response &&
      response.ok &&
      response.status === 200 &&
      (response.type === 'basic' || response.type === 'cors')
  );
}

async function safeCachePut(cacheName, request, response) {
  if (!canCacheResponse(response)) return;
  try {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
  } catch {
    // Ignore storage quota or transient cache errors
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE_SHELL);
        await Promise.allSettled(
          SHELL_PATHS.map(async (path) => {
            const url = new URL(path, self.registration.scope);
            const res = await fetch(url.href, { cache: 'reload' });
            if (canCacheResponse(res)) {
              await cache.put(url.href, res);
            }
          })
        );
      } catch {
        // Proceed with activation even if pre-cache partially fails
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((key) => !EXPECTED_CACHES.has(key))
            .map((key) => caches.delete(key))
        );
      } catch {
        // Ignore cleanup errors
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CACHE_STATUS' && event.ports && event.ports[0]) {
    event.waitUntil(
      (async () => {
        const cacheKeys = await caches.keys();
        const wasmCache = await caches.open(CACHE_WASM);
        const wasmEntries = await wasmCache.keys();
        event.ports[0].postMessage({
          version: CACHE_VERSION,
          caches: cacheKeys,
          wasmCachedCount: wasmEntries.length,
        });
      })()
    );
  }
});

async function handleNavigation(request) {
  const shellIndexUrl = new URL('./index.html', self.registration.scope).href;
  try {
    const networkResponse = await fetch(request);
    if (canCacheResponse(networkResponse)) {
      await safeCachePut(CACHE_SHELL, shellIndexUrl, networkResponse);
    }
    return await withCrossOriginIsolation(networkResponse);
  } catch {
    const cached =
      (await caches.match(request, { ignoreSearch: true })) ||
      (await caches.match(shellIndexUrl));
    if (cached) {
      return await withCrossOriginIsolation(cached);
    }
    return new Response('Offline — FormatForge app shell is not cached yet.', {
      status: 503,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'credentialless',
      },
    });
  }
}

async function handleCacheFirst(request, cacheName, { isCrossOrigin = false } = {}) {
  const cached = await caches.match(request);
  if (cached) {
    return await withCrossOriginIsolation(cached, { isCrossOrigin });
  }
  const networkResponse = await fetch(request);
  if (canCacheResponse(networkResponse)) {
    await safeCachePut(cacheName, request, networkResponse);
  }
  return await withCrossOriginIsolation(networkResponse, { isCrossOrigin });
}

async function handleStaleWhileRevalidate(request, cacheName, event, { isCrossOrigin = false } = {}) {
  const cached = await caches.match(request);
  const fetchPromise = fetch(request)
    .then(async (networkResponse) => {
      if (canCacheResponse(networkResponse)) {
        await safeCachePut(cacheName, request, networkResponse);
      }
      return networkResponse;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(fetchPromise);
    return await withCrossOriginIsolation(cached, { isCrossOrigin });
  }

  const networkResponse = await fetchPromise;
  if (networkResponse) {
    return await withCrossOriginIsolation(networkResponse, { isCrossOrigin });
  }
  return Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const isSameOrigin = url.origin === self.location.origin;

  // Navigation requests (HTML documents): network-first + COI headers
  if (request.mode === 'navigate' && isSameOrigin) {
    event.respondWith(handleNavigation(request));
    return;
  }

  // FFmpeg / WASM bundles (local or CDN): cache-first for fast offline reuse
  if (isWasmBundle(url)) {
    event.respondWith(handleCacheFirst(request, CACHE_WASM, { isCrossOrigin: !isSameOrigin }));
    return;
  }

  // Google Fonts: stale-while-revalidate
  if (isFontRequest(url)) {
    event.respondWith(handleStaleWhileRevalidate(request, CACHE_RUNTIME, event, { isCrossOrigin: true }));
    return;
  }

  // Other cross-origin requests: leave untouched
  if (!isSameOrigin) return;

  // Same-origin versioned assets & scripts/workers: cache-first + COI headers
  if (isVersionedAsset(url.pathname)) {
    event.respondWith(handleCacheFirst(request, CACHE_ASSETS));
    return;
  }

  // All remaining same-origin GETs: stale-while-revalidate + COI headers
  event.respondWith(handleStaleWhileRevalidate(request, CACHE_RUNTIME, event));
});
