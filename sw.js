const CACHE = 'lustchat-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', './index.html'])));
});

self.addEventListener('fetch', (e) => {
  if (e.request.url.includes('openrouter.ai') || e.request.url.includes('workers.dev')) return;
  e.respondWith(
    caches.match(e.request).then(r => r || fetch(e.request))
  );
});
