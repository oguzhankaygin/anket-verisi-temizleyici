const CACHE = 'anket-verisi-temizleyici-v3';
const ASSETS = [
  './', './index.html', './style.css', './app.js', './manifest.webmanifest',
  './icons/anket.svg', './icons/anket-192.png', './icons/anket-512.png',
  './lib/csv.js', './lib/xlsx.js', './lib/sutun.js', './lib/likert.js', './lib/temizle.js',
  './lib/olcek.js', './lib/cikti.js', './lib/claude.js', './lib/ornek.js'
];
const urls = new Set(ASSETS.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('anket-verisi-temizleyici-') && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET' || !urls.has(request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return await cache.match(request) ?? fetch(request);
  })());
});
