// Journey pages (Logan 2026-12-06 02:18Z: "Create a page for every "Journey" / new trip made"). Every journey has its own
// page, #journey/<id>, as every trip has #trip/<id> (trip.js): where it goes, when, how, how far and how long on the move,
// what it cost, how it was, a drawn route between its two ends, its trip and the journeys before and after it, its notes
// and reminders. Edit, show on the map or copy a summary from there. Drawn on this device from the log; nothing is fetched.
(function () {
  'use strict';
  var TA = window.TravelerAi, root = document.getElementById('journey-page');
  if (!TA || !TA.ext || !root) return;
  var SPEED = { flight: 800, train: 110, car: 75, bus: 65, boat: 30, bicycle: 16, walk: 4.5 }, cur = null;
  function X() { return TA.ext(); }
  function legOf(id) { return X().db.legs.filter(function (l) { return l.id === id; })[0] || null; }
  function kmOf(x, l) { var d = parseFloat(l.distanceKm); return d > 0 ? d : x.estimate(l.from, l.to) || 0; }
  function hm(h) { var m = Math.round(h * 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : ''); }
  function hours(l, k) { return k ? k / (SPEED[l.mode] || 60) + (l.mode === 'flight' ? 0.75 : 0) : 0; }   // a flight adds taxi and climb
  function title(l) { return String(l.from).trim().toLowerCase() === String(l.to).trim().toLowerCase() ? 'Around ' + l.from : l.from + ' → ' + l.to; }
  function siblings(x, l) { return l.tripId ? x.db.legs.filter(function (q) { return q.tripId === l.tripId; })
    .sort(function (a, b) { return ((a.depart || '') + (a.departTime || '')).localeCompare((b.depart || '') + (b.departTime || '')); }) : []; }
  function tile(big, lbl, sub) { var e = X().esc; return '<div class="tile"><b>' + e(big) + '</b><span class="lbl">' + e(lbl) + '</span>' + (sub ? '<span class="sub">' + e(sub) + '</span>' : '') + '</div>'; }

  // the route as a drawing: the great circle between the two ends, on a graticule, framed to fit (no tiles, no requests)
  function routeSvg(x, l) {
    var a = x.place(l.from), b = x.place(l.to); if (!a || !b) return '';
    var r = Math.PI / 180, p1 = [a[1] * r, a[2] * r], p2 = [b[1] * r, b[2] * r], pts = [];
    var d = 2 * Math.asin(Math.sqrt(Math.pow(Math.sin((p2[0] - p1[0]) / 2), 2) + Math.cos(p1[0]) * Math.cos(p2[0]) * Math.pow(Math.sin((p2[1] - p1[1]) / 2), 2)));
    for (var i = 0; i <= 48; i++) { var f = i / 48;
      if (d < 1e-6) { pts.push([a[2], a[1]]); continue; }
      var A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
      var cx = A * Math.cos(p1[0]) * Math.cos(p1[1]) + B * Math.cos(p2[0]) * Math.cos(p2[1]), cy = A * Math.cos(p1[0]) * Math.sin(p1[1]) + B * Math.cos(p2[0]) * Math.sin(p2[1]), cz = A * Math.sin(p1[0]) + B * Math.sin(p2[0]);
      pts.push([Math.atan2(cy, cx) / r, Math.atan2(cz, Math.sqrt(cx * cx + cy * cy)) / r]); }
    for (var k = 1; k < pts.length; k++) { while (pts[k][0] - pts[k - 1][0] > 180) pts[k][0] -= 360; while (pts[k][0] - pts[k - 1][0] < -180) pts[k][0] += 360; }   // across the date line
    var xs = pts.map(function (q) { return q[0]; }), ys = pts.map(function (q) { return q[1]; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var span = Math.max(x1 - x0, (y1 - y0) * 3.6, 1.5), padX = span * 0.18, W = 640, H = 260, cxm = (x0 + x1) / 2, cym = (y0 + y1) / 2;
    var sx = W / (span + 2 * padX), sy = sx;
    function P(q) { return [(q[0] - cxm) * sx + W / 2, H / 2 - (q[1] - cym) * sy]; }
    var grid = '', step = span > 60 ? 30 : span > 20 ? 10 : span > 6 ? 5 : 1;
    for (var gx = Math.floor((cxm - W / 2 / sx) / step) * step; gx <= cxm + W / 2 / sx; gx += step) { var X1 = P([gx, 0])[0]; grid += '<line x1="' + X1.toFixed(1) + '" y1="0" x2="' + X1.toFixed(1) + '" y2="' + H + '"/>'; }
    for (var gy = Math.floor((cym - H / 2 / sy) / step) * step; gy <= cym + H / 2 / sy; gy += step) { var Y1 = P([0, gy])[1]; grid += '<line x1="0" y1="' + Y1.toFixed(1) + '" x2="' + W + '" y2="' + Y1.toFixed(1) + '"/>'; }
    var path = pts.map(function (q, i) { var s = P(q); return (i ? 'L' : 'M') + s[0].toFixed(1) + ' ' + s[1].toFixed(1); }).join(' ');
    var s0 = P(pts[0]), s1 = P(pts[pts.length - 1]), e = x.esc;
    function lab(s, name, end) { var right = s[0] < W - 140; return '<circle cx="' + s[0].toFixed(1) + '" cy="' + s[1].toFixed(1) + '" r="' + (end ? 6 : 5) + '" class="' + (end ? 'jp-end' : 'jp-start') + '"/>' +
      '<text x="' + (s[0] + (right ? 10 : -10)).toFixed(1) + '" y="' + (s[1] + 24).toFixed(1) + '" text-anchor="' + (right ? 'start' : 'end') + '">' + e(name) + '</text>'; }
    return '<svg class="jp-route" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + e('Route from ' + a[0] + ' to ' + b[0]) + '"><g class="jp-grid">' + grid + '</g>' +
      '<path d="' + path + '" class="jp-line' + (x.legWhen(l) === 'past' ? '' : ' planned') + '"/>' + lab(s0, a[0], false) + (d < 1e-6 ? '' : lab(s1, b[0], true)) + '</svg>';
  }

  function summary(x, l) { var k = kmOf(x, l), m = x.modeOf(l.mode);
    return [m.icon + ' ' + m.label + ': ' + title(l), x.fmtDate(l.depart) + (l.departTime ? ' at ' + l.departTime : '') + (l.arrive && l.arrive !== l.depart ? ', arriving ' + x.fmtDate(l.arrive) : ''),
      [l.carrier, l.ref].filter(Boolean).join(' '), k ? x.dist(k) + (hours(l, k) ? ', about ' + hm(hours(l, k)) + ' on the move' : '') : '', +l.rating ? '★'.repeat(+l.rating) : '',
      'Made with Traveler Ai'].filter(Boolean).join('\n'); }

  function show(id) {
    var x = X(), e = x.esc, l = legOf(id); cur = l;
    if (!l) { root.innerHTML = '<div class="empty">That journey is not in the log on this device. <a href="#map">See your journeys</a>.</div>'; return; }
    var m = x.modeOf(l.mode), w = x.legWhen(l), k = kmOf(x, l), h = hours(l, k), trip = x.db.trips.filter(function (t) { return t.id === l.tripId; })[0];
    var sib = siblings(x, l), at = sib.indexOf(l), prev = at > 0 ? sib[at - 1] : null, next = at >= 0 && at < sib.length - 1 ? sib[at + 1] : null;
    var rems = (x.db.reminders || []).filter(function (r) { return r.legId === l.id && !r.done; });
    var days = w === 'past' ? '' : x.daysBetween(x.today(), l.depart);
    document.title = 'Traveler Ai · ' + title(l);
    root.innerHTML = '<a class="link" href="' + (trip ? '#trip/' + encodeURIComponent(trip.id) : '#map') + '">← ' + e(trip ? trip.name : 'All journeys') + '</a>' +
      '<div class="tb-head"><div><h2 id="journey-h"><span aria-hidden="true">' + m.icon + '</span> ' + e(title(l)) + ' <span class="pill ' + (w === 'past' ? 'past' : 'upcoming') + '">' + (w === 'past' ? 'Past' : 'Upcoming') + '</span>' + x.newTag(l) + '</h2>' +
        '<p class="small">' + e([m.label, x.fmtDate(l.depart) + (l.departTime ? ' at ' + l.departTime : '') + (l.arrive && l.arrive !== l.depart ? ' to ' + x.fmtDate(l.arrive) : ''), [l.carrier, l.ref].filter(Boolean).join(' ')].filter(Boolean).join(' · ')) + '</p></div>' +
        '<div class="tb-acts"><button class="btn small" id="jp-map">Show on map</button><button class="btn small ghost" id="jp-copy">Copy summary</button><button class="btn small ghost" id="jp-edit">Edit journey</button></div></div>' +
      '<p class="small tb-note" id="jp-note" role="status"></p>' +
      '<div class="map-stats tb-stats">' + tile(k ? x.dist(k) : '–', 'distance', l.distanceEstimated || !(parseFloat(l.distanceKm) > 0) ? 'straight-line estimate' : 'as logged') +
        tile(h ? hm(h) : '–', 'on the move', 'about, at ' + (m.label || '').toLowerCase() + ' speed') +
        tile(+l.cost ? x.money(+l.cost, l.currency, l.depart || true) : '–', w === 'past' ? 'paid' : 'booked', l.costKind || '') +
        (w === 'past' ? tile(+l.rating ? '★'.repeat(+l.rating) : '–', 'how it was', +l.rating ? '' : 'rate it from Edit journey') : tile(days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : 'In ' + days + ' days', 'until it leaves', x.fmtDate(l.depart))) + '</div>' +
      (routeSvg(x, l) ? '<div class="card jp-card">' + routeSvg(x, l) + '</div>' : '<p class="small">Use known cities for both ends to see the route drawn here.</p>') +
      (trip ? '<h3>On the trip</h3><p class="small">Journey ' + (at + 1) + ' of ' + sib.length + ' on <a href="#trip/' + encodeURIComponent(trip.id) + '">' + e(trip.name) + '</a>.</p>' +
        '<div class="jp-nav">' + (prev ? '<a class="btn small ghost" href="#journey/' + encodeURIComponent(prev.id) + '">← ' + e(title(prev)) + '</a>' : '<span></span>') +
        (next ? '<a class="btn small ghost" href="#journey/' + encodeURIComponent(next.id) + '">' + e(title(next)) + ' →</a>' : '') + '</div>' : '') +
      (rems.length ? '<h3>Reminders</h3><ul class="records">' + rems.map(function (r) { return '<li>' + e(r.title) + ' · ' + e(x.fmtDate(r.date)) + '</li>'; }).join('') + '</ul>' : '') +
      (l.notes ? '<h3>Notes</h3><p>' + e(l.notes) + '</p>' : '');
    window.scrollTo(0, 0);
  }

  function route() { var h = location.hash.match(/^#journey\/([^/]+)/); if (h) show(decodeURIComponent(h[1])); }
  window.addEventListener('hashchange', route);
  root.addEventListener('click', function (ev) { var b = ev.target.closest('button'); if (!b || !cur) return; var x = X();
    if (b.id === 'jp-map') { location.hash = '#map'; if (TA.playLeg) TA.playLeg(cur.id); }
    else if (b.id === 'jp-edit') { if (x.editLeg) x.editLeg(cur.id); }
    else if (b.id === 'jp-copy') { var t = summary(x, cur), n = document.getElementById('jp-note');
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { if (n) n.textContent = 'Summary copied.'; }, function () { if (n) n.textContent = t; }); } });
  var prevRender = TA.onRender; TA.onRender = function () { if (prevRender) prevRender(); if (cur && /^#journey\//.test(location.hash)) show(cur.id); };
  TA.journeyPage = { show: show, routeSvg: function (id) { var l = legOf(id); return l ? routeSvg(X(), l) : ''; } };
  route();
})();
