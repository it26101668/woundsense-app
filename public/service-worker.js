// WoundSense Service Worker
// Required for the app to be installable as a PWA / APK.
// Caches the app shell so it opens instantly and works offline.

const CACHE_NAME = 'woundsense-v3';
const APP_SHELL = [
  '/login.html',
  '/style.css',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png'
];

// Install: cache the app shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

// Activate: clean up old caches from previous versions
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))
      )
    ).then(() => self.clients.claim())
  );
});

// Fetch: serve from cache first for app shell, always go to network for API/socket
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Never cache API calls or socket.io traffic - always need live data
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/')) {
    return; // let the browser handle it normally
  }

  // Never intercept page navigations (doctor.html, patient.html, etc).
  // These pages go through server-side login redirects, and service workers
  // cannot safely re-issue a redirected response via respondWith(). Letting
  // the browser handle navigation directly avoids this entirely.
  if (event.request.mode === 'navigate') {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      return cached || fetch(event.request).catch(() => {
        return caches.match('/login.html');
      });
    })
  );
});

// Handle notification clicks - focus the app window when tapped
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) return client.focus();
        }
        if (self.clients.openWindow) return self.clients.openWindow('/');
      })
  );
});
