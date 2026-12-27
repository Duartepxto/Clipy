// Guarda a casca da app para abrir depressa; os dados vêm sempre do computador.
const CACHE = 'clipy-phone-3';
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
    return self.registration.showNotification(m.title, { body: m.body, tag: m.tag, renotify: !!m.urgent, icon: './clipy-192.png', badge: './clipy-192.png', actions: m.reply ? [...(m.allow ? [{ action: 'allow', title: 'Allow' }] : []), { action: 'deny', title: 'Deny' }] : [], data: { url: m.url || './', reply: m.reply, title: m.title } });
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { reply, title } = e.notification.data || {};
  if (reply && (e.action === 'allow' || e.action === 'deny')) { e.waitUntil(answer(reply, e.action, title, e.notification.tag)); return; }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs[0];
    // com a app já aberta, leva-a à conversa de quem avisou
    if (c) c.postMessage({ open: e.notification.data?.url || '' });
    return c ? c.focus() : self.clients.openWindow(e.notification.data?.url || './');
  }));
});
// Responder sem abrir a app. Se não der (sem rede, sessão acabada), diz-se: um toque nunca se perde calado.
async function answer(reply, decision, title, tag) {
  let body = 'Could not reach your computer. Open Clipy to answer.';
  try {
    const r = await fetch('./p/alert', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Clipy': '1' }, body: JSON.stringify({ reply, decision }), redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (r.ok) {
      if ((await r.json()).done) return;
      body = 'This was already answered.';
    } else if (r.status === 410) body = 'This alert is too old to answer. Open Clipy to see it.';
  } catch { /* fica a mensagem de cima */ }
  await self.registration.showNotification(title || 'Clipy', { body, tag, icon: './clipy-192.png', badge: './clipy-192.png', data: { url: './' } });
}
