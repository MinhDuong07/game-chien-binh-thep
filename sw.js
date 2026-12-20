/* Chiến Binh Thép v6.1 — network-first + precache vỏ, mất mạng vẫn chơi */
const CACHE = 'chien-binh-thep-v61';
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(['./', './index.html', './manifest.webmanifest']))
    .catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.endsWith('.zip')) return;
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {})); }
    return res;
  }).catch(() => caches.match(e.request).then(hit =>
    hit || (e.request.mode === 'navigate'
      ? caches.match('./index.html') : Response.error()))));
});
