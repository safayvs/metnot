// App shell offline cache. API data is not cached here: the app keeps the last response itself
// so it can mark it as stale.
const CACHE = 'metnot-v13';
const SHELL = ['/', '/app.js', '/wx.js', '/tpl.js', '/charts.js', '/mapkit.js', '/i18n.js', '/stations.json', '/fonts/InterVariable.woff2', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/apple-touch-icon.png', '/favicon-32.png', '/tr-iller.js'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))));
self.addEventListener('activate', (e) =>
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))),
);
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Network first so deploys show up at once; cache when offline.
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        const copy = r.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return r;
      })
      .catch(() => caches.match(e.request)),
  );
});

// Tapping a metnot alert brings the app to the front (or opens it).
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitForClients = true;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow('/'))));
});
