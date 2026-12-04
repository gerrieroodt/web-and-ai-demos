/* Daymark demo service worker. Bump CACHE with every release: the changed file is what makes
   browsers fetch the new version, and the page then shows "A new version is ready". */
var CACHE = 'daymark-1.0.0';
var SHELL = ['./', 'index.html', 'app.css', 'app.js', 'offline.html', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('daymark-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('message', function (e) { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;                       // app shell: always from the device
      return fetch(req).catch(function () {      // anything else: network, then the offline page
        if (req.mode === 'navigate') return cache.match('offline.html');
        return new Response('', { status: 504, statusText: 'Offline' });
      });
    });
  }));
});
