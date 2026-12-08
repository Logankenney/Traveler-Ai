// Traveler Ai site pages (Logan 2026-12-04: "model the site after noodle ai"). Like Noodle Mind Ai, the site shows one page
// at a time, chosen by the address (#features, #map, #app, #rova, #faq). The first page is What it does, with the sample
// Travel Map under its walkthrough; the old globe page retired (Logan 2026-12-06 12:57Z), and #home opens What it does.
// The Windows app opens on the app page. Nothing is fetched.
(function () {
  'use strict';
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- pages -----------------------------------------------------------------------------------------------------
  var pages = Array.prototype.slice.call(document.querySelectorAll('.page'));
  var links = Array.prototype.slice.call(document.querySelectorAll('nav.primary a'));
  var demo = document.documentElement.classList.contains('ta-demo');   // the sample map in the open page's frame (demo.js)
  var first = demo ? 'map' : window.TA_HOOK ? 'app' : 'features', last = null;         // the Windows app (its sync is loaded) opens on the log
  // What it does is the home page (Logan 2026-12-06 12:06Z: "make the what it does the home page, and remove the what it does
  // header link")
  function show() {
    var id = (location.hash || '#' + first).slice(1), asked = id;   // asked: the address as given, for the header's current link (#app/trips is Trips, #app/new is Plan a Trip)
    if (id === 'how' || id === 'home' || /^features\/\d$/.test(id)) id = 'features';   // How it works is folded in (09:54Z); #features/<n> opens scene n (showcase.js)
    if (id === 'app/trips' || id === 'app/new') { var fresh = id === 'app/new'; id = 'app'; if (window.TravelerAi && window.TravelerAi.tab) window.TravelerAi.tab('tab-trips');
      // Plan a Trip opens the new trip form at once (Logan 2026-12-07 06:27Z: "make plan a trip button open a new trip pop up"); Trips is the list
      if (fresh) setTimeout(function () { var b = document.getElementById('new-trip'), d = document.querySelector('dialog[open]'); if (b && !d) b.click(); }, 0); }   // Plan a Trip in the header (Logan 03:07Z): the app, on its trips
    if (id === 'passport') id = 'traveler';                           // #passport: the Passport (passport.js) over the profile page
    if (/^trip\//.test(id)) id = 'trip';                               // #trip/<id>: a trip's breakdown page (trip.js)
    if (/^plan\//.test(id)) id = 'plan-days';                               // #plan/<id>: plan the days of a trip (spots.js)
    if (/^journey\//.test(id)) id = 'journey';                         // #journey/<id>: a journey's page (journey.js)
    else if (/^traveler\//.test(id)) id = 'traveler';                 // #traveler/@handle: a traveller's card (traveler.js)
    var el = document.getElementById(id);
    if (!el || !el.classList || !el.classList.contains('page')) {
      var inner = el && el.closest ? el.closest('.page') : null;     // a link to something inside a page opens that page
      id = inner ? inner.id : first;
    }
    pages.forEach(function (p) { p.classList.toggle('active', p.id === id); });
    var cur = links.some(function (a) { return a.getAttribute('href') === '#' + asked; }) ? asked : id;
    links.forEach(function (a) { a.setAttribute('aria-current', a.getAttribute('href') === '#' + cur ? 'true' : 'false'); });
    var nav = document.querySelector('nav.primary a[href="#' + cur + '"]');
    var h2 = !nav && el && el.classList && el.classList.contains('legal') ? el.querySelector('h2') : null;      // the legal pages, linked from the footer
    if (id !== 'trip' && id !== 'journey') document.title = h2 ? 'Traveler Ai · ' + h2.textContent : id === 'features' || !nav ? 'Traveler Ai · Travel made easy' : 'Traveler Ai · ' + label(nav);
    if (el && el.tagName === 'DETAILS') el.open = true;
    window.scrollTo(0, 0);
    try { window.dispatchEvent(new Event('resize')); } catch (e) { /* old browsers: the map sizes itself on its next draw */ }
    if (window.TravelerAi && window.TravelerAi.onTab && id !== last) window.TravelerAi.onTab(id === 'map' ? 'tab-map' : 'page-' + id);   // the map plays on its page, pauses off it
    last = id;
  }


  window.addEventListener('hashchange', show);
  function label(a) { return (a.firstChild ? a.firstChild.textContent : a.textContent).trim(); }   // a header link's words, not its reminders badge
  // in the app, Plan a Trip (the header's one way in; Logan 09:53Z "remove the open the app header link") is lit on the
  // trips and nothing is lit on the other tabs; the address follows (#app/trips or #app) and the title names the tab
  // A press on a link to another page (Daily Itinerary #plan/<id>, Trip breakdown #trip/<id> on the open trip) reaches here
  // before the page has changed: the address already names the other page, so it is left alone. Putting #app/trips back at
  // that moment kept the traveller on the trips page (Logan 2026-12-08 03:18Z: "both buttons in the red box arent working").
  function elsewhere() { var h = location.hash.slice(1), b = h.split('/')[0], NAMES = { trip: 'trip', plan: 'plan-days', journey: 'journey', traveler: 'traveler', passport: 'traveler' };
    var el = h ? document.getElementById(NAMES[b] || b) : null, pg = el && el.classList ? (el.classList.contains('page') ? el : el.closest('.page')) : null; return !!pg && pg.id !== 'app'; }
  function appNav() { var app = document.getElementById('app'); if (!app || !app.classList.contains('active') || elsewhere()) return;
    var t = app.querySelector('[role="tab"][aria-selected="true"]'), trips = !t || t.id === 'tab-trips', want = trips ? '#app/trips' : '#app';
    if (location.hash !== want) try { history.replaceState(null, '', want); } catch (e) { /* file pages: the address stays */ }
    links.forEach(function (a) { a.setAttribute('aria-current', trips && a.getAttribute('href') === '#app/trips' ? 'true' : 'false'); });
    document.title = 'Traveler Ai · ' + (trips ? 'Trips' : label(t)); }
  ['click', 'keyup'].forEach(function (ev) { document.addEventListener(ev, function () { setTimeout(appNav, 0); }); });
  window.addEventListener('hashchange', function () { setTimeout(appNav, 0); });
  show(); appNav();
})();
