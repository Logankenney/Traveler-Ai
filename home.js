// Traveler Ai site pages (Logan 2026-12-04: "model the site after noodle ai"). Like Noodle Mind Ai, the site shows one page
// at a time, chosen by the address (#home, #features, #how, #map, #app, #rova, #faq), and its first page is an animated mark:
// a globe on which a traveller goes round a route by plane, train, boat, car, bicycle and on foot, the route light blue
// ahead and dark blue behind, each stop a dot. The Windows app opens on the app page. Nothing is fetched.
(function () {
  'use strict';
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- pages -----------------------------------------------------------------------------------------------------
  var pages = Array.prototype.slice.call(document.querySelectorAll('.page'));
  var links = Array.prototype.slice.call(document.querySelectorAll('nav.primary a'));
  var demo = document.documentElement.classList.contains('ta-demo');   // the sample map in the open page's frame (demo.js)
  var first = demo ? 'map' : window.TA_HOOK ? 'app' : 'home', last = null;             // the Windows app (its sync is loaded) opens on the log
  function show() {
    var id = (location.hash || '#' + first).slice(1), asked = id;   // asked: the address as given, for the header's current link (#app/trips is Plan a Trip)
    if (id === 'app/trips') { id = 'app'; if (window.TravelerAi && window.TravelerAi.tab) window.TravelerAi.tab('tab-trips'); }   // Plan a Trip in the header (Logan 03:07Z): the app, on its trips
    if (/^trip\//.test(id)) id = 'trip';                               // #trip/<id>: a trip's breakdown page (trip.js)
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
    if (id !== 'trip' && id !== 'journey') document.title = h2 ? 'Traveler Ai · ' + h2.textContent : id === 'home' || !nav ? 'Traveler Ai · every trip, every leg, on record' : 'Traveler Ai · ' + label(nav);
    if (el && el.tagName === 'DETAILS') el.open = true;
    window.scrollTo(0, 0);
    try { window.dispatchEvent(new Event('resize')); } catch (e) { /* old browsers: the map sizes itself on its next draw */ }
    globe.on(id === 'home');
    if (window.TravelerAi && window.TravelerAi.onTab && id !== last) window.TravelerAi.onTab(id === 'map' ? 'tab-map' : 'page-' + id);   // the map plays on its page, pauses off it
    last = id;
  }

  // ---- What it does: plain text tabs ------------------------------------------------------------------------------
  var ftabs = Array.prototype.slice.call(document.querySelectorAll('.feature-tabs [role="tab"]'));
  function pick(tab) { ftabs.forEach(function (t) { var on = t === tab; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on; }); }
  ftabs.forEach(function (t, i) {
    t.addEventListener('click', function () { pick(t); });
    t.addEventListener('keydown', function (e) { var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (d) { var n = ftabs[(i + d + ftabs.length) % ftabs.length]; pick(n); n.focus(); e.preventDefault(); } });
  });

  // ---- the globe --------------------------------------------------------------------------------------------------
  var globe = (function () {
    var cv = document.getElementById('home-globe'), off = { on: function () {} };
    if (!cv || !cv.getContext) return off;
    var ctx = cv.getContext('2d'); if (!ctx) return off;
    var S = 600, C = S / 2, R = 236, running = false, t0 = 0, held = 2.9;
    var SKY = '#eaf3fb', GRID = '#cfe2f4', TODO = '#a9d4f5', TODO_LINE = '#5d9fd8', DONE = '#0b3d91', DONE_LINE = '#cfe3f7';
    // six stops round the globe, one journey in each mode
    var STOPS = [[-150, -40], [-20, -128], [128, -86], [156, 44], [40, 140], [-118, 104]];
    var MODES = ['flight', 'train', 'boat', 'car', 'bicycle', 'walk'], LEG = 2.4, REST = 0.5, LOOP = MODES.length * (LEG + REST) + 1.6;
    var DASH = { flight: [], train: [], boat: [12, 8], car: [], bicycle: [4, 6], walk: [1, 7] };
    function path(i) {                                     // a bowed line from stop i to the next, as points
      var a = STOPS[i], b = STOPS[(i + 1) % STOPS.length], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1];
      var len = Math.sqrt(dx * dx + dy * dy), bow = MODES[i] === 'flight' ? 0.32 : MODES[i] === 'boat' ? -0.18 : 0.1;
      var cx = mx - dy / len * len * bow, cy = my + dx / len * len * bow, out = [];
      if (Math.sqrt(cx * cx + cy * cy) > R - 30) { cx = mx; cy = my; }
      for (var k = 0; k <= 40; k++) { var f = k / 40, u = 1 - f; out.push([C + u * u * a[0] + 2 * u * f * cx + f * f * b[0], C + u * u * a[1] + 2 * u * f * cy + f * f * b[1]]); }
      return out;
    }
    var PATHS = MODES.map(function (m, i) { return path(i); });
    function line(pts, n, color, width, dash) {
      if (n < 2) return; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (var i = 1; i < n; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []); ctx.stroke();
    }
    function cut(pts, f) {                                 // the first fraction f of a path, with the end point exact
      var x = f * (pts.length - 1), i = Math.floor(x), r = x - i, out = pts.slice(0, i + 1);
      if (i < pts.length - 1) out.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * r, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * r]);
      return out;
    }
    function ease(f) { return f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2; }
    function draw(t) {
      var r = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== S * r) { cv.width = S * r; cv.height = S * r; }
      ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, S, S); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      // the globe, its turning meridians and its parallels
      ctx.beginPath(); ctx.arc(C, C, R, 0, Math.PI * 2); ctx.fillStyle = SKY; ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.arc(C, C, R, 0, Math.PI * 2); ctx.clip();
      ctx.setLineDash([]); ctx.strokeStyle = GRID; ctx.lineWidth = 1.5;
      for (var m = 0; m < 6; m++) { var ph = (m / 6 + t / 40) % 1 * Math.PI, rx = Math.abs(Math.cos(ph)) * R;
        ctx.beginPath(); ctx.ellipse(C, C, Math.max(0.5, rx), R, 0, 0, Math.PI * 2); ctx.stroke(); }
      for (var p = -2; p <= 2; p++) { var y = C + p * R / 3, w = Math.sqrt(Math.max(0, R * R - (p * R / 3) * (p * R / 3)));
        ctx.beginPath(); ctx.moveTo(C - w, y); ctx.lineTo(C + w, y); ctx.stroke(); }
      ctx.restore();
      ctx.beginPath(); ctx.arc(C, C, R, 0, Math.PI * 2); ctx.strokeStyle = '#b9d6f0'; ctx.lineWidth = 3; ctx.setLineDash([]); ctx.stroke();
      // the route: light blue all round, dark blue as far as the traveller has gone
      var lt = t % LOOP, cur = -1, f = 0, at = null, heading = 0;
      PATHS.forEach(function (pts, i) { line(pts, pts.length, TODO, 12, []); line(pts, pts.length, TODO_LINE, 3, DASH[MODES[i]]); });
      PATHS.forEach(function (pts, i) {
        var g = Math.max(0, Math.min(1, (lt - i * (LEG + REST)) / LEG)); if (g <= 0) return;
        var done = cut(pts, ease(g)); line(done, done.length, DONE, 12, []); line(done, done.length, DONE_LINE, 3, DASH[MODES[i]]);
        if (g < 1 || lt - i * (LEG + REST) - LEG < REST) { cur = i; f = g; at = done[done.length - 1];
          var a = done.length > 1 ? done[done.length - 2] : pts[0], b = done.length > 1 ? at : pts[1]; heading = Math.atan2(b[1] - a[1], b[0] - a[0]); }
      });
      // the stops: dark blue once reached, white ringed light blue before
      STOPS.forEach(function (s, i) {
        var reached = cur < 0 ? lt > 0.01 : (i <= cur || (i === (cur + 1) % STOPS.length && f >= 1)), x = C + s[0], y = C + s[1];
        if (cur < 0 && lt < 0.01) reached = false;
        ctx.setLineDash([]); ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.fillStyle = reached ? DONE : '#fff'; ctx.fill();
        ctx.lineWidth = 4; ctx.strokeStyle = reached ? '#fff' : TODO_LINE; ctx.stroke();
      });
      // the traveller
      var D = window.TravelerAiDraw;
      if (at && D && D.traveller) {
        ctx.setLineDash([]); ctx.beginPath(); ctx.arc(at[0], at[1], 34, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,.96)'; ctx.fill();
        ctx.lineWidth = 4; ctx.strokeStyle = DONE; ctx.stroke();
        D.traveller(ctx, MODES[cur], at[0], at[1], heading, t * 9, 2.4);
      }
    }
    function frame(now) { if (!running) return; var t = (now - t0) / 1000; held = t; draw(t); requestAnimationFrame(frame); }
    return { on: function (yes) {
      if (still) { draw(2.9); return; }                     // reduced motion: one still frame, the plane mid-flight
      if (yes && !running) { running = true; t0 = performance.now() - held * 1000; requestAnimationFrame(frame); }
      else if (!yes) running = false;
    } };
  })();

  window.addEventListener('hashchange', show);
  function label(a) { return (a.firstChild ? a.firstChild.textContent : a.textContent).trim(); }   // a header link's words, not its reminders badge
  // another app tab chosen while on Plan a Trip (#app/trips): the address and the header's current link go back to Open the app
  function leftTrips() { var t = document.querySelector('#app [role="tab"][aria-selected="true"]');
    if (location.hash !== '#app/trips' || !t || t.id === 'tab-trips') return;
    try { history.replaceState(null, '', '#app'); } catch (e) { return; }
    links.forEach(function (a) { a.setAttribute('aria-current', a.getAttribute('href') === '#app' ? 'true' : 'false'); });
    var n = document.querySelector('nav.primary a[href="#app"]'); if (n) document.title = 'Traveler Ai · ' + label(n); }
  ['click', 'keyup'].forEach(function (ev) { document.addEventListener(ev, function () { setTimeout(leftTrips, 0); }); });
  show();
})();
