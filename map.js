// Traveler Ai route map (Logan 2026-12-04: "an animation feature that shows the travel from one location to the next,
// animated by the type of travel and highlights the route traveled"). It plays a trip's journeys in date order: each one
// is drawn in the style of its mode, a marker moves along it, and the part already travelled is highlighted.
// Rev 2 (Logan 2026-12-04, through the project coordinator): the marker is the traveller in the mode of travel (a plane,
// a train, a boat, a bicycle, a car, or on foot), the whole route is highlighted light blue before it is travelled and
// turns dark blue as it is travelled, and every destination is a dot on the map.
// Rev 4 (Logan 08:32Z: "next clean the travel map site and app (to match) ... 1000x functionality and user experience"):
// one stage with its controls on it; a timeline to drag, with a tick per journey; step journey by journey; keyboard
// (Space, arrows, Home, F); full screen; click a place for its journeys; an empty state that gets you started; a sharper
// poster drawn at poster size. The Windows app shows the same page.
// Rev 3 (the Travel Map page redesign, 64h edit 14): a year to play on its own, a totals strip for what is shown (distance,
// times around the Earth, places, the longest journey, a rough carbon figure, distance by mode), and a poster of the
// route to save as a picture, made on this device.
// It draws from cities.js and world.js on this page. Nothing is fetched and nothing leaves the device.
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
      cardEl = $('#map-card'), emptyEl = $('#map-empty'), skippedEl = $('#map-skipped'), dots = [], dragging = false, forced = null;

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
    fitBounds();
    notes();
    totalsStrip();
    ticks();
    emptyState();
    if (cardEl) cardEl.hidden = true;
    return true;
  }

  function fitBounds() {
    var lo = Infinity, hi = -Infinity, la = Infinity, ha = -Infinity;
    legs.forEach(function (g) { g.geo.forEach(function (p) { lo = Math.min(lo, p[0]); hi = Math.max(hi, p[0]); la = Math.min(la, p[1]); ha = Math.max(ha, p[1]); }); });
    if (!legs.length) { lo = -170; hi = 190; la = -50; ha = 75; }
    var cLon = (lo + hi) / 2, cLat = (la + ha) / 2, spanLon = Math.max(hi - lo, 6), spanLat = Math.max(ha - la, 4);
    fit = { cLon: cLon, cLat: cLat, spanLon: spanLon, spanLat: spanLat, cos: Math.max(0.35, Math.cos(rad(Math.max(-70, Math.min(70, cLat))))) };
  }
  function scale() { return Math.min(W * 0.8 / (fit.spanLon * fit.cos), H * 0.7 / fit.spanLat); }
  function project(lon, lat, k) { return [W / 2 + (lon - fit.cLon) * fit.cos * k, H / 2 - (lat - fit.cLat) * k]; }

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
  window.TravelerAiDraw = { traveller: traveller, colors: { todo: TODO, todoLine: TODO_LINE, done: DONE, doneLine: DONE_LINE } };   // the home page's globe draws the same travellers
  function marker(x, y, mode, heading, p) {
    if (ctx.setLineDash) ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(x, y, 18, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = DONE; ctx.stroke();
    traveller(ctx, mode, x, y, heading, p, 1.25);
  }

  function land(k) {
    ctx.fillStyle = SEA; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(43, 123, 191, .08)'; ctx.lineWidth = 1; if (ctx.setLineDash) ctx.setLineDash([]);
    var step = fit.spanLon > 120 ? 30 : fit.spanLon > 30 ? 10 : fit.spanLon > 8 ? 2 : 1;
    for (var lon = Math.floor((fit.cLon - 400) / step) * step; lon <= fit.cLon + 400; lon += step) { var x = project(lon, 0, k)[0]; if (x < 0 || x > W) continue; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (var lat = -80; lat <= 80; lat += step) { var y = project(0, lat, k)[1]; if (y < 0 || y > H) continue; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    (window.TA_WORLD || []).forEach(function (poly) {
      [-360, 0, 360].forEach(function (off) {
        ctx.beginPath(); poly.forEach(function (p, i) { var q = project(p[0] + off, p[1], k); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
        ctx.closePath(); ctx.fillStyle = LAND; ctx.fill(); ctx.strokeStyle = COAST; ctx.lineWidth = 1; ctx.stroke();
      });
    });
  }
  function label(text, x, y, strong) {
    ctx.font = (strong ? '600 ' : '') + '12px system-ui, -apple-system, Segoe UI, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(255,255,255,.9)'; if (ctx.setLineDash) ctx.setLineDash([]);
    ctx.strokeText(text, x + 8, y - 9); ctx.fillStyle = strong ? '#1d1622' : '#5a5060'; ctx.fillText(text, x + 8, y - 9);
  }

  function draw() {
    if ((view && view.hidden) || !cv.clientWidth) return;            // nothing to draw while its page is not shown
    size(); var k = scale(); land(k); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; dots = [];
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
    // every place is a dot: dark blue once reached, white ringed light blue before; the next destination is ringed
    var seen = {}, next = current >= 0 ? legs[current].to : null;
    legs.forEach(function (g) {
      [[g.from, g.geo[0]], [g.to, g.geo[g.geo.length - 1]]].forEach(function (c) {
        if (seen[c[0]]) return; seen[c[0]] = true; var p = project(c[1][0], c[1][1], k), on = reached[c[0]]; dots.push({ name: c[0], x: p[0], y: p[1] });
        if (ctx.setLineDash) ctx.setLineDash([]);
        if (c[0] === next && !on) { ctx.beginPath(); ctx.arc(p[0], p[1], 10, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = TODO_LINE; ctx.stroke(); }
        ctx.beginPath(); ctx.arc(p[0], p[1], 6, 0, Math.PI * 2); ctx.fillStyle = on ? DONE : '#fff'; ctx.fill();
        ctx.lineWidth = 2.5; ctx.strokeStyle = on ? '#fff' : TODO_LINE; ctx.stroke();
        label(c[0], p[0], p[1], on);
      });
    });
    // the traveller, in the mode of the journey under way (and resting at the last place when the route is done)
    if (head && mode) marker(head[0], head[1], mode, heading, t * 9);
    if (seek && !dragging) seek.value = total ? Math.round(t / total * 1000) : 1000;
    caption(current);
  }

  function caption(i) {
    if (i === shownLeg && !(i < 0 && t >= total)) return; shownLeg = i;
    Array.prototype.forEach.call((ticksEl && ticksEl.children) || [], function (b, j) { if (b.classList) { b.classList.toggle('on', legs[j] && t >= legs[j].start + legs[j].dur - 0.01); b.classList.toggle('now', j === i); } });
    if (!nowEl) return;
    if (i < 0) { nowEl.textContent = legs.length ? (!started ? 'The whole route is shown. Press Play to travel it.' : t >= total ? 'Route complete: ' + legs.length + ' journey' + (legs.length === 1 ? '' : 's') + '.' : 'Press Play to travel the route.') : ''; return; }
    var g = legs[i];
    nowEl.textContent = 'Journey ' + (i + 1) + ' of ' + legs.length + ': ' + g.icon + ' ' + g.label + ', ' + (g.loop ? 'around ' + g.from : g.from + ' to ' + g.to) +
      (g.when ? ', ' + g.when : '') + (g.planned ? ' (planned)' : '');
  }
  function notes() {
    if (!notesEl) return;
    var html = '<span class="legend">' + Object.keys(STYLE).map(function (m) { var mo = TA.view().modeOf(m);
      return '<span><canvas class="mi" data-mode="' + m + '" width="30" height="30" aria-hidden="true"></canvas><i class="sw sw-' + m + '" aria-hidden="true"></i>' + esc(mo.label) + '</span>'; }).join('') +
      '<span><i class="sw sw-todo" aria-hidden="true"></i>Route to travel</span>' +
      '<span><i class="sw sw-hl" aria-hidden="true"></i>Travelled so far</span>' +
      '<span><i class="dot" aria-hidden="true"></i>Destination</span></span>' +
      '<span class="keys"><kbd>Space</kbd> play or pause <kbd>&larr;</kbd> <kbd>&rarr;</kbd> journey by journey <kbd>Home</kbd> from the start <kbd>F</kbd> full screen. Click a place for its journeys.</span>';
    notesEl.innerHTML = html;
    if (skippedEl) { skippedEl.hidden = !skipped.length; skippedEl.textContent = skipped.length ? 'Not on the map yet, because the place is not in Traveler Ai\'s list: ' +
      skipped.map(function (l) { return (l.from || '?') + ' to ' + (l.to || '?'); }).join('; ') + '. Use a nearby city to see it.' : ''; }
    drawIcons(notesEl);
  }
  // ---- what the journeys shown add up to (app.js mapTotals, TA-ALG-09) --------------------------------------------
  function n(x) { return Number(x).toLocaleString(); }
  function tile(big, lbl, sub, title) { return '<div class="tile"' + (title ? ' title="' + esc(title) + '"' : '') + '><b>' + esc(big) + '</b><span class="lbl">' + esc(lbl) + '</span>' + (sub ? '<span class="sub">' + esc(sub) + '</span>' : '') + '</div>'; }
  function totalsStrip() {
    if (!statsEl) return; var v = TA.view(), s = v.totals(shown);
    if (!s.journeys) { statsEl.innerHTML = s.planned ? tile(s.planned, 'planned', 'none travelled yet') : ''; return; }
    var modes = Object.keys(s.modes).sort(function (a, b) { return s.modes[b].km - s.modes[a].km; }), lg = s.longest, all = Math.max(1, s.km);
    statsEl.innerHTML = tile(n(s.journeys), s.journeys === 1 ? 'journey' : 'journeys', s.planned ? '+' + s.planned + ' planned' : '') +
      tile(n(s.km) + ' km', n(s.miles) + ' miles') +
      tile(s.aroundEarth.toFixed(s.aroundEarth < 10 ? 2 : 1) + '\u00d7', 'around the Earth') +
      tile(n(s.places), s.places === 1 ? 'place' : 'places') +
      (lg && lg.km ? tile(n(lg.km) + ' km', 'longest', v.modeOf(lg.mode).icon + ' ' + lg.from + ' to ' + lg.to) : '') +
      tile((Math.round(s.co2Kg / 100) / 10).toLocaleString() + ' t', 'CO2e', 'a rough guide', 'Typical kg of CO2e per passenger-km for each way of travelling') +
      '<div class="tile wide"><span class="mix">' + modes.map(function (m) { var mo = v.modeOf(m);
        return '<i class="mix-' + m + '" style="width:' + (100 * s.modes[m].km / all).toFixed(1) + '%" title="' + esc(mo.label + ': ' + n(s.modes[m].km) + ' km') + '"></i>'; }).join('') + '</span>' +
      '<span class="lbl">' + modes.map(function (m) { var mo = v.modeOf(m); return '<span>' + mo.icon + ' ' + esc(mo.label) + ' ' + n(s.modes[m].km) + ' km</span>'; }).join('') + '</span></div>';
  }
  // ---- a poster of the route, saved as a picture: the whole route travelled, a title and the totals ---------------
  function poster() {
    if (!legs.length) { if (nowEl) nowEl.textContent = 'Add journeys between known places first: the poster shows the route.'; return; }
    var keep = t, wasPlaying = playing; setPlaying(false); t = total; shownLeg = -2; forced = { w: 1120, h: 700, dpr: 1.7 }; draw();
    var v = TA.view(), s = v.totals(shown), w = 2000, p = document.createElement('canvas'), c = p.getContext('2d');
    p.width = w; p.height = 220 + Math.round((w - 160) * 700 / 1120) + 160; c.fillStyle = '#f7f4f6'; c.fillRect(0, 0, p.width, p.height);
    var trip = sel.options && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex].text : 'All journeys', yr = yearSel && yearSel.value !== 'all' ? yearSel.value : (s.years.length ? s.years[0] + (s.years.length > 1 ? '\u2013' + s.years[s.years.length - 1] : '') : '');
    c.fillStyle = '#a0308f'; c.font = '700 30px Nunito, "Segoe UI", sans-serif'; c.fillText('TRAVELER AI', 80, 92);
    c.fillStyle = '#1d1622'; c.font = '600 76px Fraunces, Georgia, serif'; c.fillText((trip === 'All journeys' ? 'My travels' : trip) + (yr ? ' \u00b7 ' + yr : ''), 80, 180);
    c.drawImage(cv, 80, 220, w - 160, Math.round((w - 160) * cv.height / cv.width));
    var line = [n(s.journeys) + ' journeys', n(s.km) + ' km', s.aroundEarth.toFixed(2) + '\u00d7 around the Earth', s.places + ' places'].join('   \u00b7   ');
    c.fillStyle = '#5a5060'; c.font = '600 40px Nunito, "Segoe UI", sans-serif'; c.fillText(line, 80, p.height - 70);
    var name = 'traveler-ai-' + String(trip + (yr ? '-' + yr : '')).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.png';
    p.toBlob(function (b) { if (!b) return; var a = document.createElement('a'), u = URL.createObjectURL(b); a.href = u; a.download = name;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
      if (nowEl) nowEl.textContent = 'Poster saved as ' + name + '.'; }, 'image/png');
    forced = null; t = keep; shownLeg = -2; draw(); if (wasPlaying) setPlaying(true);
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
      esc((i + 1) + '. ' + g.icon + ' ' + (g.loop ? 'around ' + g.from : g.from + ' to ' + g.to) + (g.when ? ', ' + g.when : '')) + '"></button>'; }).join('');
  }
  function doneUpTo() { var k = -1; legs.forEach(function (g, i) { if (t >= g.start + g.dur - 0.01) k = i; }); return k; }
  function stepTo(i) {                           // show journeys up to i travelled, paused there (-1: the start)
    if (!legs.length) return; setPlaying(false); started = true;
    i = Math.max(-1, Math.min(legs.length - 1, i)); t = i < 0 ? 0 : legs[i].start + legs[i].dur; shownLeg = -2; draw();
    if (nowEl && i >= 0) { var g = legs[i]; nowEl.textContent = 'Journey ' + (i + 1) + ' of ' + legs.length + ': ' + g.icon + ' ' + g.label + ', ' + (g.loop ? 'around ' + g.from : g.from + ' to ' + g.to) + (g.when ? ', ' + g.when : '') + (g.planned ? ' (planned)' : ''); }
    if (i < 0 && nowEl) nowEl.textContent = 'At the start of the route.';
  }
  function next() { stepTo(doneUpTo() + 1); }
  function prev() { var k = doneUpTo(); stepTo(k >= 0 && t > legs[k].start + legs[k].dur + 0.05 ? k : k - 1); }
  // ---- a place: its journeys, each one to play from there ---------------------------------------------------------
  function dotAt(x, y) { var best = null, bd = 16; dots.forEach(function (d) { var e = Math.hypot(d.x - x, d.y - y); if (e < bd) { bd = e; best = d; } }); return best; }
  function placeCard(name) {
    if (!cardEl) return; var v = TA.view(), nm = function (p) { var q = v.place(p); return q ? q[0] : String(p || '').trim(); };
    var here = shown.filter(function (l) { return nm(l.from) === name || nm(l.to) === name; }), done = here.filter(function (l) { return v.legWhen(l) === 'past'; });
    var dates = here.map(function (l) { return l.depart; }).filter(Boolean).sort();
    cardEl.innerHTML = '<button type="button" class="tm-x" data-card-close aria-label="Close">&times;</button><h4>' + esc(name) + '</h4>' +
      '<p class="small">' + here.length + ' journey' + (here.length === 1 ? '' : 's') + (done.length < here.length ? ' (' + (here.length - done.length) + ' planned)' : '') +
      (dates.length ? ' &middot; ' + esc(v.fmtDate(dates[0])) + (dates.length > 1 ? ' to ' + esc(v.fmtDate(dates[dates.length - 1])) : '') : '') + '</p><ul>' +
      here.slice(0, 8).map(function (l) { var mo = v.modeOf(l.mode); return '<li><span>' + mo.icon + ' ' + esc(nm(l.from) + ' to ' + nm(l.to)) + ' <span class="small">' + esc(v.fmtDate(l.depart)) + '</span></span>' +
        '<button type="button" class="link" data-map-leg="' + esc(l.id) + '">Play</button></li>'; }).join('') + '</ul>' + (here.length > 8 ? '<p class="small">and ' + (here.length - 8) + ' more in the travel log.</p>' : '');
    cardEl.hidden = false;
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
    t = Math.min(total, t + dt * speed()); draw();
    if (t >= total) { setPlaying(false); draw(); return; }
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
  TA.showMap = function (tripId) { fillTrips(); sel.value = tripId || 'all'; build(true); toPage(); show(); };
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

  sel.addEventListener('change', function () { fillTrips(); build(true); show(); });
  if (yearSel) yearSel.addEventListener('change', function () { build(true); show(); });
  if (posterBtn) posterBtn.addEventListener('click', poster);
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
  cv.addEventListener('click', function (e) { var d = dotAt(e.offsetX, e.offsetY); if (d) placeCard(d.name); else if (cardEl) cardEl.hidden = true; });
  cv.addEventListener('mousemove', function (e) { cv.style.cursor = dotAt(e.offsetX, e.offsetY) ? 'pointer' : ''; });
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
    else if (k === 'Escape' && cardEl) cardEl.hidden = true;
  });
  if (playBtn) playBtn.addEventListener('click', function () { started = true; if (playing) setPlaying(false); else if (t >= total) restart(); else setPlaying(true); });
  if (restartBtn) restartBtn.addEventListener('click', restart);
  window.addEventListener('resize', function () { draw(); });

  fillTrips(); build(true); t = total; draw(); drawIcons(document);
})();
