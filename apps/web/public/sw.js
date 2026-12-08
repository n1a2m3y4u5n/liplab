/* LIPLAB service worker: app shell + every built screen, so the app opens offline after the first visit
   (05-architecture §2.8). Practice data (progress, audio packs, outbox) lives in IndexedDB, never here, so the
   same app also works inside the native WebView, which has no service worker. Nothing under /api or
   /dev-sound is cached. VERSION is stamped by scripts/sw-precache.mjs at build time; a new build changes
   this file's bytes, which makes the browser install the new worker. */
const VERSION = '__PRECACHE_VERSION__';
const SHELL = `liplab-shell-${VERSION}`;
const FONTS = 'liplab-fonts-v1'; // Pretendard unicode-range subsets: fetched on demand, kept across builds

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      try {
        const res = await fetch('/sw-precache.json', { cache: 'no-store' });
        const { files } = await res.json();
        await cache.addAll(files);
      } catch {
        await cache.addAll(['/']); // dev or a partial deploy: still keep the shell
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== SHELL && k !== FONTS).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

const isStatic = (url) => url.pathname.startsWith('/assets/') || /\.(woff2?|png|svg|webmanifest|json)$/.test(url.pathname);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/dev-sound/') || url.pathname === '/sw-precache.json') return;

  // Pages: network first so a new build shows up at once; offline → cached shell (routes render client-side).
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL).then((c) => c.put('/', copy));
          }
          return res;
        })
        .catch(async () => (await caches.match('/', { ignoreVary: true })) || Response.error()),
    );
    return;
  }

  // Hashed assets, fonts, icons: cache first, fill on miss.
  if (isStatic(url)) {
    event.respondWith(
      (async () => {
        // ignoreVary: dev/preview servers send `Vary: Origin`, and module scripts carry an Origin header that
        // the precache request didn't, so a strict match would miss. Hashed files can't differ by header.
        const hit = await caches.match(req, { ignoreVary: true });
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) {
          const copy = res.clone();
          caches.open(/\.woff2?$/.test(url.pathname) ? FONTS : SHELL).then((c) => c.put(req, copy));
        }
        return res;
      })(),
    );
  }
});
