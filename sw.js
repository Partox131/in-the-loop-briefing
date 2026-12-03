// In the Loop service worker: shows push notifications (scripts/push.js on
// our server sends them) and opens the story when one is tapped. It does not
// cache pages or handle any requests, so the site behaves exactly as before.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'In the Loop', {
    body: d.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: d.tag || undefined,
    data: { url: d.url || '/' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin);
  if (url.origin !== self.location.origin) return;
  // Tagged so GA4 counts visits that came from an alert (project review D3).
  if (!url.searchParams.has('utm_source')) {
    url.searchParams.set('utm_source', 'alerts');
    url.searchParams.set('utm_medium', 'push');
  }
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins.find((w) => new URL(w.url).origin === url.origin);
    if (win) { await win.focus(); return win.navigate ? win.navigate(url.href) : null; }
    return self.clients.openWindow(url.href);
  })());
});
