// Cache-first service worker. The game never changes under a running session: a new version waits
// until the player accepts it, so nobody in a party is swapped to different code mid-game.
const CACHE = 'potholm-__VERSION__',
  FILES = __FILES__;
self.addEventListener('install', (e) =>
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) =>
        c.addAll(
          ['./', ...FILES.filter((f) => f !== 'index.html')].map(
            (f) => new Request(f, { cache: f.startsWith('assets/') ? 'default' : 'reload' }),
          ),
        ),
      ),
  ),
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('potholm-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener('message', (e) => {
  if (e.data === 'update') self.skipWaiting();
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(caches.match('./').then((r) => r || fetch(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
