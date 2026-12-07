// Traveler Ai Travel Map: plays the journeys shown in date order, each drawn in the style of its mode, with the traveller
// moving along it and the route turning from light blue (to travel) to dark blue (travelled). Logan 2026-12-04:
//   Rev 1 "an animation feature that shows the travel from one location to the next, animated by the type of travel and
//         highlights the route traveled".
//   Rev 2 the traveller in the mode of travel (plane, train, boat, bicycle, car, on foot); every destination on the map.
//   Rev 3 (64h edit 14) a year to play on its own, a totals strip, a poster saved as a picture.
//   Rev 4 (08:32Z, edit 15) one stage with its controls; a timeline with a tick per journey; step journey by journey;
//         keyboard (Space, arrows, Home, F); full screen; click a place for its journeys; an empty state.
//   Rev 5 (09:51Z, edit 18) "make destinations more important, zoom in function for actions": pins sized by times
//         reached, labels that never overlap, destination chips; a camera that follows each journey,
//         flies to places and steps, and zooms by wheel, pinch, double click, keys and buttons, with drag to pan.
//   Rev 6 (09:51Z "lets ramp it up and clean it up", edit 19) an overview of the whole route while zoomed in (click it
//         to go there), nearby cities named for context when close, a destination tour, and the code tidied.
//   Rev 7 (09:51Z "give me your all on an output refined system", edit 20) outputs: pictures in four formats from one
//         engine, a summary to paste, the route for Google Earth (KML) and map tools (GeoJSON).
// Logged as TA-ALG-09, 10, 14 and 15. It draws from cities.js and world.js on this page. Nothing is fetched and nothing
// leaves the device.
(function () {
  'use strict';
  var TA = window.TravelerAi, cv = document.getElementById('route-map');
  if (!TA || !TA.view || !cv || !cv.getContext) return;
  var ctx = cv.getContext('2d'); if (!ctx) return;
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var sel = $('#map-trip'), playBtn = $('#map-play'), restartBtn = $('#map-restart'), speedSel = $('#map-speed'),
      nowEl = $('#map-now'), notesEl = $('#map-notes'), view = $('#view-map'),
      yearSel = $('#map-year'), statsEl = $('#map-stats'), posterBtn = $('#map-poster'), shown = [],
      prevBtn = $('#map-prev'), nextBtn = $('#map-next'), seek = $('#map-seek'), ticksEl = $('#map-ticks'), keyBtn = $('#map-key'), fullBtn = $('#map-full'),
      cardEl = $('#map-card'), emptyEl = $('#map-empty'), skippedEl = $('#map-skipped'), dots = [], dragging = false, forced = null,
      zinBtn = $('#map-zin'), zoutBtn = $('#map-zout'), fitBtn = $('#map-fit'), followBtn = $('#map-follow'), destsEl = $('#map-dests');

  // How each mode is drawn. bend bows the line (a flight arcs up, a boat swings out); ties draws rails; loop is for an
  // outing that starts and ends in the same place.
  // The colour says how far the traveller has got; the line's texture (dashes, rail ties, the bow) says the mode.
  var STYLE = {
    flight:  { width: 2,   dash: [],       bend: 0.2 },
    train:   { width: 2,   dash: [],       bend: 0, ties: true },
    boat:    { width: 2,   dash: [9, 6],   bend: -0.12 },
    car:     { width: 2.5, dash: [],       bend: 0 },
    bicycle: { width: 2,   dash: [3, 5],   bend: 0 },
    walk:    { width: 2.5, dash: [0.5, 6], bend: 0 }
  };
  var TODO = '#a9d4f5', TODO_LINE = '#5d9fd8',            // light blue: the route still to travel
      DONE = '#0b3d91', DONE_LINE = '#cfe3f7',            // dark blue: the route travelled
      BAND = 8,                                           // width of the highlight band
      RIDER = '#e05cd8', GLASS = '#d8ebfb',               // the traveller (Rova's orchid) and window glass
      SEA = '#eef4f9', LAND = '#f6f0e6', COAST = '#d9cdb8';
  var GAP = 0.6;                          // seconds the marker rests in a city between journeys
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var legs = [], skipped = [], total = 0, t = 0, playing = false, last = 0, sig = '', W = 0, H = 0, fit = null, shownLeg = -1, started = false, DPR = 0;
  // the camera: where the map looks (lon, lat) and how close (z, 1 = the whole route); it glides to goal
  var cam = { lon: 0, lat: 0, z: 1 }, goal = { lon: 0, lat: 0, z: 1 }, follow = true, followed = -2, camRun = false, camLast = 0, ZMAX = 64,
      places = {}, home = null, inset = null, tour = null;

  // ---- geometry --------------------------------------------------------------------------------------------------
  function rad(d) { return d * Math.PI / 180; }
  function deg(r) { return r * 180 / Math.PI; }
  function greatCircle(a, b, n) {          // a, b are [lat, lon]; returns [[lon, lat], ...] with longitude kept continuous
    var la1 = rad(a[0]), lo1 = rad(a[1]), la2 = rad(b[0]), lo2 = rad(b[1]), out = [];
    var d = 2 * Math.asin(Math.sqrt(Math.pow(Math.sin((la2 - la1) / 2), 2) + Math.cos(la1) * Math.cos(la2) * Math.pow(Math.sin((lo2 - lo1) / 2), 2)));
    for (var i = 0; i <= n; i++) {
      var f = i / n; if (d < 1e-9) { out.push([a[1], a[0]]); continue; }
      var A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
      var x = A * Math.cos(la1) * Math.cos(lo1) + B * Math.cos(la2) * Math.cos(lo2), y = A * Math.cos(la1) * Math.sin(lo1) + B * Math.cos(la2) * Math.sin(lo2),
          z = A * Math.sin(la1) + B * Math.sin(la2);
      out.push([deg(Math.atan2(y, x)), deg(Math.atan2(z, Math.sqrt(x * x + y * y)))]);
    }
    for (var j = 1; j < out.length; j++) { while (out[j][0] - out[j - 1][0] > 180) out[j][0] -= 360; while (out[j][0] - out[j - 1][0] < -180) out[j][0] += 360; }
    return out;
  }
  function ease(f) { return f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2; }

  // ---- the journeys of the chosen trip, in date order ------------------------------------------------------------
  function build(force) {
    var v = TA.view(), id = sel.value || 'all', yr = (yearSel && yearSel.value) || 'all';
    var list = v.db.legs.filter(function (l) { return (id === 'all' || l.tripId === id) && (yr === 'all' || String(l.depart || '').slice(0, 4) === yr); })
      .sort(function (a, b) { return ((a.depart || '') + (a.departTime || '')).localeCompare((b.depart || '') + (b.departTime || '')); });
    var s = id + '|' + yr + '|' + JSON.stringify(list.map(function (l) { return [l.id, l.mode, l.from, l.to, l.depart, l.departTime, l.distanceKm]; }));
    if (s === sig && !force) return false;
    sig = s; legs = []; skipped = []; total = 0; shown = list;
    var prevEnd = null;
    list.forEach(function (l) {
      var a = v.place(l.from), b = v.place(l.to);
      if (!a || !b) { skipped.push(l); return; }
      var loop = a === b, geo = loop ? [[a[2], a[1]]] : greatCircle([a[1], a[2]], [b[1], b[2]], 96);
      if (prevEnd !== null) { var k = Math.round((prevEnd - geo[0][0]) / 360); if (k) geo.forEach(function (p) { p[0] += 360 * k; }); }
      prevEnd = geo[geo.length - 1][0];
      var km = loop ? (parseFloat(l.distanceKm) || 5) : (v.estimate(l.from, l.to) || parseFloat(l.distanceKm) || 100);
      var dur = loop ? 2.4 : Math.min(5.5, 1.6 + Math.sqrt(km) / 25);
      legs.push({ leg: l, mode: STYLE[l.mode] ? l.mode : 'car', icon: v.modeOf(l.mode).icon, label: v.modeOf(l.mode).label, loop: loop, km: km,
        geo: geo, from: a[0], to: b[0], planned: v.legWhen(l) === 'future', when: v.fmtDate(l.depart), start: total, dur: dur });
      total += dur + GAP;
    });
    total = Math.max(0, total - GAP);
    placesOf(v, id); stopTour(true);
    fitBounds();
    renderDests();
    notes();
    totalsStrip();
    ticks();
    emptyState();
    fillFrom();
    if (cardEl) cardEl.hidden = true;
    return true;
  }

  function fitBounds() {
    var lo = Infinity, hi = -Infinity, la = Infinity, ha = -Infinity;
    legs.forEach(function (g) { g.geo.forEach(function (p) { lo = Math.min(lo, p[0]); hi = Math.max(hi, p[0]); la = Math.min(la, p[1]); ha = Math.max(ha, p[1]); }); });
    if (!legs.length) { lo = -170; hi = 190; la = -50; ha = 75; }
    var cLon = (lo + hi) / 2, cLat = (la + ha) / 2, spanLon = Math.max(hi - lo, 6), spanLat = Math.max(ha - la, 4);
    fit = { cLon: cLon, cLat: cLat, spanLon: spanLon, spanLat: spanLat, cos: Math.max(0.35, Math.cos(rad(Math.max(-70, Math.min(70, cLat))))) };
    cam = fitFrame(); goal = fitFrame(); followed = -2;
  }
  function scale() { return Math.min(W * 0.8 / (fit.spanLon * fit.cos), H * 0.7 / fit.spanLat); }
  function project(lon, lat, k) { return [W / 2 + (lon - cam.lon) * fit.cos * k * cam.z, H / 2 - (lat - cam.lat) * k * cam.z]; }

  // ---- places: where the route starts, the destinations (reached by a journey) and how often each is reached ------
  function placesOf(v, tripId) {
    places = {}; home = legs.length ? legs[0].from : null;
    legs.forEach(function (g, i) {
      [[g.from, g.geo[0], 0], [g.to, g.geo[g.geo.length - 1], 1]].forEach(function (c) {
        var p = places[c[0]] || (places[c[0]] = { name: c[0], lon: c[1][0], lat: c[1][1], arrivals: 0, first: -1, main: false });
        if (c[2] && !g.loop) { p.arrivals++; if (p.first < 0) p.first = i; }
      });
    });
    var trip = v.db.trips.filter(function (x) { return x.id === tripId; })[0], d = trip && trip.destination && v.place(trip.destination);
    Object.keys(places).forEach(function (n) { var p = places[n]; p.role = n === home ? 'start' : p.arrivals ? 'destination' : 'stop'; p.main = !!(d && d[0] === n);
      p.rank = p.arrivals * 2 + (p.main ? 6 : 0) + (p.role === 'destination' ? 1 : 0); });
  }
  function dests() { return Object.keys(places).map(function (n) { return places[n]; }).filter(function (p) { return p.role === 'destination'; }).sort(function (a, b) { return a.first - b.first; }); }
  function reachedAt(name) { return legs.some(function (g) { return !g.loop && g.to === name && t >= g.start + g.dur - 0.01; }); }
  function renderDests() {
    if (!destsEl) return; var ds = dests(); destsEl.hidden = !ds.length;
    destsEl.innerHTML = ds.length ? '<span class="tm-dests-h">' + ds.length + (ds.length === 1 ? ' destination' : ' destinations') + '</span>' +
      (ds.length > 1 ? '<button type="button" class="tm-tour" data-tour aria-pressed="false" title="Visit each destination in turn (T)">Tour</button>' : '') + ds.map(function (p) {
      return '<button type="button" class="tm-dest' + (p.main ? ' main' : '') + '" data-dest="' + esc(p.name) + '" title="' + esc('Zoom to ' + p.name + (p.arrivals > 1 ? ', reached ' + p.arrivals + ' times' : '')) + '">' +
        '<i class="pin" aria-hidden="true"></i>' + esc(p.name) + (p.arrivals > 1 ? ' <small>' + p.arrivals + '\u00d7</small>' : '') + '</button>'; }).join('') : '';
  }

  // ---- the camera: frames for each action, gliding to them, zoom and pan ------------------------------------------
  function fitFrame() { return { lon: fit.cLon, lat: fit.cLat, z: 1 }; }
  function frameBox(lo, hi, la, ha, minLon, minLat) {          // the closest view that holds the box with room around it
    size(); var k = scale(), sl = Math.max(hi - lo, minLon), sa = Math.max(ha - la, minLat), side = 56;   // side: the zoom buttons' strip on the right
    var z = Math.min(ZMAX, Math.min((W - side) * 0.62 / (sl * fit.cos * k), H * 0.5 / (sa * k)));
    return z <= 1.05 ? fitFrame() : { lon: (lo + hi) / 2 + side / 2 / (fit.cos * k * z), lat: (la + ha) / 2, z: z };
  }
  function frameLeg(i) {
    var lo = Infinity, hi = -Infinity, la = Infinity, ha = -Infinity;
    legs[i].geo.forEach(function (p) { lo = Math.min(lo, p[0]); hi = Math.max(hi, p[0]); la = Math.min(la, p[1]); ha = Math.max(ha, p[1]); });
    return frameBox(lo, hi, la, ha, 1.6, 1);
  }
  function framePlace(name) { var p = places[name]; if (!p) return goal; var f = frameBox(p.lon - 2.5, p.lon + 2.5, p.lat - 1.6, p.lat + 1.6, 0, 0);
    var z = Math.max(goal.z, f.z); return { lon: p.lon + 28 / (fit.cos * scale() * z), lat: p.lat, z: z }; }
  function legAt() { if (t >= total - 1e-6) return -1; for (var i = 0; i < legs.length; i++) if (t < legs[i].start + legs[i].dur + GAP) return i; return -1; }
  function followNow() { if (!follow || !legs.length) return; var i = legAt(); if (i !== followed) { followed = i; goal = i >= 0 ? frameLeg(i) : fitFrame(); } }
  function camStep(dt) {                                       // glide: centre straight, zoom in steps of equal ratio
    if (still) { cam = { lon: goal.lon, lat: goal.lat, z: goal.z }; return true; }
    var f = 1 - Math.exp(-dt * 4.2), lz = Math.log(cam.z), gz = Math.log(goal.z);
    cam = { lon: cam.lon + (goal.lon - cam.lon) * f, lat: cam.lat + (goal.lat - cam.lat) * f, z: Math.exp(lz + (gz - lz) * f) };
    if (Math.abs(goal.lon - cam.lon) * cam.z < 0.01 && Math.abs(goal.lat - cam.lat) * cam.z < 0.01 && Math.abs(gz - lz) < 0.003) { cam = { lon: goal.lon, lat: goal.lat, z: goal.z }; return true; }
    return false;
  }
  function moving() { return cam.lon !== goal.lon || cam.lat !== goal.lat || cam.z !== goal.z; }
  function kick() { if (camRun || playing || !moving()) return; camRun = true; camLast = performance.now(); requestAnimationFrame(camTick); }
  function camTick(now) {
    if (playing) { camRun = false; return; }                   // the player's own frames move the camera
    var done = camStep(Math.min(0.1, Math.max(0, (now - camLast) / 1000))); camLast = now; draw();
    if (done) camRun = false; else requestAnimationFrame(camTick);
  }
  function setFollow(on) { follow = on; followed = -2; if (followBtn) { followBtn.setAttribute('aria-pressed', String(on)); followBtn.title = on ? 'Following each journey up close (Z). Press to stop.' : 'Follow each journey up close (Z)'; } }
  function zoomBy(f, x, y, now) {                              // zoom about a point on the map, keeping it under the pointer
    if (!legs.length) return; size(); var k = scale(), b = now ? cam : goal; if (x == null) { x = W / 2; y = H / 2; }
    var z = Math.max(0.7, Math.min(ZMAX, b.z * f)), lon = b.lon + (x - W / 2) / (fit.cos * k * b.z), lat = b.lat - (y - H / 2) / (k * b.z);
    goal = { lon: lon - (x - W / 2) / (fit.cos * k * z), lat: Math.max(-80, Math.min(80, lat + (y - H / 2) / (k * z))), z: z };
    setFollow(false); if (now) { cam = { lon: goal.lon, lat: goal.lat, z: goal.z }; draw(); } else { kick(); draw(); }
  }
  function pan(dx, dy) { var k = scale(); cam = { lon: cam.lon - dx / (fit.cos * k * cam.z), lat: Math.max(-80, Math.min(80, cam.lat + dy / (k * cam.z))), z: cam.z };
    goal = { lon: cam.lon, lat: cam.lat, z: cam.z }; draw(); }
  function flyTo(g) { goal = g; kick(); draw(); }

  // screen points of a journey, with its mode's bow, or a small round outing for a loop
  function screenPath(g, k) {
    var pts = g.geo.map(function (p) { return project(p[0], p[1], k); }), st = STYLE[g.mode];
    if (g.loop) {
      var c = pts[0], r = Math.max(12, Math.min(28, 10 + Math.sqrt(g.km) * 3)), out = [];
      for (var i = 0; i <= 48; i++) { var a = Math.PI / 2 + i / 48 * Math.PI * 2; out.push([c[0] + Math.cos(a) * r, c[1] - r + Math.sin(a) * r]); }
      return out;
    }
    if (st.bend) {
      var p0 = pts[0], p1 = pts[pts.length - 1], dx = p1[0] - p0[0], dy = p1[1] - p0[1], len = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = dy / len, ny = -dx / len; if (ny > 0) { nx = -nx; ny = -ny; }       // bow upward on screen
      var amt = Math.min(60, len * Math.abs(st.bend)) * (st.bend < 0 ? -1 : 1);
      pts = pts.map(function (p, i) { var s = Math.sin(Math.PI * i / (pts.length - 1)) * amt; return [p[0] + nx * s, p[1] + ny * s]; });
    }
    return pts;
  }
  // the first fraction f of a path, by length, and the heading at its end
  function partOf(pts, f) {
    var seg = [], tot = 0;
    for (var i = 1; i < pts.length; i++) { var d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); tot += d; }
    var want = tot * f, out = [pts[0]], acc = 0;
    for (var j = 1; j < pts.length; j++) {
      if (acc + seg[j - 1] >= want) { var r = seg[j - 1] ? (want - acc) / seg[j - 1] : 0;
        out.push([pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * r, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * r]); return out; }
      acc += seg[j - 1]; out.push(pts[j]);
    }
    return out;
  }

  // ---- drawing ---------------------------------------------------------------------------------------------------
  function size() {
    var full = document.fullscreenElement && document.fullscreenElement === view;
    var w = forced ? forced.w : Math.round(cv.clientWidth || cv.width || 900), dpr = forced ? forced.dpr : window.devicePixelRatio || 1,
        h = forced ? forced.h : full ? Math.max(260, (window.innerHeight || 700) - 140) : Math.max(280, Math.min(620, Math.round(w * 0.56)));
    if (w !== W || h !== H || dpr !== DPR) { W = w; H = h; DPR = dpr; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); if (cv.style) cv.style.height = h + 'px'; }   // also on a move to a screen of another scale
    if (ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function stroke(pts, color, width, dash) {
    if (pts.length < 2) return;
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.strokeStyle = color; ctx.lineWidth = width; if (ctx.setLineDash) ctx.setLineDash(dash || []); ctx.stroke();
  }
  function ties(pts, color) {            // rails: short cross-strokes along a train line
    ctx.strokeStyle = color; ctx.lineWidth = 1.5; if (ctx.setLineDash) ctx.setLineDash([]);
    var acc = 0;
    for (var i = 1; i < pts.length; i++) {
      var dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], d = Math.hypot(dx, dy); if (!d) continue;
      for (var s = (10 - acc % 10) % 10; s < d; s += 10) { var x = pts[i - 1][0] + dx * s / d, y = pts[i - 1][1] + dy * s / d, nx = -dy / d * 4.5, ny = dx / d * 4.5;
        ctx.beginPath(); ctx.moveTo(x - nx, y - ny); ctx.lineTo(x + nx, y + ny); ctx.stroke(); }
      acc += d;
    }
  }
  function headingOf(pts, loop) {      // direction of travel at the end of a drawn path, in radians on screen
    var n = pts.length; if (n < 2) return 0;
    var a = pts[Math.max(0, n - (loop ? 2 : 4))], b = pts[n - 1];
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  }

  // ---- the traveller: each mode drawn side on in a 20 x 20 box facing right, with the traveller in orchid ----------
  // p is a running phase for wheels, pedals, legs and waves. Drawn with canvas paths only, so it looks the same on
  // every computer (an emoji differs from system to system).
  function circle(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); }
  function poly(c, pts) { c.beginPath(); c.moveTo(pts[0], pts[1]); for (var i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); }
  function line(c, pts, w, col) { c.beginPath(); c.moveTo(pts[0], pts[1]); for (var i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.lineWidth = w; c.strokeStyle = col; c.stroke(); }
  function wheel(c, x, y, r, p, col) {
    circle(c, x, y, r); c.fillStyle = col; c.fill();
    circle(c, x, y, r * 0.45); c.fillStyle = '#fff'; c.fill();
    line(c, [x + Math.cos(p) * r * 0.45, y + Math.sin(p) * r * 0.45, x - Math.cos(p) * r * 0.45, y - Math.sin(p) * r * 0.45], 0.8, col);
  }
  function rider(c, x, y, r) { circle(c, x, y, r); c.fillStyle = RIDER; c.fill(); }
  var DRAW = {
    flight: function (c, p) {
      poly(c, [-9, -6, -9.8, -7.5, -6.8, -7.5, -3.5, -1.8]); c.fillStyle = DONE; c.fill();                  // tail fin
      c.beginPath(); c.moveTo(-9.5, -2); c.lineTo(5.5, -2.3); c.quadraticCurveTo(10, -2, 10, 0.4);         // fuselage
      c.quadraticCurveTo(9.6, 2.2, 6, 2.2); c.lineTo(-7.5, 2.2); c.closePath(); c.fill();
      poly(c, [-1, 0.8, -4.8, 6.8, -2.4, 6.8, 3.4, 0.9]); c.fill();                                           // wing
      poly(c, [6.3, -1.5, 8.8, -1.1, 9.2, 0, 6.3, 0]); c.fillStyle = GLASS; c.fill();                        // cockpit
      rider(c, 7.3, -0.6, 1.05);
      [-6, -4, -2, 0, 2].forEach(function (x) { circle(c, x + 1.2, -0.6, 0.55); c.fillStyle = GLASS; c.fill(); });
    },
    train: function (c, p) {
      line(c, [-10.5, 7.4, 10.5, 7.4], 1, DONE);                                                             // rail
      c.beginPath(); c.moveTo(-10, -5.5); c.lineTo(3.5, -5.5); c.quadraticCurveTo(10, -5, 10, 1.2);
      c.lineTo(10, 4.2); c.lineTo(-10, 4.2); c.closePath(); c.fillStyle = DONE; c.fill();
      poly(c, [5, -4, 7.2, -3.6, 8.8, 0, 5, 0]); c.fillStyle = GLASS; c.fill();                              // front window
      [-8.5, -4.5].forEach(function (x) { c.fillStyle = GLASS; c.fillRect(x, -4, 3, 3.2); });
      c.fillStyle = GLASS; c.fillRect(-0.5, -4, 3.8, 3.2); rider(c, 1.4, -2.2, 1.15);                         // the traveller at a window
      line(c, [-10, 1.5, 10, 1.5], 0.8, GLASS);
      [-6.5, -3, 3, 6.5].forEach(function (x) { wheel(c, x, 5.4, 1.7, p, DONE); });
    },
    boat: function (c, p) {
      var w = Math.sin(p * 0.6) * 0.6; c.save(); c.translate(0, w);
      poly(c, [-6, -1.5, 4, -1.5, 4, -6.5, -4.5, -6.5]); c.fillStyle = DONE; c.fill();                       // cabin
      [-3.8, -1, 1.8].forEach(function (x) { c.fillStyle = GLASS; c.fillRect(x, -5.3, 1.6, 1.8); });
      poly(c, [-1.5, -6.5, 1, -6.5, 1.5, -9.5, -1, -9.5]); c.fillStyle = DONE; c.fill();                     // funnel
      poly(c, [-10, -1.5, 10, -1.5, 7, 4, -8, 4]); c.fill();                                                 // hull
      line(c, [-9, 0.8, 8.6, 0.8], 0.8, GLASS);
      rider(c, 7, -5.6, 1.3); line(c, [7, -4.3, 7, -1.6], 1.6, RIDER);                                         // the traveller on deck
      c.restore();
      c.beginPath(); for (var x = -10; x <= 10; x += 0.5) { var y = 6.4 + Math.sin(x * 0.9 + p) * 0.8; if (x === -10) c.moveTo(x, y); else c.lineTo(x, y); }
      c.lineWidth = 1.1; c.strokeStyle = TODO_LINE; c.stroke();
    },
    car: function (c, p) {
      poly(c, [-10, 3, -10, -1, -6, -2, -3, -6.2, 3.8, -6.2, 7, -2, 10, -0.8, 10, 3]); c.fillStyle = DONE; c.fill();
      poly(c, [-2.4, -5.1, 3.2, -5.1, 5.4, -2, -4.6, -2]); c.fillStyle = GLASS; c.fill();                     // windows
      rider(c, 1.6, -3.3, 1.3); line(c, [0.4, -5.1, 0.4, -2], 0.8, DONE);                                      // the traveller driving
      circle(c, 9.3, 0.2, 0.7); c.fillStyle = '#ffe9a8'; c.fill();                                            // headlight
      wheel(c, -5.5, 3.6, 2.6, p, DONE); wheel(c, 5.5, 3.6, 2.6, p, DONE);
    },
    bicycle: function (c, p) {
      var rear = [-6, 5], front = [6, 5], crank = [-0.5, 5], seat = [-2.6, -0.8], bar = [4.2, -1.6];
      [rear, front].forEach(function (q) { circle(c, q[0], q[1], 3.8); c.lineWidth = 1.3; c.strokeStyle = DONE; c.stroke();
        line(c, [q[0] + Math.cos(p) * 3.8, q[1] + Math.sin(p) * 3.8, q[0] - Math.cos(p) * 3.8, q[1] - Math.sin(p) * 3.8], 0.6, DONE); });
      line(c, [rear[0], rear[1], crank[0], crank[1], seat[0], seat[1], rear[0], rear[1]], 1.3, DONE);         // frame
      line(c, [seat[0], seat[1], bar[0], bar[1], front[0], front[1]], 1.3, DONE); line(c, [bar[0], bar[1], crank[0], crank[1]], 1.3, DONE);
      var hip = [-2.4, -2], sh = [2, -6.6], ped = [crank[0] + Math.cos(p) * 2.2, crank[1] + Math.sin(p) * 2.2];
      var mx = (hip[0] + ped[0]) / 2 + 2.2, my = (hip[1] + ped[1]) / 2 - 1;                                   // knee
      line(c, [hip[0], hip[1], mx, my, ped[0], ped[1]], 1.6, RIDER);                                           // leg on the pedal
      line(c, [hip[0], hip[1], sh[0], sh[1], bar[0], bar[1] - 0.3], 1.6, RIDER);                               // back and arm
      rider(c, 3, -8.6, 1.6);
    },
    walk: function (c, p) {
      var s = Math.sin(p) * 0.55, hip = [0, 1.2], sh = [0.4, -4.6];
      c.fillStyle = DONE; c.fillRect(-3.1, -5, 2.6, 4.6);                                                     // backpack
      line(c, [hip[0], hip[1], hip[0] + Math.sin(s) * 7.6, hip[1] + Math.cos(s) * 7.6], 1.7, RIDER);          // legs
      line(c, [hip[0], hip[1], hip[0] - Math.sin(s) * 7.6, hip[1] + Math.cos(s) * 7.6], 1.7, RIDER);
      line(c, [hip[0], hip[1], sh[0], sh[1]], 1.9, RIDER);                                                     // body
      line(c, [sh[0], sh[1] + 0.4, sh[0] - Math.sin(s) * 5, sh[1] + 0.4 + Math.cos(s) * 5], 1.4, RIDER);      // arm
      rider(c, 0.8, -7.4, 2);
    }
  };
  // c: a 2d context; heading in radians; r is the drawing's half size in pixels
  function traveller(c, mode, x, y, heading, p, r) {
    var left = Math.cos(heading) < 0, a = left ? Math.atan2(Math.sin(heading), -Math.cos(heading)) : heading;
    var lim = mode === 'flight' ? 0.7 : 0.35; a = Math.max(-lim, Math.min(lim, a));
    c.save(); c.translate(x, y); if (left) c.scale(-1, 1); c.rotate(a); c.scale(r, r);
    if (c.setLineDash) c.setLineDash([]); c.lineCap = 'round'; c.lineJoin = 'round';
    (DRAW[mode] || DRAW.car)(c, p || 0);
    c.restore();
  }
  window.TravelerAiDraw = { traveller: traveller, colors: { todo: TODO, todoLine: TODO_LINE, done: DONE, doneLine: DONE_LINE } };   // one place to draw the travellers
  function marker(x, y, mode, heading, p) {
    if (ctx.setLineDash) ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(x, y, 18, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = DONE; ctx.stroke();
    traveller(ctx, mode, x, y, heading, p, 1.25);
  }

  function land(k) {
    ctx.fillStyle = SEA; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(43, 123, 191, .08)'; ctx.lineWidth = 1; if (ctx.setLineDash) ctx.setLineDash([]);
    var span = fit.spanLon / cam.z, step = span > 120 ? 30 : span > 30 ? 10 : span > 8 ? 2 : span > 2 ? 1 : 0.25;
    for (var lon = Math.floor((cam.lon - Math.min(400, span * 2)) / step) * step; lon <= cam.lon + Math.min(400, span * 2); lon += step) { var x = project(lon, 0, k)[0]; if (x < 0 || x > W) continue; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (var lat = Math.max(-80, Math.floor((cam.lat - span) / step) * step); lat <= Math.min(80, cam.lat + span); lat += step) { var y = project(0, lat, k)[1]; if (y < 0 || y > H) continue; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    (window.TA_WORLD || []).forEach(function (poly) {
      [-360, 0, 360].forEach(function (off) {
        ctx.beginPath(); poly.forEach(function (p, i) { var q = project(p[0] + off, p[1], k); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
        ctx.closePath(); ctx.fillStyle = LAND; ctx.fill(); ctx.strokeStyle = COAST; ctx.lineWidth = 1; ctx.stroke();
      });
    });
  }
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  // a place name: destinations on a white label centred above their pin, other places small beside their dot; a label
  // that would cover another is left out (the most important are placed first), unless it must show
  function tag(text, x, y, o, boxes, must) {
    ctx.font = o.weight + ' ' + o.size + 'px system-ui, -apple-system, Segoe UI, sans-serif'; if (ctx.setLineDash) ctx.setLineDash([]);
    var m = ctx.measureText && ctx.measureText(text), w = (m && m.width || text.length * o.size * 0.55) + (o.pill ? 14 : 4), h = o.size + (o.pill ? 8 : 4), bx = o.pill ? x - w / 2 : x + 7, by = o.pill ? y - h : y - 9 - h / 2;
    if (!must && boxes.some(function (b) { return bx < b[0] + b[2] && bx + w > b[0] && by < b[1] + b[3] && by + h > b[1]; })) return;
    boxes.push([bx - 2, by - 2, w + 4, h + 4]); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (o.pill) { rr(bx, by, w, h, h / 2); ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.fill(); ctx.lineWidth = o.ring ? 2 : 1; ctx.strokeStyle = o.ring || 'rgba(29,22,34,.14)'; ctx.stroke(); }
    else { ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.strokeText(text, bx + w / 2, by + h / 2); }
    ctx.fillStyle = o.color; ctx.fillText(text, bx + w / 2, by + h / 2 + 0.5);
  }
  function pin(x, y, r, on, ring) {                             // a map pin with its tip on the place
    var cy = y - r * 1.85;
    ctx.beginPath(); ctx.ellipse ? ctx.ellipse(x, y, r * 0.7, r * 0.25, 0, 0, Math.PI * 2) : ctx.arc(x, y, r * 0.4, 0, Math.PI * 2); ctx.fillStyle = 'rgba(29,22,34,.18)'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x - r * 0.3, y - r * 0.8, x - r, cy + r * 0.6, x - r, cy); ctx.arc(x, cy, r, Math.PI, 0);
    ctx.bezierCurveTo(x + r, cy + r * 0.6, x + r * 0.3, y - r * 0.8, x, y); ctx.closePath();
    ctx.fillStyle = on ? DONE : '#fff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = ring || (on ? '#fff' : TODO_LINE); ctx.stroke();
    circle(ctx, x, cy, r * 0.38); ctx.fillStyle = on ? '#fff' : TODO_LINE; ctx.fill();
    return cy - r;
  }

  function draw() {
    if ((view && view.hidden) || !cv.clientWidth) return;            // nothing to draw while its page is not shown
    size(); followNow(); kick(); var k = scale(); land(k); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; dots = [];
    if (cv.style) { cv.style.touchAction = cam.z > 1.02 ? 'none' : 'pan-y'; }
    var reached = {}, head = null, current = -1;
    var paths = legs.map(function (g) { return screenPath(g, k); }), heading = 0, mode = null, lastAt = null;
    paths.forEach(function (pts, i) {                                                          // the whole route, light blue
      var st = STYLE[legs[i].mode];
      stroke(pts, TODO, BAND, []);
      stroke(pts, TODO_LINE, st.width, st.dash); if (st.ties) ties(pts, TODO_LINE);
    });
    legs.forEach(function (g, i) {                                                             // what is travelled, dark blue
      var st = STYLE[g.mode], pts = paths[i];
      var f = Math.max(0, Math.min(1, (t - g.start) / g.dur)); if (f <= 0) return;
      var done = partOf(pts, ease(f));
      stroke(done, DONE, BAND, []);
      stroke(done, DONE_LINE, st.width, st.dash); if (st.ties) ties(done, DONE_LINE);
      reached[g.from] = true; if (f >= 1) reached[g.to] = true;
      var h = headingOf(done.length > 1 ? done : pts.slice(0, 2), g.loop);
      lastAt = { at: done[done.length - 1], heading: h, mode: g.mode };
      if (f < 1 || (t - g.start - g.dur) < GAP) { head = done[done.length - 1]; current = i; heading = h; mode = g.mode; }
    });
    if (t >= total) { current = -1; if (lastAt) { head = lastAt.at; heading = lastAt.heading; mode = lastAt.mode; } }
    // destinations are pins, larger the more often they are reached (the trip's own destination largest), dark blue once
    // reached; the start and places only left from are dots. The next destination is ringed in orchid, steady (no glow or pulse).
    var next = current >= 0 && !legs[current].loop ? legs[current].to : null, boxes = [], all = Object.keys(places).map(function (n) { return places[n]; });
    if (ctx.setLineDash) ctx.setLineDash([]);
    legs.forEach(function (g) { var a = t - g.start - g.dur, p = places[g.to]; if (g.loop || still || a < 0 || a > 1.4 || !p) return;
      var q = project(p.lon, p.lat, k); circle(ctx, q[0], q[1], 10 + a * 38); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(224,92,216,' + (1 - a / 1.4).toFixed(2) + ')'; ctx.stroke(); });
    all.sort(function (a, b) { return a.rank - b.rank; }).forEach(function (p) {
      var q = project(p.lon, p.lat, k), on = !!reached[p.name]; p.x = q[0]; p.y = q[1];
      if (p.role !== 'destination') { circle(ctx, q[0], q[1], 5); ctx.fillStyle = on ? DONE : '#fff'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = on ? '#fff' : TODO_LINE; ctx.stroke();
        dots.push({ name: p.name, x: q[0], y: q[1] }); boxes.push([q[0] - 6, q[1] - 6, 12, 12]); p.top = q[1]; return; }
      var r = 7 + Math.min(3, p.arrivals - 1) * 1.3 + (p.main ? 2.5 : 0), isNext = p.name === next && !on;
      if (isNext) { circle(ctx, q[0], q[1] - r * 1.85, r + 5); ctx.lineWidth = 2.5; ctx.strokeStyle = RIDER; ctx.stroke(); }
      p.top = pin(q[0], q[1], r, on, isNext ? RIDER : null); dots.push({ name: p.name, x: q[0], y: q[1] - r * 1.6 }); boxes.push([q[0] - r, p.top, r * 2, q[1] - p.top]);
    });
    all.sort(function (a, b) { return (b.name === next) - (a.name === next) || b.rank - a.rank; }).forEach(function (p) {
      var on = !!reached[p.name];
      if (p.role === 'destination') tag(p.name, p.x, p.top - 4, { pill: true, size: p.main ? 15 : 13.5, weight: 700, color: on ? '#1d1622' : '#5a5060', ring: p.name === next && !on ? RIDER : p.main ? DONE : null }, boxes, p.name === next || p.main);
      else tag(p.name, p.x, p.y, { size: 11.5, weight: 600, color: '#5a5060' }, boxes, false);
    });
    if (cam.z >= 3) nearby(k, boxes);
    // the traveller, in the mode of the journey under way (and resting at the last place when the route is done)
    if (head && mode && !forced) marker(head[0], head[1], mode, heading, t * 9);   // no traveller on a picture
    overview(paths.length ? k : 0);
    if (seek && !dragging) seek.value = total ? Math.round(t / total * 1000) : 1000;
    caption(current);
    if (TA.onFrame && !forced) TA.onFrame();                            // the globe, when it is on (basemap.js)
  }

  // close in, the known cities nearby are named faintly for context, where there is room (none of the route's places)
  function nearby(k, boxes) {
    (window.TA_CITIES || []).forEach(function (c) {
      if (places[c[0]]) return; var lon = c[2] + 360 * Math.round((cam.lon - c[2]) / 360), q = project(lon, c[1], k);
      if (q[0] < 8 || q[0] > W - 8 || q[1] < 14 || q[1] > H - 8) return;
      var n = boxes.length; tag(c[0], q[0], q[1], { size: 11, weight: 500, color: 'rgba(90,80,96,.75)' }, boxes, false); if (boxes.length === n) return;
      circle(ctx, q[0], q[1], 2.5); ctx.fillStyle = 'rgba(90,80,96,.55)'; ctx.fill();
    });
  }
  // while zoomed in, a small view of the whole route with the part on screen outlined; a click there goes to that point
  function overview(k) {
    inset = null; if (!k || cam.z < 1.6 || forced) return;
    var w = W < 520 ? 92 : 168, h = Math.round(w * 0.62), x0 = 12, y0 = H - h - 12, kk = Math.min(w * 0.84 / (fit.spanLon * fit.cos), h * 0.78 / fit.spanLat),
        at = function (lon, lat) { return [x0 + w / 2 + (lon - fit.cLon) * fit.cos * kk, y0 + h / 2 - (lat - fit.cLat) * kk]; };
    inset = { x: x0, y: y0, w: w, h: h, kk: kk };
    if (ctx.setLineDash) ctx.setLineDash([]);
    rr(x0, y0, w, h, 10); ctx.fillStyle = 'rgba(255,255,255,.93)'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(29,22,34,.16)'; ctx.stroke();
    ctx.save(); rr(x0, y0, w, h, 10); ctx.clip();
    legs.forEach(function (g) { ctx.beginPath(); g.geo.forEach(function (p, i) { var q = at(p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
      ctx.lineWidth = 1.6; ctx.strokeStyle = t >= g.start + g.dur ? DONE : TODO_LINE; ctx.stroke(); });
    Object.keys(places).forEach(function (n) { var p = places[n], q = at(p.lon, p.lat); if (p.role !== 'destination') return; circle(ctx, q[0], q[1], 2.4); ctx.fillStyle = RIDER; ctx.fill(); });
    var sk = k * cam.z, a = at(cam.lon - W / 2 / (fit.cos * sk), cam.lat + H / 2 / sk), b = at(cam.lon + W / 2 / (fit.cos * sk), cam.lat - H / 2 / sk);
    var rw = Math.max(8, b[0] - a[0]), rh = Math.max(6, b[1] - a[1]), rx = (a[0] + b[0] - rw) / 2, ry = (a[1] + b[1] - rh) / 2;   // never smaller than a few pixels
    ctx.fillStyle = 'rgba(224,92,216,.14)'; ctx.fillRect(rx, ry, rw, rh); ctx.lineWidth = 1.5; ctx.strokeStyle = RIDER; ctx.strokeRect(rx, ry, rw, rh);
    ctx.restore();
  }
  function inInset(x, y) { return inset && x >= inset.x && x <= inset.x + inset.w && y >= inset.y && y <= inset.y + inset.h; }

  // ---- the destination tour: each destination in the order reached, its card open, then the whole route again ------
  function stopTour(quiet) {
    if (!tour) return; clearTimeout(tour.timer); tour = null; renderTourBtn();
    if (!quiet && nowEl) nowEl.textContent = 'Tour stopped.';
  }
  function tourStep() {
    var ds = dests(); if (!tour) return;
    if (tour.i >= ds.length) { stopTour(true); if (cardEl) cardEl.hidden = true; flyTo(fitFrame()); if (nowEl) nowEl.textContent = 'Tour complete: ' + ds.length + ' destination' + (ds.length === 1 ? '' : 's') + '.'; return; }
    var p = ds[tour.i]; placeCard(p.name);
    if (nowEl) nowEl.textContent = 'Destination ' + (tour.i + 1) + ' of ' + ds.length + ': ' + p.name + (p.arrivals > 1 ? ', reached ' + p.arrivals + ' times' : '');
    tour.i++; tour.timer = setTimeout(tourStep, 3200 / speed());
  }
  function startTour() { if (!dests().length) return; setPlaying(false); setFollow(false); tour = { i: 0, timer: 0 }; renderTourBtn(); tourStep(); }
  function renderTourBtn() { var b = destsEl && destsEl.querySelector && destsEl.querySelector('[data-tour]'); if (b) { b.textContent = tour ? 'Stop tour' : 'Tour'; b.setAttribute('aria-pressed', String(!!tour)); } }

  function caption(i) {
    if (i === shownLeg && !(i < 0 && t >= total)) return; shownLeg = i;
    Array.prototype.forEach.call((destsEl && destsEl.children) || [], function (b) { var n = b.getAttribute && b.getAttribute('data-dest'); if (n && b.classList) { b.classList.toggle('on', reachedAt(n)); b.classList.toggle('now', i >= 0 && legs[i].to === n && !legs[i].loop); } });
    Array.prototype.forEach.call((ticksEl && ticksEl.children) || [], function (b, j) { if (b.classList) { b.classList.toggle('on', legs[j] && t >= legs[j].start + legs[j].dur - 0.01); b.classList.toggle('now', j === i); } });
    if (!nowEl) return;
    if (i < 0) { nowEl.textContent = legs.length ? (!started ? 'The whole route is shown. Press Play to travel it.' : t >= total ? 'Route complete: ' + legs.length + ' journey' + (legs.length === 1 ? '' : 's') + '.' : 'Press Play to travel the route.') : ''; return; }
    nowEl.textContent = legText(i);
  }
  function route(g) { return g.loop ? 'around ' + g.from : g.from + ' to ' + g.to; }
  function legText(i) { var g = legs[i]; return 'Journey ' + (i + 1) + ' of ' + legs.length + ': ' + g.icon + ' ' + g.label + ', ' + route(g) + (g.when ? ', ' + g.when : '') + (g.planned ? ' (planned)' : ''); }
  function notes() {
    if (!notesEl) return;
    var html = '<span class="legend">' + Object.keys(STYLE).map(function (m) { var mo = TA.view().modeOf(m);
      return '<span><canvas class="mi" data-mode="' + m + '" width="30" height="30" aria-hidden="true"></canvas><i class="sw sw-' + m + '" aria-hidden="true"></i>' + esc(mo.label) + '</span>'; }).join('') +
      '<span><i class="sw sw-todo" aria-hidden="true"></i>Route to travel</span>' +
      '<span><i class="sw sw-hl" aria-hidden="true"></i>Travelled so far</span>' +
      '<span><i class="pin" aria-hidden="true"></i>Destination (larger when reached more often)</span><span><i class="dot" aria-hidden="true"></i>Start</span></span>' +
      '<span class="keys"><kbd>Space</kbd> play or pause <kbd>&larr;</kbd> <kbd>&rarr;</kbd> journey by journey <kbd>Home</kbd> from the start <kbd>F</kbd> full screen ' +
      '<kbd>+</kbd> <kbd>&minus;</kbd> zoom <kbd>0</kbd> whole route <kbd>Z</kbd> follow each journey <kbd>T</kbd> destination tour. Scroll, pinch or double click to zoom, drag to move. Click a place or a destination for its journeys.</span>';
    notesEl.innerHTML = html;
    if (skippedEl) { skippedEl.hidden = !skipped.length; skippedEl.textContent = skipped.length ? 'Not on the map yet, because the place is not in Traveler Ai\'s list: ' +
      skipped.map(function (l) { return (l.from || '?') + ' to ' + (l.to || '?'); }).join('; ') + '. Use a nearby city to see it.' : ''; }
    drawIcons(notesEl);
  }
  // ---- what the journeys shown add up to (app.js mapTotals, TA-ALG-09) --------------------------------------------
  function n(x) { return Number(x).toLocaleString(); }
  function D(k) { var u = window.TravelerAi && window.TravelerAi.units; return u ? u.fmt(k) : Math.round(k).toLocaleString() + ' km'; }   // a distance, in mi or km
  function UN() { var u = window.TravelerAi && window.TravelerAi.units; return u ? u.get() : 'km'; }
  function UV(k) { return Math.round(UN() === 'km' ? k : k * 0.621371); }   // a km figure as a number in the chosen unit
  function tile(big, lbl, sub, title) { return '<div class="tile"' + (title ? ' title="' + esc(title) + '"' : '') + '><b>' + esc(big) + '</b><span class="lbl">' + esc(lbl) + '</span>' + (sub ? '<span class="sub">' + esc(sub) + '</span>' : '') + '</div>'; }
  function totalsStrip() {
    if (!statsEl) return; var v = TA.view(), s = v.totals(shown);
    if (!s.journeys) { statsEl.innerHTML = s.planned ? tile(s.planned, 'planned', 'none travelled yet') : ''; return; }
    var modes = Object.keys(s.modes).sort(function (a, b) { return s.modes[b].km - s.modes[a].km; }), lg = s.longest, all = Math.max(1, s.km);
    statsEl.innerHTML = tile(n(s.journeys), s.journeys === 1 ? 'journey' : 'journeys', s.planned ? '+' + s.planned + ' planned' : '') +
      tile(D(s.km), 'travelled') +
      tile(s.aroundEarth.toFixed(s.aroundEarth < 10 ? 2 : 1) + '\u00d7', 'around the Earth') +
      tile(n(s.places), s.places === 1 ? 'place' : 'places') +
      (lg && lg.km ? tile(D(lg.km), 'longest', v.modeOf(lg.mode).icon + ' ' + lg.from + ' to ' + lg.to) : '') +
      '<div class="tile wide"><span class="mix">' + modes.map(function (m) { var mo = v.modeOf(m);
        return '<i class="mix-' + m + '" style="width:' + (100 * s.modes[m].km / all).toFixed(1) + '%" title="' + esc(mo.label + ': ' + D(s.modes[m].km)) + '"></i>'; }).join('') + '</span>' +
      '<span class="lbl">' + modes.map(function (m) { var mo = v.modeOf(m); return '<span>' + mo.icon + ' ' + esc(mo.label) + ' ' + D(s.modes[m].km) + '</span>'; }).join('') + '</span></div>';
  }
  // ---- outputs (Rev 7, 64h edit 20): one engine draws the route as a picture in four formats (story, square, landscape,
  // print), with the title, the numbers and the destinations; plus a summary to paste and the route as a file for Google
  // Earth (KML) or any map tool (GeoJSON). Everything is made on this device. Logged as TA-ALG-15.
  var FORMATS = { story: [1080, 1920, 'Story 9:16'], square: [1080, 1080, 'Square'], poster: [2400, 1600, 'Landscape 3:2'], print: [4961, 3508, 'Print A3, 300 dpi'] },
      FONT = 'Nunito, "Segoe UI", sans-serif', SERIF = 'Fraunces, Georgia, serif', outEl = $('#map-out'), outFmt = 'story';
  function info() {
    var v = TA.view(), s = v.totals(shown), trip = sel.options && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex].text : 'All journeys',
        when = yearSel && yearSel.value !== 'all' ? yearSel.value : s.years.length ? s.years[0] + (s.years.length > 1 ? '\u2013' + s.years[s.years.length - 1] : '') : '';
    return { title: trip === 'All journeys' ? 'My travels' : trip, when: when, s: s, ds: dests(), v: v };
  }
  function slug(x) { return String(x).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function baseName() { var o = info(); return 'traveler-ai-' + slug(o.title + (o.when ? '-' + o.when : '')); }
  function withRoute(fn) {                             // the whole route travelled, seen whole, for an output; then back as it was
    var keep = t, was = playing, kc = cam, kg = goal, kf = follow, r, made = legs.filter(function (g) { return !g.planned; }).pop(); setPlaying(false); follow = false;
    t = made ? Math.min(total, made.start + made.dur + GAP) : 0; shownLeg = -2;                       // planned journeys stay light blue
    try { r = fn(); } finally { forced = null; cam = kc; goal = kg; follow = kf; t = keep; shownLeg = -2; draw(); if (was) setPlaying(true); }
    return r;
  }
  function fitFont(c, text, max, size, weight, family) { var z = size; c.font = weight + ' ' + z + 'px ' + family;
    while ((c.measureText(text).width || 0) > max && z > size * 0.45) { z *= 0.93; c.font = weight + ' ' + z + 'px ' + family; } return z; }
  // one picture: header, map, numbers, destinations, footer; k scales the whole picture (a preview is k < 1)
  function render(fmt, k) {
    var f = FORMATS[fmt] || FORMATS.story, w = Math.round(f[0] * k), h = Math.round(f[1] * k), u = Math.min(w, h) / 1080, P = Math.round(70 * u),
        o = info(), p = document.createElement('canvas'), c = p.getContext && p.getContext('2d'); if (!c) return null;
    p.width = w; p.height = h; var wide = w > h * 1.2, tall = h > w * 1.2, y = P, L = { format: fmt, size: [f[0], f[1]] };
    c.fillStyle = '#f7f4f6'; c.fillRect(0, 0, w, h); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.fillStyle = '#a0308f'; c.font = '800 ' + 26 * u + 'px ' + FONT; c.fillText('TRAVELER AI', P, y + 24 * u); y += 24 * u + 22 * u;
    var ts = fitFont(c, o.title, w - 2 * P, (tall ? 92 : 76) * u, '600', SERIF); c.fillStyle = '#1d1622'; c.fillText(o.title, P, y + ts * 0.82); y += ts + 8 * u;
    if (o.when) { c.fillStyle = '#5a5060'; c.font = '700 ' + 30 * u + 'px ' + FONT; c.fillText(o.when, P, y + 26 * u); y += 30 * u; }
    y += 30 * u;
    var foot = 46 * u, gap = 30 * u, stats = [[n(o.s.journeys), o.s.journeys === 1 ? 'journey' : 'journeys'], [n(UV(o.s.km)), UN() === 'km' ? 'kilometres' : 'miles'],
      [String(o.ds.length), o.ds.length === 1 ? 'destination' : 'destinations'], [o.s.aroundEarth.toFixed(o.s.aroundEarth < 10 ? 2 : 1) + '\u00d7', 'around the Earth']], map, col;
    if (wide) { map = [P, y, (w - 2 * P) * 0.64, h - y - P - foot]; col = [map[0] + map[2] + 56 * u, y, w - P - (map[0] + map[2] + 56 * u), map[3]]; }
    else { var rows = Math.ceil(o.ds.length / 3), dh = tall ? Math.min(420, 60 + Math.max(1, rows) * 50) * u : 92 * u, sh = 150 * u; map = [P, y, w - 2 * P, h - y - P - foot - sh - dh - 2 * gap]; col = [P, map[1] + map[3] + gap, w - 2 * P, sh + gap + dh]; }
    L.map = map.map(Math.round);
    // the map, drawn by the map's own code at the size of the box (its labels and lines scale with the picture)
    if (legs.length) withRoute(function () { var sc = Math.max(0.2, u); forced = { w: Math.round(map[2] / sc), h: Math.round(map[3] / sc), dpr: sc }; cam = goal = fitFrame(); draw();
      c.save(); rr2(c, map[0], map[1], map[2], map[3], 26 * u); c.clip(); c.drawImage(cv, map[0], map[1], map[2], map[3]); c.restore(); });
    rr2(c, map[0], map[1], map[2], map[3], 26 * u); c.lineWidth = 2 * u; c.strokeStyle = 'rgba(29,22,34,.10)'; c.stroke();
    // the numbers: four across under the map, or down the side column of a landscape picture
    var x = col[0], yy = col[1], cw = wide ? col[2] : col[2] / 4, nb = (wide ? 58 : tall ? 64 : 52) * u;
    stats.forEach(function (st, i) {
      var sx = wide ? x : x + i * cw, sy = wide ? yy + i * (nb + 52 * u) : yy;
      c.fillStyle = '#0b3d91'; fitFont(c, st[0], cw - 34 * u, nb, '600', SERIF); c.fillText(st[0], sx, sy + nb * 0.82);
      c.fillStyle = '#5a5060'; c.font = '700 ' + 22 * u + 'px ' + FONT; c.fillText(st[1], sx, sy + nb + 22 * u);
    });
    L.stats = stats.map(function (st) { return st.join(' '); });
    // the destinations, in the order first reached, as pins with names; those that do not fit are counted
    var dy = wide ? yy + 4 * (nb + 52 * u) + 10 * u : yy + 150 * u + gap, dx = x, right = col[0] + col[2], bottom = col[1] + col[3], lh = 50 * u, shown2 = [];
    if (o.ds.length) {
      c.fillStyle = '#5a5060'; c.font = '800 ' + 20 * u + 'px ' + FONT; c.fillText('DESTINATIONS', dx, dy + 18 * u); dy += 34 * u;
      for (var i = 0; i < o.ds.length; i++) {
        var d = o.ds[i], label = d.name + (d.arrivals > 1 ? '  ' + d.arrivals + '\u00d7' : ''); c.font = '700 ' + 26 * u + 'px ' + FONT;
        var bw = (c.measureText(label).width || label.length * 14 * u) + 64 * u, more = o.ds.length - i;
        if (dx + bw > right) { dx = x; dy += lh; }
        if (dy + lh > bottom + 4 * u || (dy + 2 * lh > bottom + 4 * u && dx + bw + 150 * u > right && more > 1)) { c.fillStyle = '#5a5060'; c.font = '700 ' + 24 * u + 'px ' + FONT; c.fillText('+' + more + ' more', dx, dy + 30 * u); break; }
        rr2(c, dx, dy, bw, 40 * u, 20 * u); c.fillStyle = d.main ? '#0b3d91' : '#fff'; c.fill(); c.lineWidth = 2 * u; c.strokeStyle = d.main ? '#0b3d91' : 'rgba(11,61,145,.35)'; c.stroke();
        circle(c, dx + 22 * u, dy + 20 * u, 7 * u); c.fillStyle = d.main ? '#fff' : RIDER; c.fill();
        c.fillStyle = d.main ? '#fff' : '#1d1622'; c.fillText(label, dx + 40 * u, dy + 29 * u); shown2.push(d.name); dx += bw + 12 * u;
      }
    }
    L.destinations = shown2;
    c.fillStyle = '#8a8090'; c.font = '600 ' + 20 * u + 'px ' + FONT; c.fillText('Made on this device with Traveler Ai', P, h - P + 8 * u);
    return { canvas: p, layout: L };
  }
  function rr2(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  // the summary to paste with a post: title, numbers, destinations, the longest journey, hashtags
  function summaryText() {
    var o = info(), s = o.s, lg = s.longest, tags = ['travel'].concat(o.ds.map(function (d) { return slug(d.name).replace(/-/g, ''); })).filter(function (x, i, a) { return x && a.indexOf(x) === i; }).slice(0, 7);
    return [o.title + (o.when ? ' \u00b7 ' + o.when : ''),
      n(s.journeys) + (s.journeys === 1 ? ' journey' : ' journeys') + ' \u00b7 ' + D(s.km) + ' \u00b7 ' + s.aroundEarth.toFixed(2) + '\u00d7 around the Earth' + (s.planned ? ' \u00b7 ' + s.planned + ' planned' : ''),
      o.ds.length ? 'Destinations: ' + o.ds.map(function (d) { return d.name + (d.arrivals > 1 ? ' (' + d.arrivals + '\u00d7)' : ''); }).join(', ') : '',
      lg && lg.km ? 'Longest: ' + o.v.modeOf(lg.mode).icon + ' ' + lg.from + ' to ' + lg.to + ', ' + D(lg.km) : '',
      tags.map(function (x) { return '#' + x; }).join(' ')].filter(Boolean).join('\n');
  }
  // the route as data: each journey a line (split where it crosses the date line), each place a point
  function lonOf(x) { return ((x + 180) % 360 + 360) % 360 - 180; }
  function r4(x) { return Math.round(x * 1e4) / 1e4; }
  function lines(geo) {
    var pts = geo.filter(function (q, i) { return i % 4 === 0 || i === geo.length - 1; }), out = [[]];
    pts.forEach(function (q, i) {
      var a = [lonOf(q[0]), q[1]];
      if (i) { var b = out[out.length - 1][out[out.length - 1].length - 1];
        if (Math.abs(a[0] - b[0]) > 180) { var e = a[0] > b[0] ? -180 : 180, f = (e - b[0]) / (a[0] - 360 * Math.sign(a[0] - b[0]) - b[0]), m = b[1] + (a[1] - b[1]) * f;
          out[out.length - 1].push([e, r4(m)]); out.push([[-e, r4(m)]]); } }
      out[out.length - 1].push([r4(a[0]), r4(a[1])]);
    });
    return out;
  }
  function routeData() {
    var o = info(), f = legs.map(function (g) { var ls = lines(g.geo);
      return { type: 'Feature', properties: { kind: 'journey', mode: g.mode, from: g.from, to: g.to, date: g.leg.depart || '', planned: g.planned, km: Math.round(g.km) },
        geometry: g.loop ? { type: 'Point', coordinates: [r4(lonOf(g.geo[0][0])), r4(g.geo[0][1])] } : ls.length === 1 ? { type: 'LineString', coordinates: ls[0] } : { type: 'MultiLineString', coordinates: ls } }; });
    Object.keys(places).forEach(function (k) { var q = places[k];
      f.push({ type: 'Feature', properties: { kind: 'place', name: k, role: q.role, reached: q.arrivals, tripDestination: q.main }, geometry: { type: 'Point', coordinates: [r4(lonOf(q.lon)), r4(q.lat)] } }); });
    return { type: 'FeatureCollection', name: o.title + (o.when ? ' \u00b7 ' + o.when : ''), features: f };
  }
  function kml(d) {
    var x = function (v) { return String(v).replace(/[<>&"']/g, function (ch) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[ch]; }); },
        co = function (cs) { return cs.map(function (q) { return q[0] + ',' + q[1] + ',0'; }).join(' '); };
    return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>' + x(d.name) + '</name>' +
      '<Style id="done"><LineStyle><color>ff913d0b</color><width>4</width></LineStyle></Style><Style id="plan"><LineStyle><color>ffd89f5d</color><width>3</width></LineStyle></Style>' +
      '<Style id="dest"><IconStyle><color>ffd85ce0</color></IconStyle></Style>' +
      d.features.map(function (ft) { var p = ft.properties, g = ft.geometry;
        if (p.kind === 'place') return '<Placemark><name>' + x(p.name) + '</name>' + (p.role === 'destination' ? '<styleUrl>#dest</styleUrl>' : '') + '<description>' + x(p.role + (p.reached ? ', reached ' + p.reached : '')) + '</description><Point><coordinates>' + co([g.coordinates]) + '</coordinates></Point></Placemark>';
        var nm = p.from === p.to ? 'Around ' + p.from : p.from + ' to ' + p.to, body = g.type === 'Point' ? '<Point><coordinates>' + co([g.coordinates]) + '</coordinates></Point>'
          : '<MultiGeometry>' + (g.type === 'LineString' ? [g.coordinates] : g.coordinates).map(function (l) { return '<LineString><tessellate>1</tessellate><coordinates>' + co(l) + '</coordinates></LineString>'; }).join('') + '</MultiGeometry>';
        return '<Placemark><name>' + x(nm) + '</name><styleUrl>#' + (p.planned ? 'plan' : 'done') + '</styleUrl><description>' + x(p.mode + (p.date ? ', ' + p.date : '') + ', ' + D(p.km) + (p.planned ? ', planned' : '')) + '</description>' + body + '</Placemark>'; }).join('') +
      '</Document></kml>\n';
  }
  function save(blob, name) { var a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }
  function outMsg(text) { var m = $('#map-out-msg'); if (m) m.textContent = text; else if (nowEl) nowEl.textContent = text; }
  function picture(fmt, then) {
    var r = render(fmt, 1); if (!r || !r.canvas.toBlob) return; outMsg(fmt === 'print' ? 'Making the print file\u2026' : '');
    r.canvas.toBlob(function (b) { if (b) then(b, baseName() + '-' + fmt + '.png'); }, 'image/png');
  }
  function preview() {
    if (!outEl || outEl.hidden) return; var f = FORMATS[outFmt], r = render(outFmt, 420 / Math.max(f[0], f[1])), img = $('#map-out-preview');
    Array.prototype.forEach.call(outEl.querySelectorAll('[data-fmt]'), function (b) { b.setAttribute('aria-checked', String(b.getAttribute('data-fmt') === outFmt)); });
    if (img && r && r.canvas.toDataURL) { img.src = r.canvas.toDataURL('image/png'); img.alt = 'Preview: ' + f[2]; }
  }
  function openOut(on) {
    if (!outEl) return; outEl.hidden = !on; if (posterBtn) posterBtn.setAttribute('aria-expanded', String(on));
    if (on) { if (cardEl) cardEl.hidden = true; stopTour(true); var sh = outEl.querySelector('[data-out="share"]'); if (sh) sh.hidden = !(navigator.canShare && window.File); preview(); }
  }
  function output(what) {
    if (!legs.length) { outMsg('Add journeys between known places first: the outputs show the route.'); return; }
    if (what === 'save') picture(outFmt, function (b, name) { save(b, name); outMsg('Saved ' + name + '.'); });
    else if (what === 'share') picture(outFmt, function (b, name) { var file = new File([b], name, { type: 'image/png' }), d = { files: [file], title: info().title, text: summaryText() };
      if (navigator.canShare && navigator.canShare(d)) navigator.share(d).catch(function () {}); else { save(b, name); outMsg('Sharing is not offered here, so it was saved as ' + name + '.'); } });
    else if (what === 'copy') { var tx = summaryText();
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(tx).then(function () { outMsg('Summary copied.'); }, function () { outMsg(tx); }); else outMsg(tx); }
    else if (what === 'kml') { save(new Blob([kml(routeData())], { type: 'application/vnd.google-earth.kml+xml' }), baseName() + '.kml'); outMsg('Saved ' + baseName() + '.kml: open it in Google Earth.'); }
    else if (what === 'geojson') { save(new Blob([JSON.stringify(routeData(), null, 1)], { type: 'application/geo+json' }), baseName() + '.geojson'); outMsg('Saved ' + baseName() + '.geojson.'); }
  }
  // every <canvas class="mi" data-mode> in root shows the same traveller the map does (legend, travel log, trip page)
  function drawIcons(root) {
    var list = root && root.querySelectorAll ? root.querySelectorAll('canvas.mi') : [];
    Array.prototype.forEach.call(list || [], function (c) {
      var x = c.getContext && c.getContext('2d'); if (!x) return;
      var px = +(c.getAttribute('data-size') || c.getAttribute('width')) || 30, r = window.devicePixelRatio || 1;
      c.setAttribute('data-size', px); c.width = px * r; c.height = px * r; c.style.width = px + 'px'; c.style.height = px + 'px';
      x.setTransform(r, 0, 0, r, 0, 0); traveller(x, c.getAttribute('data-mode'), px / 2, px / 2, 0, 0.8, px / 25);
    });
  }

  // ---- the timeline: a tick per journey; step journey by journey; drag to any point ------------------------------
  function ticks() {
    if (!ticksEl) return;
    ticksEl.innerHTML = legs.map(function (g, i) { return '<button type="button" tabindex="-1" data-tick="' + i + '" style="left:' + (total ? 100 * (g.start + g.dur) / total : 0).toFixed(2) + '%" title="' +
      esc((i + 1) + '. ' + g.icon + ' ' + route(g) + (g.when ? ', ' + g.when : '')) + '"></button>'; }).join('');
  }
  function doneUpTo() { var k = -1; legs.forEach(function (g, i) { if (t >= g.start + g.dur - 0.01) k = i; }); return k; }
  function stepTo(i) {                           // show journeys up to i travelled, paused there (-1: the start)
    if (!legs.length) return; setPlaying(false); started = true;
    i = Math.max(-1, Math.min(legs.length - 1, i)); t = i < 0 ? 0 : legs[i].start + legs[i].dur; shownLeg = -2; draw();
    if (nowEl) nowEl.textContent = i < 0 ? 'At the start of the route.' : legText(i);
  }
  function next() { stepTo(doneUpTo() + 1); }
  function prev() { var k = doneUpTo(); stepTo(k >= 0 && t > legs[k].start + legs[k].dur + 0.05 ? k : k - 1); }
  // ---- a place: its journeys, each one to play from there ---------------------------------------------------------
  function dotAt(x, y) { var best = null, bd = 16; dots.forEach(function (d) { var e = Math.hypot(d.x - x, d.y - y); if (e < bd) { bd = e; best = d; } }); return best; }
  function placeCard(name) {
    if (!cardEl) return; var v = TA.view(), nm = function (p) { var q = v.place(p); return q ? q[0] : String(p || '').trim(); };
    var here = shown.filter(function (l) { return nm(l.from) === name || nm(l.to) === name; }), done = here.filter(function (l) { return v.legWhen(l) === 'past'; });
    var dates = here.map(function (l) { return l.depart; }).filter(Boolean).sort(), p = places[name];
    var role = !p ? '' : p.role === 'start' ? 'Where the route starts' : p.role === 'destination' ? (p.main ? 'The trip\'s destination' : 'Destination') + (p.arrivals > 1 ? ', reached ' + p.arrivals + ' times' : '') : 'Left from on the way';
    if (p) flyTo(framePlace(name));
    cardEl.innerHTML = '<button type="button" class="tm-x" data-card-close aria-label="Close">&times;</button><h4>' + esc(name) + '</h4>' + (role ? '<p class="tm-role">' + esc(role) + '</p>' : '') +
      '<p class="small">' + here.length + ' journey' + (here.length === 1 ? '' : 's') + (done.length < here.length ? ' (' + (here.length - done.length) + ' planned)' : '') +
      (dates.length ? ' &middot; ' + esc(v.fmtDate(dates[0])) + (dates.length > 1 ? ' to ' + esc(v.fmtDate(dates[dates.length - 1])) : '') : '') + '</p><ul>' +
      here.slice(0, 8).map(function (l) { var mo = v.modeOf(l.mode); return '<li><span>' + mo.icon + ' ' + esc(nm(l.from) + ' to ' + nm(l.to)) + ' <span class="small">' + esc(v.fmtDate(l.depart)) + '</span></span>' +
        '<button type="button" class="link" data-map-leg="' + esc(l.id) + '">Play</button></li>'; }).join('') + '</ul>' + (here.length > 8 ? '<p class="small">and ' + (here.length - 8) + ' more in the travel log.</p>' : '') + (TA.tripDetail ? '<p class="small tm-more">Trip plan details below the map.</p>' : '');
    cardEl.hidden = false;
    if (TA.tripDetail) TA.tripDetail(name);           // the trip plan details under the map, open at this place (tripdetail.js, edit 26)
  }
  // ---- nothing to show: say why, and how to start -----------------------------------------------------------------
  function emptyState() {
    if (!emptyEl) return; var db = TA.view().db, filtered = shown.length === 0 && db.legs.length > 0;
    emptyEl.hidden = legs.length > 0; if (view && view.classList) view.classList.toggle('is-empty', !legs.length);
    if (legs.length) return;
    emptyEl.innerHTML = filtered
      ? '<h4>Nothing here for this choice</h4><p>No journeys for this trip and year.</p><div class="tm-acts"><button type="button" class="btn small" data-empty="all">Show every journey</button></div>'
      : shown.length ? '<h4>These places are not on the map yet</h4><p>Traveler Ai does not know where they are. Edit a journey to use a nearby city.</p>'
      : '<h4>Your travels, on one map</h4><p>Add a journey, scan a boarding pass or a Wallet pass, or bring in old trips. Every journey is played here in date order.</p>' +
        '<div class="tm-acts"><button type="button" class="btn small" data-empty="leg">Add a journey</button><button type="button" class="btn small ghost" data-empty="scan">Scan a boarding pass</button>' +
        '<button type="button" class="btn small ghost" data-empty="csv">Import old trips</button><button type="button" class="link" data-empty="sample">or try the sample trips</button></div>';
  }

  // ---- playback --------------------------------------------------------------------------------------------------
  function speed() { return parseFloat(speedSel && speedSel.value) || 1; }
  function setPlaying(on) {
    playing = on && legs.length > 0;
    if (playBtn) { playBtn.textContent = playing ? 'Pause' : (started && t >= total ? 'Replay' : 'Play'); playBtn.setAttribute('aria-pressed', String(playing)); }
    if (playing) { last = performance.now(); requestAnimationFrame(tick); }
  }
  function tick(now) {
    if (!playing) return;
    var dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    t = Math.min(total, t + dt * speed()); camStep(dt); draw();
    if (t >= total) { setPlaying(false); draw(); kick(); return; }
    if (view && view.hidden) { setPlaying(false); return; }               // stop when the tab is left; Play resumes
    requestAnimationFrame(tick);
  }
  function restart() { t = 0; shownLeg = -2; draw(); setPlaying(true); }
  function show() {                     // on opening the tab: play from the start, or show the whole route when motion is reduced
    started = true;
    if (still) { t = total; shownLeg = -2; setPlaying(false); draw(); } else restart();
  }

  function fillTrips() {
    var db = TA.view().db, cur = sel.value || 'all';
    var trips = db.trips.filter(function (x) { return db.legs.some(function (l) { return l.tripId === x.id; }); });
    sel.innerHTML = '<option value="all">All journeys</option>' + trips.map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.name) + '</option>'; }).join('');
    sel.value = cur === 'all' || trips.some(function (x) { return x.id === cur; }) ? cur : 'all';
    if (!yearSel) return; var yc = yearSel.value || 'all', ys = {};
    db.legs.forEach(function (l) { if (/^\d{4}/.test(l.depart || '') && (sel.value === 'all' || l.tripId === sel.value)) ys[l.depart.slice(0, 4)] = 1; });
    ys = Object.keys(ys).sort().reverse();
    yearSel.innerHTML = '<option value="all">Every year</option>' + ys.map(function (y) { return '<option>' + y + '</option>'; }).join('');
    yearSel.value = ys.indexOf(yc) >= 0 ? yc : 'all';
  }

  TA.onRender = function () {
    fillTrips();
    if (build(false)) { t = still || !started ? total : Math.min(t, total); shownLeg = -2; if (!playing) setPlaying(false); }
    draw();
  };
  TA.onTab = function (id) { if (id === 'tab-map') { build(false); if (jumped) { jumped = false; draw(); if (!still && t < total) setPlaying(true); } else show(); } else setPlaying(false); };
  var jumped = false;                                // a journey picked from the log: the page change must not restart the route
  function toPage() { if (window.location && location.hash !== '#map') { location.hash = '#map'; return true; } return false; }   // the Travel Map page
  TA.showMap = function (tripId) { if (tripId && tripId !== 'all' && TA.mapOwn) TA.mapOwn(); fillTrips(); sel.value = tripId || 'all'; build(true); toPage(); show(); };
  // "Plan on the map" (Logan 2026-12-07 04:28Z: "change this to a plan on the map feature and button, remove animation unitl
  // the trip is finalized"): an upcoming trip opens on the map still, the whole route drawn and no animation, with the add
  // form (maptools.js) open on that trip. Play and Preview from (any journey) play it at any time; "Play route on map" once the trip has started.
  TA.planOnMap = function (tripId) {
    fillTrips(); sel.value = tripId && sel.querySelector && sel.querySelector('option[value="' + String(tripId).replace(/"/g, '') + '"]') ? tripId : 'all';
    build(true); jumped = toPage(); started = true; shownLeg = -2; t = total; setPlaying(false); draw();
    if (TA.mapPlan) TA.mapPlan();
  };
  TA.playLeg = function (legId) {                    // a journey from the travel log: its trip's route, from that journey
    var l = TA.view().db.legs.filter(function (x) { return x.id === legId; })[0]; if (!l) return;
    fillTrips(); var want = l.tripId && sel.querySelector && sel.querySelector('option[value="' + String(l.tripId).replace(/"/g, '') + '"]') ? l.tripId : 'all';
    sel.value = want; build(true); jumped = toPage();
    var i = -1; legs.forEach(function (g, k) { if (g.leg.id === legId) i = k; });
    started = true; shownLeg = -2;
    if (i < 0) { t = total; setPlaying(false); draw(); if (nowEl) nowEl.textContent = 'This journey is not on the map: one of its places is not in Traveler Ai\'s list yet.'; return; }
    t = legs[i].start; draw(); if (still) { t = legs[i].start + legs[i].dur; draw(); } else setPlaying(true);
    if (cv.scrollIntoView) cv.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
  };
  TA.drawIcons = drawIcons;
  TA._place = placeCard;                            // a place's card by name (TA-ALG-10 log)
  TA._outputs = function () {                       // what each output holds (TA-ALG-15 log)
    var d = routeData(), L = {};
    Object.keys(FORMATS).forEach(function (f) { var r = render(f, 1); L[f] = r && r.layout; });
    return { summary: summaryText(), file: baseName(), layouts: L, geojson: { name: d.name, features: d.features.map(function (ft) { var g = ft.geometry;
      return [ft.properties.kind, ft.properties.name || ft.properties.from + ' to ' + ft.properties.to, g.type, g.type === 'Point' ? g.coordinates : g.type === 'LineString' ? g.coordinates.length + ' points' : g.coordinates.map(function (l) { return l.length; }).join('+') + ' points'].join(' | '); }) },
      kml: (kml(d).match(/<name>[^<]*<\/name>/g) || []).map(function (m) { return m.slice(6, -7); }) };
  };
  // the engine, for the globe (basemap.js): state to draw from, and what its map can ask for
  TA._engine = function () { return { legs: legs, places: places, t: t, cam: cam, cos: fit ? fit.cos : 1, scale: scale, ease: ease, current: current0(), reachedAt: reachedAt }; };
  TA._engineAct = { place: placeCard, redraw: function () { shownLeg = -2; draw(); },
    manual: function (lon, lat, z) { setFollow(false); cam = { lon: lon, lat: lat, z: Math.max(0.7, Math.min(ZMAX, z)) }; goal = { lon: cam.lon, lat: cam.lat, z: cam.z }; } };
  function current0() { for (var i = 0; i < legs.length; i++) { var g = legs[i]; if (t >= g.start && (t - g.start - g.dur) < GAP && t < total) return i; } return -1; }
  TA._mapView = function () {                       // the destinations and where the camera is going (TA-ALG-14 log)
    var r = function (x, d) { return Math.round(x * d) / d; };
    return { destinations: dests().map(function (p) { return { name: p.name, reached: p.arrivals, main: p.main }; }), start: home,
      camera: { lon: r(goal.lon, 100), lat: r(goal.lat, 100), zoom: r(goal.z, 10), follow: follow }, touring: !!tour };
  };

  sel.addEventListener('change', function () { fillTrips(); build(true); show(); });
  // Preview from (Logan 2026-12-07 06:37Z: "allow for trip preview animations to be made at any part of the trip under the
  // travel map"): any trip, upcoming or done, plays its route from the journey picked here
  var fromSel = document.getElementById('map-from');
  function fillFrom() { if (!fromSel) return; fromSel.hidden = legs.length < 2;
    fromSel.innerHTML = '<option value="">Preview from…</option>' + legs.map(function (g, i) { return '<option value="' + i + '">' + (i + 1) + '. ' + esc(g.from) + ' → ' + esc(g.to) + (g.when ? ', ' + esc(g.when) : '') + (g.planned ? ' (planned)' : '') + '</option>'; }).join(''); }
  if (fromSel) fromSel.addEventListener('change', function () { var i = parseInt(fromSel.value, 10); fromSel.value = ''; if (!(i >= 0 && legs[i])) return;
    stopTour(true); started = true; shownLeg = -2; t = legs[i].start; draw(); if (still) { t = legs[i].start + legs[i].dur; draw(); } else setPlaying(true);
    if (nowEl) nowEl.textContent = legText(i); });
  if (yearSel) yearSel.addEventListener('change', function () { build(true); show(); });
  if (posterBtn) posterBtn.addEventListener('click', function () { openOut(!outEl || outEl.hidden); });
  if (outEl) outEl.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-fmt],[data-out]'); if (!b) return;
    if (b.getAttribute('data-fmt')) { outFmt = b.getAttribute('data-fmt'); preview(); } else if (b.getAttribute('data-out') === 'close') openOut(false); else output(b.getAttribute('data-out'));
  });
  if (prevBtn) prevBtn.addEventListener('click', prev);
  if (nextBtn) nextBtn.addEventListener('click', next);
  if (seek) {
    seek.addEventListener('input', function () { if (!legs.length) return; dragging = true; if (playing) setPlaying(false); started = true; t = total * (+seek.value || 0) / 1000; shownLeg = -2; draw(); });
    seek.addEventListener('change', function () { dragging = false; });
  }
  if (ticksEl) ticksEl.addEventListener('click', function (e) { var b = e.target && e.target.closest && e.target.closest('[data-tick]'); if (b) stepTo(+b.getAttribute('data-tick')); });
  if (keyBtn) keyBtn.addEventListener('click', function () { var open = notesEl.hidden; notesEl.hidden = !open; keyBtn.setAttribute('aria-expanded', String(open)); if (open) drawIcons(notesEl); });
  function fullScreen() { if (!view.requestFullscreen) return; if (document.fullscreenElement) document.exitFullscreen(); else view.requestFullscreen().catch(function () {}); }
  if (fullBtn) fullBtn.addEventListener('click', fullScreen);
  document.addEventListener('fullscreenchange', function () { if (fullBtn) fullBtn.textContent = document.fullscreenElement === view ? 'Exit full screen' : 'Full screen'; draw(); });
  var ptrs = {}, moved = false;
  cv.addEventListener('click', function (e) {
    if (moved) { moved = false; return; } stopTour(false); var x = e.offsetX, y = e.offsetY, d;
    if (inInset(x, y)) { flyTo({ lon: fit.cLon + (x - inset.x - inset.w / 2) / (fit.cos * inset.kk), lat: fit.cLat - (y - inset.y - inset.h / 2) / inset.kk, z: Math.max(goal.z, 2) }); setFollow(false); return; }
    if ((d = dotAt(x, y))) placeCard(d.name); else if (cardEl) cardEl.hidden = true;
  });
  cv.addEventListener('mousemove', function (e) { cv.style.cursor = dotAt(e.offsetX, e.offsetY) || inInset(e.offsetX, e.offsetY) ? 'pointer' : cam.z > 1.02 ? 'grab' : ''; });
  cv.addEventListener('wheel', function (e) { if (!legs.length) return; e.preventDefault(); var d = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    zoomBy(Math.exp(-Math.max(-300, Math.min(300, d)) * 0.0022), e.offsetX, e.offsetY, true); }, { passive: false });
  cv.addEventListener('dblclick', function (e) { e.preventDefault(); zoomBy(e.shiftKey ? 0.5 : 2.2, e.offsetX, e.offsetY, false); });
  cv.addEventListener('pointerdown', function (e) { if (e.button > 0) return; if (tour) stopTour(false); ptrs[e.pointerId] = [e.offsetX, e.offsetY]; moved = false;
    if (cv.setPointerCapture) try { cv.setPointerCapture(e.pointerId); } catch (x) { /* already released */ } });
  cv.addEventListener('pointermove', function (e) {
    var p = ptrs[e.pointerId], ids = Object.keys(ptrs); if (!p) return;
    if (ids.length === 1) { var dx = e.offsetX - p[0], dy = e.offsetY - p[1]; if (!moved && Math.hypot(dx, dy) < 4) return; if (!moved) { moved = true; setFollow(false); } pan(dx, dy); cv.style.cursor = 'grabbing'; }
    else if (ids.length === 2) { var o = ptrs[ids[0] === String(e.pointerId) ? ids[1] : ids[0]], d0 = Math.hypot(p[0] - o[0], p[1] - o[1]), d1 = Math.hypot(e.offsetX - o[0], e.offsetY - o[1]);
      if (d0 > 0) { moved = true; zoomBy(d1 / d0, (e.offsetX + o[0]) / 2, (e.offsetY + o[1]) / 2, true); } }
    ptrs[e.pointerId] = [e.offsetX, e.offsetY];
  });
  ['pointerup', 'pointercancel'].forEach(function (n) { cv.addEventListener(n, function (e) { delete ptrs[e.pointerId]; cv.style.cursor = ''; }); });
  if (zinBtn) zinBtn.addEventListener('click', function () { zoomBy(1.8); });
  if (zoutBtn) zoutBtn.addEventListener('click', function () { zoomBy(1 / 1.8); });
  if (fitBtn) fitBtn.addEventListener('click', function () { if (cardEl) cardEl.hidden = true; flyTo(fitFrame()); });
  if (followBtn) followBtn.addEventListener('click', function () { setFollow(!follow); if (!follow) return; draw(); if (!legs.length || legAt() < 0) flyTo(fitFrame()); });
  if (destsEl) destsEl.addEventListener('click', function (e) {
    var c = e.target.closest ? e.target : null, b;
    if (c && c.closest('[data-tour]')) { if (tour) stopTour(false); else startTour(); }
    else if (c && (b = c.closest('[data-dest]'))) { stopTour(true); placeCard(b.getAttribute('data-dest')); }
  });
  if (cardEl) cardEl.addEventListener('click', function (e) { if (e.target.closest('[data-card-close]')) cardEl.hidden = true; });
  if (emptyEl) emptyEl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-empty]'); if (!b) return; var w = b.getAttribute('data-empty');
    if (w === 'all') { sel.value = 'all'; if (yearSel) yearSel.value = 'all'; fillTrips(); build(true); show(); }
    else { var el = { leg: '#new-leg', scan: '#scan-pass', csv: '#import-csv', sample: '#load-sample' }[w], x = el && $(el); if (x) x.click(); }
  });
  document.addEventListener('keydown', function (e) {     // only while the map is on screen, and not while typing or in a dialog
    if (e.ctrlKey || e.metaKey || e.altKey || !cv.offsetParent && document.fullscreenElement !== view) return;
    var tg = e.target && e.target.tagName, d = document.getElementById('dlg');
    if (/^(INPUT|SELECT|TEXTAREA|BUTTON|SUMMARY)$/.test(tg || '') && !(tg === 'INPUT' && e.target.type === 'range') || (d && d.open)) return;
    var k = e.key;
    if (k === ' ') { e.preventDefault(); if (playBtn) playBtn.click(); }
    else if (k === 'ArrowRight') { e.preventDefault(); next(); } else if (k === 'ArrowLeft') { e.preventDefault(); prev(); }
    else if (k === 'Home') { e.preventDefault(); restart(); } else if (k === 'f' || k === 'F') fullScreen();
    else if (k === 'Escape') { if (cardEl) cardEl.hidden = true; openOut(false); }
    else if (k === '+' || k === '=') zoomBy(1.8); else if (k === '-' || k === '_') zoomBy(1 / 1.8);
    else if (k === '0') flyTo(fitFrame()); else if (k === 't' || k === 'T') { if (tour) stopTour(false); else startTour(); } else if (k === 'z' || k === 'Z') { if (followBtn) followBtn.click(); else setFollow(!follow); }
  });
  if (playBtn) playBtn.addEventListener('click', function () { stopTour(true); started = true; if (playing) setPlaying(false); else if (t >= total) restart(); else setPlaying(true); });
  if (restartBtn) restartBtn.addEventListener('click', restart);
  window.addEventListener('resize', function () { draw(); });

  fillTrips(); build(true); t = total; draw(); drawIcons(document);
})();
