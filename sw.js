var CACHE = 'traveler-ai-v120';
var FILES = ['./', 'index.html', 'styles.css', 'traveler.css', 'spots.css', 'dishes.css', 'dark.css', 'theme.js', 'pwcheck.js', 'app.js', 'cities.js', 'places.js', 'world.js', 'map.js', 'home.js', 'planner.js', 'docs.js',
  'insights.js', 'smartimport.js', 'calsync.js', 'group.js', 'example.js', 'fx.js', 'showcase.js', 'maptools.js', 'weather.js', 'spots.js', 'bookreceipts.js', 'booking.js', 'flatmap.js', 'eats.js', 'img/kyoto/fushimi-inari.jpg', 'img/kyoto/tea-ceremony.jpg', 'img/kyoto/nara-deer.jpg', 'img/kyoto/arashiyama-bamboo.jpg', 'img/kyoto/hozugawa-boat.jpg', 'img/kyoto/nishiki-market.jpg', 'img/kyoto/nijo-ninomaru.jpg', 'img/kyoto/gion-yoiyama.jpg', 'calendar-config.js', 'account-config.js', 'account.js', 'cloudsync.js', 'receipts.js', 'michelin-data.js', 'michelin.js', 'michelin-live.js', 'destinations.js', 'country.js', 'journey.js', 'vendor/fonts/fonts.css', 'vendor/fonts/fraunces-latin-full-normal.woff2', 'vendor/fonts/nunito-latin-wght-normal.woff2', 'rova-plus.js', 'rova-live.js', 'dishes.js', 'traveler.js', 'passport.js', 'papers.js', 'vault.js', 'pwa.js', 'consent.js', 'demo.js', 'tripdetail.js', 'basemap.js', 'vendor/maplibre/maplibre-gl.mjs', 'vendor/maplibre/maplibre-gl-worker.mjs', 'vendor/maplibre/maplibre-gl.css', 'mee/rova.js', 'favicon.svg', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return Promise.all(FILES.map(function (f) { return c.add(f).catch(function () { }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET') return;
  var url = new URL(req.url), own = url.origin === self.location.origin;
  if (!own) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(function (r) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put('index.html', copy); }); return r; })
      .catch(function () { return caches.match('index.html').then(function (r) { return r || caches.match('./'); }); }));
    return;
  }
  if (!/\/vendor\//.test(url.pathname) && /\.(js|mjs|css|html|json|webmanifest)$/.test(url.pathname)) {
    e.respondWith(fetch(req).then(function (r) { if (r && r.ok) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); } return r; })
      .catch(function () { return caches.match(req); }));
    return;
  }
  e.respondWith(caches.match(req).then(function (hit) {
    var net = fetch(req).then(function (r) { if (r && (r.ok || r.type === 'opaque')) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); } return r; }).catch(function () { return hit; });
    return hit || net;
  }));
});
self.addEventListener('push', function (e) {
  var d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  var here = self.registration.scope, url = typeof d.url === 'string' && d.url.indexOf(here) === 0 ? d.url : here + '#app/trips';
  e.waitUntil(self.registration.showNotification(String(d.title || 'Traveler Ai').slice(0, 80), { body: String(d.body || '').slice(0, 200), tag: String(d.tag || 'ta-push').slice(0, 60), icon: 'icons/icon-192.png', data: { url: url } }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close(); var url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    for (var i = 0; i < cs.length; i++) if (cs[i].url.indexOf(self.registration.scope) === 0 && 'focus' in cs[i]) { cs[i].navigate(url).catch(function () { }); return cs[i].focus(); }
    return self.clients.openWindow(url); }));
});
