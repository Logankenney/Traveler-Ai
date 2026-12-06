// Traveler Ai offline (Rev 3, 2026-12-04, "Make Traveler AI 100x better"): the site's own files are kept on the device so
// the app opens and works with no connection. The travel log itself is never here: it stays in the page's local storage
// (and, signed in, in the account; those calls go to another site and are never cached).
// The page (index.html) is network first, so a new version shows as soon as there is a connection; the other files are
// served from the device and refreshed in the background. Nothing from another site is kept (the fonts are this site's own).
var CACHE = 'traveler-ai-v41';                                         // v41: What it does is the home page, no header link to it, Plan a Trip first in the header, no FAQ in the header, a Friends link (with waiting requests), friend search by handle, name or profile features, no profile tab row, interactive Rova on her page, search by name, handle or location (combined) with type-ahead and a blank box; v40: Example_Trip pictures (img/kyoto) in its trip page and the Share scene; Travel made easy headline; v39: Rova's film camera with flash, bookings laptop, unfolding map, rolling case, passport stamp; v38: US dollars by default, each cost converted at its own day's rate (fx.js); v37: three cards centred; Rova walks in from the right and stays beside the walkthrough; v36: no vote scene in the walkthrough, Plan reads Collaboratively Planning; v35: Share shows collaborative trip pictures in the trip file; v34: Rova fills an even square as tall as the cards, orbit inside; v33: Rova's conversation opens only when she is clicked, never by the walkthrough; v32: Rova on the Ask Rova card is half the size, in line with the cards; v31: votes only on upcoming trips, on their places, activities, restaurants and hotels; v30: the Go plane flies in from the corner and lands in its circle; v29: Share wears the Traveler Ai logo; v28: Ask Rova is Rova on the page with a thread; Rova's sums for finished trips; v27: See the Travel Map builds Example_Trip; v26: the cookie note shows once, never when signed in; v25: the plan scene follows the trip with Rova's adds dotted in; v24: the step cards lose their numbers; v23: Go reads Trip Support and Memory Building; v22: Share reads Track, Share and Collaborate; v21: the third step is Share; v20: sign-in and cloud sync (cloudsync.js); v19: What it does plays a trip with Rova; votes and split costs in a trip; v18: Open the app leaves the header, How it works folds into a new What it does; v17: badges in the chosen unit, the header after leaving Plan a Trip; v16: Insights on the Travel Log page; v15: no profile pill; v14: reminder badge and new reminders; v13: calendar sync, one Export link; v12: Travel Log tab, Transiting cities; v11: Plan a Trip in the header; v10: journey pages and the Traveler Profile; v9: the Traveler Profile (traveler.js, passport.js); v8: miles, the trip form's stops and invites (edit 28); v7: self-hosted fonts; v6: map layer toggles, Destinations, the New tag, no glow (edit 27)
var FILES = ['./', 'index.html', 'styles.css', 'traveler.css', 'app.js', 'cities.js', 'places.js', 'world.js', 'map.js', 'home.js', 'planner.js', 'docs.js',
  'insights.js', 'smartimport.js', 'calsync.js', 'group.js', 'example.js', 'fx.js', 'showcase.js', 'img/kyoto/fushimi-inari.jpg', 'img/kyoto/tea-ceremony.jpg', 'img/kyoto/nara-deer.jpg', 'img/kyoto/arashiyama-bamboo.jpg', 'img/kyoto/hozugawa-boat.jpg', 'img/kyoto/nishiki-market.jpg', 'img/kyoto/nijo-ninomaru.jpg', 'img/kyoto/gion-yoiyama.jpg', 'calendar-config.js', 'account-config.js', 'account.js', 'cloudsync.js', 'receipts.js', 'michelin-data.js', 'michelin.js', 'destinations.js', 'country.js', 'journey.js', 'vendor/fonts/fonts.css', 'vendor/fonts/fraunces-latin-full-normal.woff2', 'vendor/fonts/nunito-latin-wght-normal.woff2', 'rova-plus.js', 'traveler.js', 'passport.js', 'pwa.js', 'consent.js', 'demo.js', 'tripdetail.js', 'basemap.js', 'mee/rova.js', 'favicon.svg', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return Promise.all(FILES.map(function (f) { return c.add(f).catch(function () { /* a missing file never blocks the rest */ }); })); }).then(function () { return self.skipWaiting(); }));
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
  e.respondWith(caches.match(req).then(function (hit) {
    var net = fetch(req).then(function (r) { if (r && (r.ok || r.type === 'opaque')) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); } return r; }).catch(function () { return hit; });
    return hit || net;
  }));
});
