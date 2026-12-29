// App shell offline cache. API data is not cached here: the app keeps the last response itself
// so it can mark it as stale.
const CACHE = 'metnot-v64';
const BASE = new URL('.', self.location.href).pathname;
const SHELL = ['', 'app.js', 'wx.js', 'tpl.js', 'charts.js', 'mapkit.js', 'routemap.js', 'i18n.js', 'i18n-en.js', 'tr-komsu.js', 'world.js', 'stations.json', 'fonts/InterVariable.woff2', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'favicon-32.png', 'tr-iller.js'].map((p) => BASE + p);

// skipWaiting + claim: a new worker (e.g. one that can show push notifications) takes over at once, not after every window is closed.
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) =>
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('metnot-v') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())),
);
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || url.pathname.startsWith(`${BASE}api/`)) return;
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

// Server push (new METAR/SPECI): the push has no payload, so ask the worker what is new.
// A push must always end in a visible notification (iOS drops subscriptions that stay silent).
self.addEventListener('push', (e) => e.waitUntil((async () => {
  let items = [];
  try {
    const sub = await self.registration.pushManager.getSubscription();
    const r = await fetch(`${BASE}api/push/pending`, { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) });
    items = (await r.json()).items || [];
  } catch { /* offline: fall through to the generic message */ }
  items = [...new Map(items.map((i) => [i.id, i])).values()]; // newest per aerodrome
  if (!items.length) items = [{ id: 'x', title: 'metnot', body: 'Favori meydanlarında yeni gözlem var.' }];
  await Promise.all(items.map((i) => self.registration.showNotification(i.title, {
    body: i.body, icon: `${BASE}icon-192.png`, badge: `${BASE}favicon-32.png`, tag: `metar-${i.id}`, data: { url: i.id === 'x' ? BASE : `${BASE}#/ap/${i.id}` },
  })));
})()));

// Tapping a metnot notification brings the app to the front (or opens it) on the right page.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || BASE;
  // iOS may report no window for a backgrounded app (and then ignores openWindow's URL), so the target is also
  // left in the cache for the app to pick up when it comes to the front; an open window is told by message.
  e.waitUntil((async () => {
    await (await caches.open('metnot-nav')).put(`${BASE}__nav`, new Response(JSON.stringify({ url, t: Date.now() })));
    const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!cs.length) return self.clients.openWindow(url);
    cs[0].postMessage({ type: 'open', url });
    await cs[0].focus().catch(() => {});
  })());
});
