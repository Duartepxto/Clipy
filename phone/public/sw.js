// Guarda a casca da app para abrir depressa; os dados vêm sempre do computador.
const CACHE = 'clipy-phone-2';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './manifest.webmanifest']))); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.mode === 'navigate' || u.origin !== self.location.origin || e.request.method !== 'GET' || u.pathname.startsWith('/api/') || u.pathname.startsWith('/p/') || u.pathname === '/ws') return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok && !r.redirected) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match('./'))));
});

// Avisos do computador com a app fechada. Com a app aberta à frente, não se repete o aviso.
self.addEventListener('push', (e) => {
  let m = { title: 'Clipy', body: '' };
  try { m = { ...m, ...e.data.json() }; } catch { /* aviso sem corpo */ }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    if (cs.some((c) => c.visibilityState === 'visible') && m.tag !== 'push-on') return;
    return self.registration.showNotification(m.title, { body: m.body, tag: m.tag, renotify: !!m.urgent, icon: './clipy-192.png', badge: './clipy-192.png', data: { url: m.url || './' } });
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs[0];
    return c ? c.focus() : self.clients.openWindow(e.notification.data?.url || './');
  }));
});
