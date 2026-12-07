// Traveler Ai offline (Rev 3, 2026-12-04, "Make Traveler AI 100x better"): the site's own files are kept on the device so
// the app opens and works with no connection. The travel log itself is never here: it stays in the page's local storage
// (and, signed in, in the account; those calls go to another site and are never cached).
// The page and the site's own code and styles are network first, so a new version shows as soon as there is a connection;
// pictures, fonts and vendor files are served from the device and refreshed in the background. Nothing from another site is kept (the fonts are this site's own).
var CACHE = 'traveler-ai-v66';                                         // v66: travel papers on the Passport's holder page (papers.js: passport, TSA PreCheck, Global Entry, other clearances and visas, for the traveller alone, with renewal reminders), Add Stamp in the Passport's top bar, exit stamps, a badge for every entry and exit, and a page for each country with its stamp pictures. v64: the profile sub-header (Profile, Rewards & accounts, Friends, Settings), Social as a section heading, and the name and handle kept with the account. v63: opening a slot of the Daily Itinerary lists named places nearby from OpenStreetMap (Overpass API) with their opening hours, on the map and in the breakdown. v62: Rova Live for signed-in travellers (rova-live.js), 👍/👎 on her answers, and the public answer pack. v61: Have Rova book shows only on the chosen option of a slot, a Cost column ($ to $$$$$) for every option, and an estimated fare after each way there. v60: Satellite globe and Rewards & bookings accounts together. v59: the Travel Map's globe opens on Satellite (the Earth from space, mountains in 3D, place names on top). v58: Rewards & bookings accounts on the profile (this device only), and Social opens below. v57: opening a slot of the Daily Itinerary shows a fill window: a tight map (the hotel, options in each traveller's colour, Rova's suggestions dotted), several options per slot, and a breakdown with time from the hotel, ways there, Google reviews, timing tips and Have Rova book. v56: the Daily Itinerary shows times as 8:30 AM (local to each day's city), a travel row between the parts of the day, the weather with no "typical", a Stays row with Open for a night with no stay, and every open slot's button reads just Open. v55: no Finalize trip button (a trip is finalized once it starts), Preview route on an upcoming trip, and Preview from any journey on the Travel Map; the site's own code comes from the network first, so the newest Travel Map (the globe) shows on the first visit after a change. v54: the header's Account is now Profile, the extra Profile link between Travel Map and Friends is gone, a Trips link opens the trips list, Plan a Trip opens the new trip form, the header button is always Profile, and Passport is in the header. v53: Finalize trip (and a trip finalized when it starts) before the route plays on the map. v52: the Travel Map always on the globe (no cookie-note gate, no drop on a slow tile) and no Cookie choice in the footer. v51: the Traveler Profile is kept with the account and comes back on another device. v49: Save Trip in place of Delete trip (a saved version of the trip, synced at once) with an auto-save every 5 minutes for a changed trip, and trip invites sent the moment Invite is pressed, each with how it went. v48: the headline reads "Travel made easy / Support and sharing at every step", the footer keeps only the legal links, the data row under the travel log is off the page, the profile has a small Export, and an upcoming trip has "Plan on the map" (no animation) in place of "Play route on map". v47: the Daily Itinerary (with weather.js), a day calendar with journeys, stays and open slots for every part of each day. v45: Rova on the travel log stands without a box, caption or Pause button. v44: Plan the days (spots.js, spots.css): spots by category, votes when asked, the days in order, bookings
var FILES = ['./', 'index.html', 'styles.css', 'traveler.css', 'spots.css', 'app.js', 'cities.js', 'places.js', 'world.js', 'map.js', 'home.js', 'planner.js', 'docs.js',
  'insights.js', 'smartimport.js', 'calsync.js', 'group.js', 'example.js', 'fx.js', 'showcase.js', 'maptools.js', 'weather.js', 'spots.js', 'img/kyoto/fushimi-inari.jpg', 'img/kyoto/tea-ceremony.jpg', 'img/kyoto/nara-deer.jpg', 'img/kyoto/arashiyama-bamboo.jpg', 'img/kyoto/hozugawa-boat.jpg', 'img/kyoto/nishiki-market.jpg', 'img/kyoto/nijo-ninomaru.jpg', 'img/kyoto/gion-yoiyama.jpg', 'calendar-config.js', 'account-config.js', 'account.js', 'cloudsync.js', 'receipts.js', 'michelin-data.js', 'michelin.js', 'destinations.js', 'country.js', 'journey.js', 'vendor/fonts/fonts.css', 'vendor/fonts/fraunces-latin-full-normal.woff2', 'vendor/fonts/nunito-latin-wght-normal.woff2', 'rova-plus.js', 'rova-live.js', 'traveler.js', 'passport.js', 'papers.js', 'pwa.js', 'consent.js', 'demo.js', 'tripdetail.js', 'basemap.js', 'mee/rova.js', 'favicon.svg', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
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
  // the site's own code and pages come from the network first (the cache only when offline), so a new version shows on the
  // first visit after it goes live, not the one after (Logan 2026-12-07 06:23Z saw the old Travel Map once it had changed);
  // pictures, fonts and vendor files stay cache first.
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
