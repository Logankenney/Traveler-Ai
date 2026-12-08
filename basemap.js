// Travel Map on a real map (64h edit 21; Logan 2026-12-04 10:46Z "use google maps instead of the animated map, i want higher
// level impression!!", 10:48Z "lets install maplibre, take control and install for me"). MapLibre GL JS (kept beside the site
// in vendor/maplibre) draws a 3D globe of OpenStreetMap from OpenFreeMap (no account, no key), and the Travel Map's own engine
// (map.js) drives it: the route light blue, turning dark blue as it is travelled; the traveller in the mode of travel riding
// it; destination pins sized by times reached with their names, the next one ringed; the camera (follow, fly to a place,
// zoom, tour) moving the globe, tilted when close. Dragging, pinching or scrolling the map turns Follow off, as on the drawn
// map. Four looks: Satellite, Map, Light and Night. Only map tiles are asked for: the travel log stays on the device. Offline, without
// WebGL, or if the map's style cannot be reached at all, the drawn map stays. Logan 2026-12-07 05:25Z ("why is travel map;
// not using the enhanced map? p[lease update this"): the globe no longer waits on the cookie note, and a slow or missing
// tile no longer drops it (before, "device only", any error while loading or 12 seconds without every tile left the drawn map).
// Logan 2026-12-07 08:01Z ("travel map is still the simple globe / show me an confirm active use of the downloaded globe world
// map system"): a fourth look, Satellite, is the first one: the whole Earth from space (EOX Sentinel-2 cloudless, CC BY 4.0)
// with mountains in 3D (elevation tiles on AWS Open Data) and the place names and borders of the Map look on top.
(function () {
  'use strict';
  var TA = window.TravelerAi, stage = document.getElementById('view-map'), cv = document.getElementById('route-map');
  if (!TA || !TA._engine || !stage || !cv || !cv.parentNode) return;
  // MapLibre only (Logan 2026-12-08 02:25Z: "the map is still using the old antiquated map, only use openlibre on traveler
  // ai"): the drawn map is never shown. Until the globe is up a note covers it (loading, no connection, no WebGL 2, or could
  // not load, with Try again), and it goes once the globe shows.
  var note = document.createElement('div'); note.className = 'tm-wait'; note.setAttribute('role', 'status'); cv.parentNode.insertBefore(note, cv.nextSibling);
  function waitNote(msg, retry) { note.hidden = false; note.textContent = ''; var p = document.createElement('p'); p.textContent = msg; note.appendChild(p);
    if (retry) { var b = document.createElement('button'); b.type = 'button'; b.className = 'btn small'; b.textContent = 'Try again'; b.onclick = function () { waitNote('Loading the map…'); start(); }; note.appendChild(b); } }
  if (!webgl()) { waitNote('The map needs WebGL 2, which this browser has turned off or does not have. Turn on hardware acceleration in the browser settings, or open Traveler Ai in a current browser.'); return; }
  waitNote(navigator.onLine === false ? 'The map needs a connection. It loads by itself when you are back online.' : 'Loading the map…');
  var TILES = 'https://tiles.openfreemap.org/styles/', LOOKS = [['satellite', 'Satellite'], ['liberty', 'Map'], ['positron', 'Light'], ['dark', 'Night']],
      SAT = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg', DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
      LIGHT = '#5d9fd8', DARK = '#0b3d91', ORCHID = '#e05cd8', DASH = { boat: [2, 2], bicycle: [1.4, 1.4], walk: [0.6, 1.2] };
  var ml, map, box, placed = false, styleBtn, ready = false, look = 0, sig = null, madeKey = '', pins = {}, rider = null, last = '', driving = false, timer;
  try { look = Math.max(0, LOOKS.map(function (l) { return l[0]; }).indexOf(localStorage.getItem('ta.maplook.v2') || 'satellite')); } catch (e) { look = 0; }   // v2: everyone starts on Satellite once
  function url(i) { return TILES + (LOOKS[i][0] === 'satellite' ? 'liberty' : LOOKS[i][0]); }    // Satellite takes its names from the Map look
  // the Satellite look: the imagery under everything, the ground raised in 3D, then only the Map look's place names, water names
  // and borders (no roads, buildings or shops), in white over the photo so they read on land and sea
  function earth(prev, next) {
    if (LOOKS[look][0] !== 'satellite' || !next || !next.layers) return next;
    var keep = next.layers.filter(function (l) { return (l.type === 'symbol' && !/poi|highway|road|shield|oneway|transit|aerialway|housenumber|building|park/.test(l.id)) || (l.type === 'line' && /^boundary/.test(l.id)); });
    keep.forEach(function (l) { l.paint = Object.assign({}, l.paint);
      if (l.type === 'line') { l.paint['line-color'] = 'rgba(255,255,255,0.55)'; l.paint['line-opacity'] = 0.8; return; }
      l.paint['text-color'] = /water|ocean|sea|lake|river/.test(l.id) ? '#cfe6ff' : '#ffffff'; l.paint['text-halo-color'] = 'rgba(0,0,0,0.7)'; l.paint['text-halo-width'] = 1.4; l.paint['text-halo-blur'] = 0.5; });
    var src = Object.assign({}, next.sources, {
      'ta-sat': { type: 'raster', tiles: [SAT], tileSize: 256, maxzoom: 14, attribution: '<a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless</a> by <a href="https://eox.at" target="_blank" rel="noopener">EOX IT Services GmbH</a> (contains modified Copernicus Sentinel data 2016 &amp; 2017)' },
      'ta-dem': { type: 'raster-dem', tiles: [DEM], encoding: 'terrarium', tileSize: 256, maxzoom: 13, attribution: 'Elevation: Mapzen Terrain Tiles on AWS Open Data' } });
    return Object.assign({}, next, { sources: src, terrain: { source: 'ta-dem', exaggeration: 1.4 },
      layers: [{ id: 'ta-space', type: 'background', paint: { 'background-color': '#0a1a33' } }, { id: 'ta-sat', type: 'raster', source: 'ta-sat', paint: { 'raster-fade-duration': 250, 'raster-contrast': 0.08, 'raster-saturation': 0.12 } },
        { id: 'ta-hill', type: 'hillshade', source: 'ta-dem', paint: { 'hillshade-exaggeration': 0.25, 'hillshade-shadow-color': 'rgba(0,0,0,0.5)', 'hillshade-highlight-color': 'rgba(255,255,255,0.12)' } }].concat(keep) });
  }

  // the globe is always used now (Logan 2026-12-07 05:25Z); the cookie note no longer turns it off
  function refused() { return false; }
  function start() {
    if (map || refused()) return;
    if (navigator.onLine === false) { waitNote('The map needs a connection. It loads by itself when you are back online.'); return; }
    waitNote('Loading the map…');
    if (!document.querySelector('link[href="vendor/maplibre/maplibre-gl.css"]')) {
      var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'vendor/maplibre/maplibre-gl.css'; document.head.appendChild(css);
    }
    if (ml) { init(); return; }
    import('./vendor/maplibre/maplibre-gl.mjs').then(function (m) { ml = m.default || m; if (!refused()) init(); }, off);
  }
  window.addEventListener('ta:consent', function () { start(); });
  // the drawn map is only a stand-in: back online, or back on the page after the globe could not load, it tries again
  window.addEventListener('online', function () { if (!map) start(); });
  document.addEventListener('visibilitychange', function () { if (!map && document.visibilityState === 'visible' && navigator.onLine !== false) start(); });
  start();

  function webgl() { try { var c = document.createElement('canvas'); return !!(window.WebGL2RenderingContext && c.getContext('webgl2')); } catch (e) { return false; } }
  function off() {
    clearInterval(lyr.t); Object.keys(lyr.btn).forEach(function (id) { lyr.btn[id].hidden = true; }); if (lyr.pop) lyr.pop.remove();
    clearTimeout(timer); stage.classList.remove('tm-globe'); TA.onFrame = null; if (styleBtn) styleBtn.hidden = true;
    if (map) { try { map.remove(); } catch (e) { /* already gone */ } map = null; } if (box) box.remove(); box = null; ready = false; pins = {}; rider = null; sig = null; madeKey = '';
    waitNote(navigator.onLine === false ? 'The map needs a connection. It loads by itself when you are back online.' : 'The map did not load.', navigator.onLine !== false);
  }
  function wrap(x) { return ((x + 180) % 360 + 360) % 360 - 180; }
  function init() {
    box = document.createElement('div'); box.className = 'tm-gmap'; box.setAttribute('aria-label', 'Map of the route');
    cv.parentNode.insertBefore(box, cv.nextSibling);
    map = new ml.Map({ container: box, style: url(look), transformStyle: earth, center: [0, 25], zoom: 1.2, attributionControl: false, dragRotate: false,
      pitchWithRotate: false, touchPitch: false, keyboard: false, fadeDuration: 150, maxPitch: 60, renderWorldCopies: true, cooperativeGestures: false });
    map.touchZoomRotate.disableRotation();
    map.addControl(new ml.AttributionControl({ compact: true }), 'bottom-left');
    // the globe shows once its style is in, whether or not every tile has come (a slow tile fills in later); only a style that
    // never arrives (30 seconds in view) leaves the drawn map. A tile or sprite error is not a reason to drop the globe.
    var wait = function () { timer = setTimeout(function () { if (ready) return; if (document.hidden) return wait(); if (map && map.isStyleLoaded && map.isStyleLoaded()) go(); else off(); }, 30000); };
    wait();                                                         // (a page or frame in the background waits until it is seen)
    map.on('error', function (e) { if (!ready && e && !e.tile && !e.sourceId && !(map && map.isStyleLoaded && map.isStyleLoaded()) && /style/i.test(String(e.error && e.error.message || ''))) off(); });
    map.on('style.load', function () {
      try { map.setProjection({ type: 'globe' }); } catch (e) { /* mercator is fine */ }
      if (map.setSky) try { map.setSky({ 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0] }); } catch (e) { /* older style spec */ }
      layers(); sig = null; madeKey = ''; frame(); Object.keys(lyr.on).forEach(function (id) { if (lyr.on[id]) addLayer(id); });   // a new look drops them: put them back
    });
    function go() { if (ready || !map) return; ready = true; clearTimeout(timer); note.hidden = true; stage.classList.add('tm-globe'); TA.onFrame = frame; TA._engineAct.redraw(); layerKit(); lyr.t = setInterval(layerKit, 2000); }
    map.on('load', go);
    map.on('style.load', function () { setTimeout(function () { if (!ready && map && document.visibilityState === 'visible') go(); }, 4000); });   // tiles slow: show the globe anyway
    map.on('move', function (e) { if (e.originalEvent && !driving) manual(); });
    map.on('moveend', function () { if (ready) declutter(); });
    // a press on the globe away from any pin or point tells maptools.js where (add a city, hotel or activity there; 13:30Z)
    map.on('click', function (e) { if (!TA.onMapClick || map.queryRenderedFeatures(e.point).some(function (f) { return /^ly-/.test(f.layer.id); })) return;
      manual(); TA.onMapClick(wrap(e.lngLat.lng), e.lngLat.lat, map.getZoom()); });                   // the camera holds still for it
    styleButton();
  }
  function styleButton() {                                       // Map / Light / Night, kept for next time
    if (styleBtn) { styleBtn.hidden = false; return; }             // started again after a later "allow"
    var zoom = stage.querySelector('.tm-zoom'); if (!zoom) return;
    styleBtn = document.createElement('button'); styleBtn.type = 'button'; styleBtn.id = 'map-look'; styleBtn.className = 'tm-look';
    var set = function () { styleBtn.textContent = LOOKS[look][1]; styleBtn.title = 'Map look: ' + LOOKS[look][1] + ' (press for ' + LOOKS[(look + 1) % LOOKS.length][1] + ')'; styleBtn.dataset.look = LOOKS[look][0]; };
    set(); zoom.appendChild(styleBtn);
    styleBtn.addEventListener('click', function () {
      look = (look + 1) % LOOKS.length; set(); try { localStorage.setItem('ta.maplook.v2', LOOKS[look][0]); } catch (e) { /* private mode */ }
      map.setStyle(url(look), { diff: false, transformStyle: earth });
    });
  }
  function manual() {                                            // the traveller moved the map: the engine's camera follows it
    var E = TA._engine(), c = map.getCenter(), z = map.getZoom();
    TA._engineAct.manual(c.lng, c.lat, Math.pow(2, z) * 512 / 360 / (E.cos * E.scale()));
  }

  // the route's sources and layers: a white casing, the whole route light blue (dashed for boat, bicycle and walking), the part
  // travelled solid dark blue, with no glow (Logan 11:53Z). They sit under the place names so cities stay readable.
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
  // ---- map layers (64h edit 27; Logan 11:26Z, "a "Michelin Star" map toggle feature" and destinations added up from
  // everyone's journeys): each entry of TravelerAi.mapLayers, {id, label, icon, load()} with load() giving a GeoJSON
  // FeatureCollection of points, becomes a toggle beside the zoom buttons. On, its points are drawn on the globe (larger
  // the more weight `w` a point carries) and a press on one opens its card: name, label, place and detail. Entries pushed
  // later are picked up. Only on the globe: "device only" on the cookie note or the drawn map shows none.
  var lyr = { btn: {}, on: {}, data: {}, defs: {}, wired: {}, pop: null, t: 0 }, LCOL = { michelin: '#c8102e', destinations: '#a0308f', stays: '#0f8a7e' };
  function layerKit() {
    var zoom = stage.querySelector('.tm-zoom'); if (!zoom || !map) return;
    (TA.mapLayers || []).forEach(function (L) {
      if (!L || !L.id || typeof L.load !== 'function') return; lyr.defs[L.id] = L;
      if (lyr.btn[L.id]) { lyr.btn[L.id].hidden = false; return; }
      var b = document.createElement('button'), opts = null; b.type = 'button'; b.className = L.chip ? 'tm-chip' : 'tm-layer';
      b.textContent = L.chip ? L.label : (L.icon || '◎');
      b.title = L.label + ': show on the map'; b.setAttribute('aria-label', L.label); b.setAttribute('aria-pressed', 'false');
      // a chip layer (Logan 2026-12-08 03:41Z, "Michelin stars" on the globe): a named chip over the globe, and while it is on,
      // its own filters beside it (L.options [[value, label]], L.value(), L.pick(value)); each pick draws the layer again
      if (L.chip && Array.isArray(L.options) && typeof L.pick === 'function') {
        opts = document.createElement('span'); opts.className = 'tm-chip-opts'; opts.setAttribute('role', 'group'); opts.setAttribute('aria-label', L.label + ': filter'); opts.hidden = true;
        L.options.forEach(function (o) { var q = document.createElement('button'); q.type = 'button'; q.className = 'tm-chip-opt'; q.dataset.v = o[0]; q.textContent = o[1];
          q.setAttribute('aria-pressed', String(typeof L.value === 'function' && L.value() === o[0]));
          q.addEventListener('click', function () { L.pick(o[0]); opts.querySelectorAll('button').forEach(function (z) { z.setAttribute('aria-pressed', String(z === q)); }); if (lyr.on[L.id]) showLayer(L.id); });
          opts.appendChild(q); });
      }
      b.addEventListener('click', function () { var on = lyr.on[L.id] = !lyr.on[L.id]; b.setAttribute('aria-pressed', String(on)); if (opts) opts.hidden = !on; if (on) showLayer(L.id); else hideLayer(L.id); });
      if (L.chip) { var row = stage.querySelector('.tm-chips'); if (!row) { row = document.createElement('div'); row.className = 'tm-chips'; zoom.parentNode.appendChild(row); }
        var wrap = document.createElement('span'); wrap.className = 'tm-chip-set'; wrap.appendChild(b); if (opts) wrap.appendChild(opts); row.appendChild(wrap); }
      else zoom.appendChild(b);
      lyr.btn[L.id] = b; if (L.on) b.click();                                   // a layer that starts on
    });
  }
  function showLayer(id) {
    var L = lyr.defs[id], b = lyr.btn[id];
    var put = function (fc) { fc = fc && Array.isArray(fc.features) ? fc : { type: 'FeatureCollection', features: [] }; lyr.data[id] = fc; if (lyr.on[id]) addLayer(id);
      var n = fc.features.length; if (b) b.title = L.label + ': ' + (n ? n.toLocaleString() + ' on the map (press to hide)' : 'none to show yet'); if (!n) say(L.label + ': none to show yet.'); };
    if (lyr.data[id] && !L.live) put(lyr.data[id]); else Promise.resolve().then(function () { return L.load(); }).then(put, function () { put(null); });
  }
  var LPARTS = ['-dot', '-group', '-count'];
  function hideLayer(id) { LPARTS.forEach(function (k) { if (map && map.getLayer('ly-' + id + k)) map.setLayoutProperty('ly-' + id + k, 'visibility', 'none'); }); if (lyr.pop) lyr.pop.remove(); }
  function say(t) { var n = document.getElementById('map-now'); if (n) n.textContent = t; }
  function addLayer(id) {
    if (!map || !lyr.data[id] || !lyr.on[id]) return; var src = 'ly-' + id, col = LCOL[id] || '#2b7bbf';
    var many = lyr.data[id].features.length > 300;                    // thousands of points (Michelin) gather into counted bubbles
    try { if (map.getSource(src)) map.getSource(src).setData(lyr.data[id]);
      else map.addSource(src, many ? { type: 'geojson', data: lyr.data[id], cluster: true, clusterRadius: 38, clusterMaxZoom: 9 } : { type: 'geojson', data: lyr.data[id] }); }
    catch (e) { return void setTimeout(function () { addLayer(id); }, 400); }                        // a look still loading: try again shortly
    var sz = function (base) { return ['min', 18, ['+', base, ['*', 1.6, ['sqrt', ['to-number', ['get', 'w'], 0]]]]]; },   // zoom has to sit at the top
      r = ['interpolate', ['linear'], ['zoom'], 1, sz(4), 6, sz(6), 12, sz(8)], single = ['!', ['has', 'point_count']];
    // solid dots with a white edge, over the routes (no halo: Logan 11:53Z, no glow anywhere)
    if (!map.getLayer(src + '-dot')) map.addLayer({ id: src + '-dot', type: 'circle', source: src, filter: single, paint: { 'circle-radius': r, 'circle-color': col, 'circle-opacity': 0.92, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
    if (many && !map.getLayer(src + '-group')) {
      map.addLayer({ id: src + '-group', type: 'circle', source: src, filter: ['has', 'point_count'], paint: { 'circle-color': col, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2,
        'circle-radius': ['step', ['get', 'point_count'], 11, 10, 14, 50, 17, 200, 21, 800, 25] } });
      var font = null; (map.getStyle().layers || []).some(function (l) { font = l.layout && l.layout['text-font']; return Array.isArray(font) && typeof font[0] === 'string'; });
      if (Array.isArray(font) && typeof font[0] === 'string') try { map.addLayer({ id: src + '-count', type: 'symbol', source: src, filter: ['has', 'point_count'],   // the look's own font
        layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': font, 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } }); } catch (e) { /* bubbles without numbers */ }
    }
    LPARTS.forEach(function (k) { if (map.getLayer(src + k)) map.setLayoutProperty(src + k, 'visibility', 'visible'); });
    if (lyr.wired[id]) return; lyr.wired[id] = true;
    map.on('click', src + '-dot', function (e) { var f = e.features && e.features[0]; if (!f) return; card(f.geometry.coordinates, f.properties || {}, id); });
    map.on('click', src + '-group', function (e) {                    // a bubble opens up: fly in until its places part
      var f = e.features && e.features[0]; if (!f) return; var at = f.geometry.coordinates;
      Promise.resolve(map.getSource(src).getClusterExpansionZoom(f.properties.cluster_id)).then(function (z) { map.easeTo({ center: at, zoom: Math.min(z, 14), duration: 700 }); }, function () { map.easeTo({ center: at, zoom: map.getZoom() + 2 }); });
    });
    ['-dot', '-group'].forEach(function (k) {
      map.on('mouseenter', src + k, function () { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', src + k, function () { map.getCanvas().style.cursor = ''; });
    });
  }
  function card(at, p, id) {
    var d = el('div', 'ly-card'), L = id && lyr.defs[id]; d.appendChild(el('b', '', p.name || ''));
    [p.label, p.city, p.detail || p.cuisine].forEach(function (t) { if (t) d.appendChild(el('span', '', String(t))); });
    if (p.place && TA._place) { var go = el('button', 'link', 'Trip plan details'); go.type = 'button'; go.addEventListener('click', function () { TA._place(p.place); }); d.appendChild(go); }
    if (L && typeof L.card === 'function') try { var more = L.card(p); if (more) d.appendChild(more); } catch (e) { /* the card without its extra */ }
    if (lyr.pop) lyr.pop.remove(); lyr.pop = new ml.Popup({ closeButton: true, maxWidth: '260px', offset: 8 }).setLngLat(at).setDOMContent(d).addTo(map);
  }
  // what maptools.js asks of the globe: is it up, fly to a place (Follow turns off), a card at a point, a layer drawn again
  TA._gl = { ready: function () { return !!(map && ready); },
    // for anyone checking in the browser console: which engine, which look, and whether the satellite and the 3D ground are on
    info: function () { return { engine: 'MapLibre GL ' + (ml && ml.getVersion ? ml.getVersion() : '?'), globe: !!(map && ready), look: LOOKS[look][1],
      satellite: !!(map && map.getSource && map.getSource('ta-sat')), terrain: !!(map && map.getTerrain && map.getTerrain()) }; },
    fly: function (lon, lat, z) { if (!map || !ready) return false; manual(); map.flyTo({ center: [wrap(lon), lat], zoom: z || 6, pitch: 30, duration: 1600 });
      map.once('moveend', manual); return true; },
    popup: function (lon, lat, node) { if (!map || !ready) return null; if (lyr.pop) lyr.pop.remove(); stage.classList.add('tm-popped');
      lyr.pop = new ml.Popup({ closeButton: true, maxWidth: '280px', offset: 8 }).setLngLat([wrap(lon), lat]).setDOMContent(node).addTo(map);
      lyr.pop.on('close', function () { stage.classList.remove('tm-popped'); }); return lyr.pop; },
    close: function () { if (lyr.pop) lyr.pop.remove(); },
    refresh: function (id) { if (lyr.on[id]) showLayer(id); } };
  TA._basemap = function () { return { open: function (id) { var f = map && map.getLayer('ly-' + id + '-dot') && map.queryRenderedFeatures({ layers: ['ly-' + id + '-dot'] })[0];   // a check opens a card
      if (f) card(f.geometry.coordinates, f.properties || {}, id); return f ? f.properties.name : null; }, layers: Object.keys(lyr.btn), shown: Object.keys(lyr.on).filter(function (k) { return lyr.on[k]; }), drawn: Object.keys(lyr.data).reduce(function (o, k) { o[k] = map && map.getLayer('ly-' + k + '-dot') ? map.queryRenderedFeatures({ layers: LPARTS.map(function (x) { return 'ly-' + k + x; }).filter(function (x) { return map.getLayer(x); }) }).length : 0; return o; }, {}), on: ready && !!map, look: LOOKS[look][1], projection: map && map.getProjection ? (map.getProjection() || {}).type : null }; };
})();
