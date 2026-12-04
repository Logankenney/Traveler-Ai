// Travel Map on a real map (64h edit 21; Logan 2026-12-04 10:46Z "use google maps instead of the animated map, i want higher
// level impression!!", 10:48Z "lets install maplibre, take control and install for me"). MapLibre GL JS (kept beside the site
// in vendor/maplibre) draws a 3D globe of OpenStreetMap from OpenFreeMap (no account, no key), and the Travel Map's own engine
// (map.js) drives it: the route light blue, turning dark blue as it is travelled; the traveller in the mode of travel riding
// it; destination pins sized by times reached with their names, the next one ringed; the camera (follow, fly to a place,
// zoom, tour) moving the globe, tilted when close. Dragging, pinching or scrolling the map turns Follow off, as on the drawn
// map. Three looks: Map, Light and Night. Only map tiles are asked for: the travel log stays on the device. Offline, without
// WebGL, if the tiles cannot be reached, or after "device only" on the cookie note, the drawn map stays.
(function () {
  'use strict';
  var TA = window.TravelerAi, stage = document.getElementById('view-map'), cv = document.getElementById('route-map');
  if (!TA || !TA._engine || !stage || !cv || !cv.parentNode || navigator.onLine === false || !webgl()) return;
  var TILES = 'https://tiles.openfreemap.org/styles/', LOOKS = [['liberty', 'Map'], ['positron', 'Light'], ['dark', 'Night']],
      LIGHT = '#5d9fd8', DARK = '#0b3d91', ORCHID = '#e05cd8', DASH = { boat: [2, 2], bicycle: [1.4, 1.4], walk: [0.6, 1.2] };
  var ml, map, box, placed = false, styleBtn, ready = false, look = 0, sig = null, madeKey = '', pins = {}, rider = null, last = '', driving = false, timer;
  try { look = Math.max(0, LOOKS.map(function (l) { return l[0]; }).indexOf(localStorage.getItem('ta.maplook') || 'liberty')); } catch (e) { look = 0; }

  // the cookie note (consent.js, edit 24): "device only" (ta-consent 'no') asks for no tiles and keeps the drawn map; a later
  // "allow" starts the globe there and then, a later "device only" takes it away
  function refused() { try { return localStorage.getItem('ta-consent') === 'no'; } catch (e) { return false; } }
  function start() {
    if (map || refused()) return;
    if (!document.querySelector('link[href="vendor/maplibre/maplibre-gl.css"]')) {
      var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'vendor/maplibre/maplibre-gl.css'; document.head.appendChild(css);
    }
    if (ml) { init(); return; }
    import('./vendor/maplibre/maplibre-gl.mjs').then(function (m) { ml = m.default || m; if (!refused()) init(); }, off);
  }
  window.addEventListener('ta:consent', function (e) { if (e.detail && e.detail.pick === 'no') off(); else start(); });
  start();

  function webgl() { try { var c = document.createElement('canvas'); return !!(window.WebGL2RenderingContext && c.getContext('webgl2')); } catch (e) { return false; } }
  function off() {
    clearTimeout(timer); stage.classList.remove('tm-globe'); TA.onFrame = null; if (styleBtn) styleBtn.hidden = true;
    if (map) { try { map.remove(); } catch (e) { /* already gone */ } map = null; } if (box) box.remove(); box = null; ready = false; pins = {}; rider = null; sig = null; madeKey = '';
  }
  function wrap(x) { return ((x + 180) % 360 + 360) % 360 - 180; }
  function init() {
    box = document.createElement('div'); box.className = 'tm-gmap'; box.setAttribute('aria-label', 'Map of the route');
    cv.parentNode.insertBefore(box, cv.nextSibling);
    map = new ml.Map({ container: box, style: TILES + LOOKS[look][0], center: [0, 25], zoom: 1.2, attributionControl: false, dragRotate: false,
      pitchWithRotate: false, touchPitch: false, keyboard: false, fadeDuration: 150, maxPitch: 60, renderWorldCopies: true, cooperativeGestures: false });
    map.touchZoomRotate.disableRotation();
    map.addControl(new ml.AttributionControl({ compact: true }), 'bottom-left');
    var wait = function () { timer = setTimeout(function () { if (!ready) { if (document.hidden) wait(); else off(); } }, 12000); };   // tiles out of reach: the drawn map stays
    wait();                                                         // (a page or frame in the background waits until it is seen)
    map.on('error', function () { if (!ready) off(); });
    map.on('style.load', function () {
      try { map.setProjection({ type: 'globe' }); } catch (e) { /* mercator is fine */ }
      if (map.setSky) try { map.setSky({ 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0] }); } catch (e) { /* older style spec */ }
      layers(); sig = null; madeKey = ''; frame();
    });
    map.on('load', function () { ready = true; clearTimeout(timer); stage.classList.add('tm-globe'); TA.onFrame = frame; TA._engineAct.redraw(); });
    map.on('move', function (e) { if (e.originalEvent && !driving) manual(); });
    map.on('moveend', function () { if (ready) declutter(); });
    styleButton();
  }
  function styleButton() {                                       // Map / Light / Night, kept for next time
    if (styleBtn) { styleBtn.hidden = false; return; }             // started again after a later "allow"
    var zoom = stage.querySelector('.tm-zoom'); if (!zoom) return;
    styleBtn = document.createElement('button'); styleBtn.type = 'button'; styleBtn.id = 'map-look'; styleBtn.className = 'tm-look';
    var set = function () { styleBtn.textContent = LOOKS[look][1]; styleBtn.title = 'Map look: ' + LOOKS[look][1] + ' (press for ' + LOOKS[(look + 1) % 3][1] + ')'; };
    set(); zoom.appendChild(styleBtn);
    styleBtn.addEventListener('click', function () {
      look = (look + 1) % LOOKS.length; set(); try { localStorage.setItem('ta.maplook', LOOKS[look][0]); } catch (e) { /* private mode */ }
      map.setStyle(TILES + LOOKS[look][0]);
    });
  }
  function manual() {                                            // the traveller moved the map: the engine's camera follows it
    var E = TA._engine(), c = map.getCenter(), z = map.getZoom();
    TA._engineAct.manual(c.lng, c.lat, Math.pow(2, z) * 512 / 360 / (E.cos * E.scale()));
  }

  // the route's sources and layers: a white casing, the whole route light blue (dashed for boat, bicycle and walking), the part
  // travelled dark blue with a soft glow. They sit under the place names so cities stay readable.
  function layers() {
    var empty = { type: 'FeatureCollection', features: [] }, below = firstLabel();
    map.addSource('ta-route', { type: 'geojson', data: empty }); map.addSource('ta-made', { type: 'geojson', data: empty, lineMetrics: false });
    var round = { 'line-cap': 'round', 'line-join': 'round' };
    map.addLayer({ id: 'ta-casing', type: 'line', source: 'ta-route', layout: round, paint: { 'line-color': '#fff', 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 6.5, 8, 11], 'line-opacity': 0.9 } }, below);
    map.addLayer({ id: 'ta-route', type: 'line', source: 'ta-route', filter: ['!', ['in', ['get', 'mode'], ['literal', Object.keys(DASH)]]], layout: round,
      paint: { 'line-color': LIGHT, 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 3.6, 8, 7] } }, below);
    Object.keys(DASH).forEach(function (m) {
      map.addLayer({ id: 'ta-route-' + m, type: 'line', source: 'ta-route', filter: ['==', ['get', 'mode'], m], layout: { 'line-join': 'round' },
        paint: { 'line-color': LIGHT, 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 3.6, 8, 7], 'line-dasharray': DASH[m] } }, below);
    });
    map.addLayer({ id: 'ta-glow', type: 'line', source: 'ta-made', layout: round, paint: { 'line-color': DARK, 'line-opacity': 0.25, 'line-blur': 4, 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 12, 8, 22] } }, below);
    map.addLayer({ id: 'ta-made', type: 'line', source: 'ta-made', layout: round, paint: { 'line-color': DARK, 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 4.6, 8, 8.5] } }, below);
  }
  function firstLabel() { var ls = map.getStyle().layers || []; for (var i = 0; i < ls.length; i++) if (ls[i].type === 'symbol') return ls[i].id; return undefined; }

  function frame() {
    if (!map || !map.getSource('ta-route')) return;
    var E = TA._engine(); if (!E.legs) return;
    if (E.legs !== sig) route(E);
    travelled(E); places(E); traveller(E); if (camera(E) || placed) declutter(E); placed = false;
  }
  function line(gl, pts, extra) { return { type: 'Feature', properties: Object.assign({ mode: gl.mode, planned: !!gl.planned }, extra || {}), geometry: { type: 'LineString', coordinates: pts } }; }
  function route(E) {
    sig = E.legs; madeKey = ''; Object.keys(pins).forEach(function (k) { pins[k].m.remove(); }); pins = {};
    map.getSource('ta-route').setData({ type: 'FeatureCollection', features: E.legs.filter(function (gl) { return !gl.loop && gl.geo.length > 1; }).map(function (gl) { return line(gl, gl.geo); }) });
  }
  function travelled(E) {                                        // up to where the traveller is on the journey under way; planned ones stay light
    var feats = [], key = [];
    E.legs.forEach(function (gl) {
      if (gl.loop || gl.planned || gl.geo.length < 2) return; var f = Math.max(0, Math.min(1, (E.t - gl.start) / gl.dur)); if (f <= 0) return;
      var n = gl.geo.length - 1, x = E.ease(f) * n, a = Math.floor(x), pts = gl.geo.slice(0, a + 1);
      if (a < n) { var p = gl.geo[a], q = gl.geo[a + 1], r = x - a; pts.push([p[0] + (q[0] - p[0]) * r, p[1] + (q[1] - p[1]) * r]); }
      key.push(x.toFixed(2)); if (pts.length > 1) feats.push(line(gl, pts));
    });
    key = key.join(); if (key === madeKey) return; madeKey = key;
    map.getSource('ta-made').setData({ type: 'FeatureCollection', features: feats });
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function pinShape(fill, ring, scale) {                         // a map pin drawn as SVG, no outside picture
    var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), w = Math.round(26 * scale), h = Math.round(36 * scale);
    s.setAttribute('viewBox', '0 0 26 36'); s.setAttribute('width', w); s.setAttribute('height', h); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(NS, 'path'); p.setAttribute('d', 'M13 35C13 35 2 21.6 2 13a11 11 0 0 1 22 0c0 8.6-11 22-11 22z');
    p.setAttribute('fill', fill); p.setAttribute('stroke', ring); p.setAttribute('stroke-width', '2.4'); s.appendChild(p);
    var c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', '13'); c.setAttribute('cy', '13'); c.setAttribute('r', '4.2'); c.setAttribute('fill', fill === '#fff' ? LIGHT : '#fff'); s.appendChild(c);
    return s;
  }
  function places(E) {                                           // pins, larger the more often reached; dark blue once reached; the next ringed orchid
    var next = E.current >= 0 && !E.legs[E.current].loop ? E.legs[E.current].to : null;
    Object.keys(E.places).forEach(function (name) {
      var p = E.places[name], on = E.reachedAt(name), dest = p.role === 'destination', state = [on, name === next].join(), rec = pins[name];
      if (rec && rec.state === state) return;
      var d = el('div', 'gpin' + (dest ? ' dest' : ' start') + (on ? ' on' : '') + (name === next ? ' next' : '') + (p.main ? ' main' : ''));
      if (dest) { d.appendChild(el('span', 'gname', name)); d.appendChild(pinShape(on ? DARK : '#fff', name === next ? ORCHID : on ? '#fff' : LIGHT, 1 + Math.min(3, p.arrivals - 1) * 0.15 + (p.main ? 0.3 : 0))); }
      else { d.appendChild(el('span', 'gdot')); d.appendChild(el('span', 'gname small', name)); }
      d.title = name + (dest ? ', reached ' + p.arrivals + (p.arrivals === 1 ? ' time' : ' times') : ', where the route starts');
      d.addEventListener('click', function (ev) { ev.stopPropagation(); TA._engineAct.place(name); });
      if (rec) rec.m.remove();
      var m = new ml.Marker({ element: d, anchor: dest ? 'bottom' : 'left', subpixelPositioning: true, opacityWhenCovered: '0' }).setLngLat([wrap(p.lon), p.lat]).addTo(map);
      d.style.zIndex = dest ? String(10 + (p.rank || 0)) : '5';
      pins[name] = { m: m, state: state, name: name, rank: (dest ? 1000 : 0) + (name === next ? 500 : 0) + (p.main ? 200 : 0) + (p.arrivals || 0) * 10 + (on ? 5 : 0) }; placed = true;
    });
  }
  function traveller(E) {                                        // the traveller, in the mode of the journey under way, riding the line
    var i = -1; E.legs.forEach(function (gl, k) { if (E.t >= gl.start && !gl.loop && gl.geo.length > 1) i = k; });
    if (i < 0) { if (rider) rider.m.remove(); rider = null; return; }
    var gl = E.legs[i], f = Math.max(0, Math.min(1, (E.t - gl.start) / gl.dur)), n = gl.geo.length - 1, x = E.ease(f) * n, a = Math.floor(x), b = Math.min(n, a + 1), r = x - a,
        pos = [wrap(gl.geo[a][0] + (gl.geo[b][0] - gl.geo[a][0]) * r), gl.geo[a][1] + (gl.geo[b][1] - gl.geo[a][1]) * r];
    if (!rider || rider.mode !== gl.mode) {
      if (rider) rider.m.remove(); var d = el('div', 'grider'), c = el('canvas', 'mi'); c.setAttribute('data-mode', gl.mode); c.width = 34; c.height = 34; d.appendChild(c);
      if (TA.drawIcons) TA.drawIcons(d); d.style.zIndex = '100';
      rider = { m: new ml.Marker({ element: d, subpixelPositioning: true, opacityWhenCovered: '0' }).setLngLat(pos).addTo(map), mode: gl.mode };
    } else rider.m.setLngLat(pos);
  }
  function camera(E) {                                           // the engine's camera on the globe: same centre and scale, tilted when close
    var c = E.cam, z = Math.log(E.cos * E.scale() * c.z * 360 / 512) / Math.LN2, pitch = c.z > 2.5 ? Math.min(50, (c.z - 2.5) * 10) : 0;
    if (!isFinite(z)) return false; var key = [c.lon.toFixed(4), c.lat.toFixed(4), z.toFixed(3), pitch.toFixed(1)].join(); if (key === last) return false; last = key;
    driving = true; try { map.jumpTo({ center: [wrap(c.lon), Math.max(-85, Math.min(85, c.lat))], zoom: Math.max(0, Math.min(18, z)), pitch: pitch, bearing: 0 }); } finally { driving = false; }
    return true;
  }
  function declutter() {                                        // names never overlap: the more important place keeps its name, and only its pin can cover a lesser name
    var all = Object.keys(pins).map(function (k) { return pins[k]; }).sort(function (a, b) { return b.rank - a.rank; }), taken = [], body = all.map(function (r) {
      var pt = map.project(r.m.getLngLat()); return r.rank >= 1000 ? [pt.x - 9, pt.y - 34, pt.x + 9, pt.y] : [pt.x - 6, pt.y - 6, pt.x + 6, pt.y + 6];
    });
    all.forEach(function (r, i) {
      var d = r.m.getElement(), tag = d.querySelector('.gname'); d.style.zIndex = String(10 + all.length - i); if (!tag) return;
      var pt = map.project(r.m.getLngLat()), w = r.name.length * (r.rank >= 1000 ? 8 : 6.5) + 22, h = 24,
          bx = r.rank >= 1000 ? [pt.x - w / 2, pt.y - 64, pt.x + w / 2, pt.y - 64 + h] : [pt.x + 4, pt.y - h / 2, pt.x + 10 + w, pt.y + h / 2];
      var hit = taken.concat(body.filter(function (b, j) { return j < i; })).some(function (t) { return bx[0] < t[2] && bx[2] > t[0] && bx[1] < t[3] && bx[3] > t[1]; });
      tag.classList.toggle('gone', hit); if (!hit) taken.push(bx);
    });
  }
  TA._basemap = function () { return { on: ready && !!map, look: LOOKS[look][1], projection: map && map.getProjection ? (map.getProjection() || {}).type : null }; };
})();
