// Replaced by scripts/build.cjs. Only cache this game's own static resources.
const prefix = 'adventure-book-' + self.registration.scope + '-';
const current = prefix + '5998e34e1eb7';
const assets = ["./","game.css?v=5998e34e1eb7","game.js?v=5998e34e1eb7","assets/crest.svg","assets/greylamp.svg","assets/icon-192.png","assets/icon-512.png","assets/touch.png","game.webmanifest"];
const home = new URL('./', self.registration.scope).href;
const resources = new Set(assets.map(name => new URL(name, home).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(current);
    // Fail as a unit so a partial update cannot displace the last working game.
    await cache.addAll(assets.map(name => new Request(new URL(name, home), { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== current).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  let key = request.url;
  if (request.mode === 'navigate' && [home, home + 'index.html'].includes(url.origin + url.pathname)) key = home;
  if (!resources.has(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(current);
    return (await cache.match(key)) || fetch(request);
  })());
});
