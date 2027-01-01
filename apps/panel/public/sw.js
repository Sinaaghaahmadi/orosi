/* Orosi panel service worker. Shell assets are cached; /api/* is NEVER cached (I-08): money is always live. */
const VERSION = 'orosi-shell-v4';
const SHELL = ['/app/offline'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => /^orosi-shell-v[0-9]+$/.test(k) && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || e.request.method !== 'GET') return;
  if (url.pathname.startsWith('/api/')) return; // network only, never cached
  if (url.pathname.startsWith('/app/_next/static/') || url.pathname.startsWith('/app/icons/') || url.pathname.startsWith('/app/fonts/')) {
    e.respondWith(caches.open(VERSION).then(async (c) => (await c.match(e.request)) ?? fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()).catch(() => {}); return r; })));
    return;
  }
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => caches.open(VERSION).then(c => c.match('/app/offline'))));
  }
});

self.addEventListener('push', e => e.waitUntil(self.registration.showNotification('اُرُسی',{body:'پیام تازه‌ای در صندوق شماست',icon:'/app/icons/icon-192.png'})));
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.openWindow('/app/inbox'))});
