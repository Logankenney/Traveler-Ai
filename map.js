// Traveler Ai route map (Logan 2026-12-04: "an animation feature that shows the travel from one location to the next,
// animated by the type of travel and highlights the route traveled"). It plays a trip's journeys in date order: each one
// is drawn in the style of its mode, a marker moves along it, and the part already travelled is highlighted.
// It draws from cities.js and world.js on this page. Nothing is fetched and nothing leaves the device.
(function () {
  'use strict';
  var TA = window.TravelerAi, cv = document.getElementById('route-map');
  if (!TA || !TA.view || !cv || !cv.getContext) return;
  var ctx = cv.getContext('2d'); if (!ctx) return;
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var sel = $('#map-trip'), playBtn = $('#map-play'), restartBtn = $('#map-restart'), speedSel = $('#map-speed'),
      nowEl = $('#map-now'), notesEl = $('#map-notes'), view = $('#view-map');

  // How each mode is drawn. bend bows the line (a flight arcs up, a boat swings out); ties draws rails; loop is for an
  // outing that starts and ends in the same place.
  var STYLE = {
    flight:  { color: '#2b7bbf', width: 2.5, dash: [],      bend: 0.2 },
    train:   { color: '#6a3fa8', width: 3,   dash: [],      bend: 0, ties: true },
    boat:    { color: '#16807f', width: 2.5, dash: [10, 6], bend: -0.12 },
    car:     { color: '#b4541f', width: 3.5, dash: [],      bend: 0 },
    bicycle: { color: '#2f7d4f', width: 2.5, dash: [3, 5],  bend: 0 },
    walk:    { color: '#7a5a1e', width: 3,   dash: [0.5, 6], bend: 0 }
  };
  var GLOW = 'rgba(224, 92, 216, .38)', GLOW_PLAN = 'rgba(224, 92, 216, .2)', SEA = '#e9f1f7', LAND = '#f6f0e6', COAST = '#d9cdb8';
  var GAP = 0.6;                          // seconds the marker rests in a city between journeys
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var legs = [], skipped = [], total = 0, t = 0, playing = false, last = 0, sig = '', W = 0, H = 0, fit = null, shownLeg = -1, started = false;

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
    var v = TA.view(), id = sel.value || 'all';
    var list = v.db.legs.filter(function (l) { return id === 'all' || l.tripId === id; })
      .sort(function (a, b) { return ((a.depart || '') + (a.departTime || '')).localeCompare((b.depart || '') + (b.departTime || '')); });
    var s = id + '|' + JSON.stringify(list.map(function (l) { return [l.id, l.mode, l.from, l.to, l.depart, l.departTime, l.distanceKm]; }));
    if (s === sig && !force) return false;
    sig = s; legs = []; skipped = []; total = 0;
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
    var w = Math.round(cv.clientWidth || cv.width || 900), h = Math.max(260, Math.min(560, Math.round(w * 0.56))), dpr = window.devicePixelRatio || 1;
    if (w !== W || h !== H) { W = w; H = h; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); if (cv.style) cv.style.height = h + 'px'; }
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
    if (view && view.hidden) return;
    size(); var k = scale(); land(k); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    var reached = {}, head = null, current = -1;
    legs.forEach(function (g, i) {
      var st = STYLE[g.mode], pts = screenPath(g, k);
      stroke(pts, hexA(st.color, 0.28), st.width, st.dash.length ? st.dash : [5, 5]);           // the route still to go
      var f = Math.max(0, Math.min(1, (t - g.start) / g.dur)); if (f <= 0) return;
      var done = partOf(pts, ease(f));
      stroke(done, g.planned ? GLOW_PLAN : GLOW, st.width + 8, []);                              // the highlight of what is travelled
      stroke(done, st.color, st.width, st.dash);
      if (st.ties) ties(done, st.color);
      reached[g.from] = true; if (f >= 1) reached[g.to] = true;
      if (f < 1 || (t - g.start - g.dur) < GAP) { head = done[done.length - 1]; current = i; }
    });
    if (t >= total) current = -1;
    // places
    var seen = {};
    legs.forEach(function (g) {
      [[g.from, g.geo[0]], [g.to, g.geo[g.geo.length - 1]]].forEach(function (c) {
        if (seen[c[0]]) return; seen[c[0]] = true; var p = project(c[1][0], c[1][1], k), on = reached[c[0]];
        ctx.beginPath(); ctx.arc(p[0], p[1], on ? 5 : 4, 0, Math.PI * 2); ctx.fillStyle = on ? '#a0308f' : '#fff'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = on ? '#fff' : '#a0308f'; if (ctx.setLineDash) ctx.setLineDash([]); ctx.stroke();
        label(c[0], p[0], p[1], on);
      });
    });
    // the moving marker, in the mode of the journey under way
    if (head && current >= 0) {
      var g = legs[current], st = STYLE[g.mode];
      ctx.beginPath(); ctx.arc(head[0], head[1], 14, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = st.color; ctx.stroke();
      ctx.font = '15px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#000';
      ctx.fillText(g.icon, head[0], head[1] + 1);
    }
    if (!legs.length) {
      ctx.font = '15px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#5a5060';
      ctx.fillText('Add journeys between places Traveler Ai knows to see them here.', W / 2, H / 2);
    }
    caption(current);
  }
  function hexA(hex, a) { var n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }

  function caption(i) {
    if (i === shownLeg && !(i < 0 && t >= total)) return; shownLeg = i;
    if (!nowEl) return;
    if (i < 0) { nowEl.textContent = legs.length ? (!started ? 'The whole route is shown. Press Play to travel it.' : t >= total ? 'Route complete: ' + legs.length + ' journey' + (legs.length === 1 ? '' : 's') + '.' : 'Press Play to travel the route.') : ''; return; }
    var g = legs[i];
    nowEl.textContent = 'Journey ' + (i + 1) + ' of ' + legs.length + ': ' + g.icon + ' ' + g.label + ', ' + (g.loop ? 'around ' + g.from : g.from + ' to ' + g.to) +
      (g.when ? ', ' + g.when : '') + (g.planned ? ' (planned)' : '');
  }
  function notes() {
    if (!notesEl) return;
    var html = '<span class="legend">' + Object.keys(STYLE).map(function (m) { var mo = TA.view().modeOf(m);
      return '<span><i class="sw sw-' + m + '" aria-hidden="true"></i>' + mo.icon + ' ' + esc(mo.label) + '</span>'; }).join('') +
      '<span><i class="sw sw-hl" aria-hidden="true"></i>Travelled so far</span></span>';
    if (skipped.length) html += '<span class="skipped">Not on the map, because the place is not in Traveler Ai\'s list yet: ' +
      skipped.map(function (l) { return esc((l.from || '?') + ' to ' + (l.to || '?')); }).join('; ') + '.</span>';
    notesEl.innerHTML = html;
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
  }

  TA.onRender = function () {
    fillTrips();
    if (build(false)) { t = still || !started ? total : Math.min(t, total); shownLeg = -2; if (!playing) setPlaying(false); }
    draw();
  };
  TA.onTab = function (id) { if (id === 'tab-map') { build(false); show(); } else setPlaying(false); };
  TA.showMap = function (tripId) { fillTrips(); sel.value = tripId || 'all'; build(true); TA.tab('tab-map'); };

  sel.addEventListener('change', function () { build(true); show(); });
  if (playBtn) playBtn.addEventListener('click', function () { started = true; if (playing) setPlaying(false); else if (t >= total) restart(); else setPlaying(true); });
  if (restartBtn) restartBtn.addEventListener('click', restart);
  window.addEventListener('resize', function () { draw(); });

  fillTrips(); build(true); t = total; draw();
})();
