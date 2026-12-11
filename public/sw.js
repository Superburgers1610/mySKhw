// Service worker: the app opens offline with what it last saw. The store keeps the data (persist);
// this keeps the code and pages. Pages: network first, cached copy when offline.
// Static build files, icons and fonts: cache first (their URLs change when they change).
const CACHE = `${new URL(self.location.href).searchParams.get('slug') || 'app'}-v1`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(request, copy));
          return res;
        })
        .catch(() =>
          caches
            .match(request)
            .then((hit) => hit || caches.match('/dashboard') || Response.error()),
        ),
    );
    return;
  }

  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(request, copy));
            return res;
          }),
      ),
    );
  }
});

// Push: show what the server sent; a tap opens (or focuses) the app on the item. An open app is
// told to check for changes, so a new class item shows without waiting.
self.addEventListener('push', (event) => {
  const { title, body, url, tag } = event.data ? event.data.json() : {};
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body,
        tag,
        icon: '/icons/icon-192.png',
        data: url,
      }),
      self.clients
        .matchAll({ type: 'window' })
        .then((open) => open.forEach((c) => c.postMessage('myskhw:refresh'))),
    ]),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data || '/dashboard';
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((open) => {
      const tab = open.find((c) => new URL(c.url).origin === self.location.origin);
      return tab ? tab.navigate(url).then((c) => c && c.focus()) : self.clients.openWindow(url);
    }),
  );
});
