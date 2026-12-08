(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA) return;
  var SRC = 'https://tiles.openfreemap.org/planet', T = 512, DZ = 14, RAD = Math.PI / 180, ASK = { credentials: 'omit', referrerPolicy: 'no-referrer' };
  var source = null, data = {}, held = [], line = Promise.resolve(), dec = new TextDecoder();
  var INK = { land: '#f1f2ee', green: '#e2ead9', water: '#c5d3da', air: '#e6e5e1', house: '#e4e2dc', edge: '#d3d0c8', road: '#ffffff', thin: '#dad7cf', rail: '#c8c5cf', text: '#4d5560', street: '#7c8188', stop: '#5a6b8c', halo: 'rgba(255,255,255,.85)' };
  var WANT = { water: 1, waterway: 1, landcover: 1, park: 1, aeroway: 1, building: 1, transportation: 1, transportation_name: 1, place: 1, poi: 1 };
  var KEYS = { 'class': 1, brunnel: 1, name: 1, 'name:en': 1, 'name:latin': 1, rank: 1 };
  var ROAD = { motorway: [3.2, 5], trunk: [2.8, 6], primary: [2.4, 8], secondary: [2, 10], tertiary: [1.6, 11], minor: [1, 12], busway: [1, 13], service: [.6, 14], track: [.5, 14], path: [.5, 15] };
  var ORDER = ['path', 'track', 'service', 'busway', 'minor', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'];
  var PLACE = { country: [0, '700 12px '], city: [0, '600 15px '], town: [8, '600 13px '], village: [11, '500 12px '], suburb: [11, '500 12px '], quarter: [13, '500 11.5px '], neighbourhood: [14, '500 11px '] };

  function Pb(u, p, e) { this.u = u; this.p = p; this.e = e; }
  Pb.prototype.v = function () { var u = this.u, r = 0, m = 1, b; do { b = u[this.p++]; r += (b & 127) * m; m *= 128; } while (b & 128); return r; };
  Pb.prototype.sub = function () { var n = this.v(), s = new Pb(this.u, this.p, this.p + n); this.p += n; return s; };
  Pb.prototype.str = function () { var n = this.v(), s = dec.decode(this.u.subarray(this.p, this.p + n)); this.p += n; return s; };
  Pb.prototype.skip = function (w) { if (w === 0) this.v(); else if (w === 1) this.p += 8; else if (w === 2) { var n = this.v(); this.p += n; } else if (w === 5) this.p += 4; else this.p = this.e; };
  Pb.prototype.each = function (fn) { while (this.p < this.e) { var k = this.v(), w = k % 8; if (fn.call(this, (k - w) / 8, w) !== true) this.skip(w); } };
  function zz(v) { return (v >>> 1) ^ -(v & 1); }
  function value(s) { var r = null; s.each(function (f) { var u = this.u;
    if (f === 1) { r = this.str(); return true; }
    if (f === 2) { r = new DataView(u.buffer, u.byteOffset + this.p, 4).getFloat32(0, true); this.p += 4; return true; }
    if (f === 3) { r = new DataView(u.buffer, u.byteOffset + this.p, 8).getFloat64(0, true); this.p += 8; return true; }
    if (f === 4 || f === 5) { r = this.v(); return true; }
    if (f === 6) { var z = this.v(); r = z % 2 ? -(z + 1) / 2 : z / 2; return true; }
    if (f === 7) { r = !!this.v(); return true; } }); return r; }
  function decode(buf) { var u = new Uint8Array(buf), out = { u: u };
    new Pb(u, 0, u.length).each(function (f) { if (f !== 3) return; var L = this.sub(), from = L.p, name = '', ext = 4096, keys = [], vals = [], feats = [];
      L.each(function (g) { if (g === 1) { name = this.str(); return true; } if (g === 5) { ext = this.v(); return true; } });
      if (!WANT[name]) return true;
      L.p = from; L.each(function (g) { if (g === 2) { feats.push(this.sub()); return true; } if (g === 3) { keys.push(this.str()); return true; } if (g === 4) { vals.push(this.sub()); return true; } });
      out[name] = { ext: ext, f: feats.map(function (F) { var o = { t: 0, s: 0, e: 0 }, tags = null;
        F.each(function (h) { if (h === 3) { o.t = this.v(); return true; } if (h === 2) { tags = this.sub(); return true; } if (h === 4) { var g = this.sub(); o.s = g.p; o.e = g.e; return true; } });
        while (tags && tags.p < tags.e) { var k = keys[tags.v()], i = tags.v(); if (KEYS[k]) { if (vals[i] instanceof Pb) vals[i] = value(vals[i]); o[k] = vals[i]; } }
        return o; }) };
      return true; });
    return out; }
  function trace(c, u, s, e, k, ox, oy) { var p = new Pb(u, s, e), x = 0, y = 0, v, cmd, n;
    while (p.p < e) { v = p.v(); cmd = v & 7; n = v >>> 3; if (cmd === 7) { c.closePath(); continue; }
      while (n--) { x += zz(p.v()); y += zz(p.v()); if (cmd === 1) c.moveTo(x * k + ox, y * k + oy); else c.lineTo(x * k + ox, y * k + oy); } } }
  function path(u, s, e) { var p = new Pb(u, s, e), x = 0, y = 0, out = [], v, cmd, n;
    while (p.p < e) { v = p.v(); cmd = v & 7; n = v >>> 3; if (cmd === 7 || (cmd === 1 && out.length)) break; while (n--) { x += zz(p.v()); y += zz(p.v()); out.push([x, y]); } }
    return out; }
  function label(f) { return f['name:en'] || f['name:latin'] || f.name || ''; }
  function names(d) { var out = [], u = d.u;
    function spot(L, f) { var p = path(u, f.s, f.e)[0]; return p && p[0] >= 0 && p[1] >= 0 && p[0] < L.ext && p[1] < L.ext ? [p[0] / L.ext, p[1] / L.ext] : null; }
    if (d.place) d.place.f.forEach(function (f) { var q = PLACE[f['class']], n = label(f), p = q && n && f.t === 1 && spot(d.place, f); if (p) out.push({ n: n, x: p[0], y: p[1], z: q[0], font: q[1], ink: INK.text, o: (f.rank || 9) + q[0] * 2 }); });
    if (d.poi) d.poi.f.forEach(function (f) { var n = label(f), p = f['class'] === 'railway' && n && f.t === 1 && spot(d.poi, f); if (p) out.push({ n: n, x: p[0], y: p[1], z: 14, font: '500 11px ', ink: INK.stop, dot: 1, o: 50 + (f.rank || 9) }); });
    if (d.transportation_name) d.transportation_name.f.forEach(function (f) { var q = ROAD[f['class']], n = label(f), L = d.transportation_name; if (!q || !n || f.t !== 2) return;
      out.push({ n: n, pts: path(u, f.s, f.e).map(function (p) { return [p[0] / L.ext, p[1] / L.ext]; }), z: Math.max(14, q[1] + 3), font: '500 10.5px ', ink: INK.street, o: 80 + q[1] }); });
    return out.sort(function (a, b) { return a.o - b.o; }); }
  function paint(cv, d, Z, k, ox, oy, r) { var c = cv.getContext('2d'), u = d.u, tr = d.transportation; c.setTransform(r, 0, 0, r, 0, 0); c.fillStyle = INK.land; c.fillRect(0, 0, T, T); c.lineJoin = c.lineCap = 'round';
    function run(L, type, pick) { var q = k * 4096 / L.ext; c.beginPath(); for (var i = 0, f; i < L.f.length; i++) { f = L.f[i]; if (f.t === type && (!pick || pick(f))) trace(c, u, f.s, f.e, q, ox, oy); } }
    function fill(n, ink, pick) { if (d[n]) { run(d[n], 3, pick); c.fillStyle = ink; c.fill(); } }
    function stroke(n, ink, w, pick) { if (d[n]) { run(d[n], 2, pick); c.strokeStyle = ink; c.lineWidth = w; c.stroke(); } }
    function wide(cl) { var q = ROAD[cl]; return q && Z >= q[1] ? Math.max(.7, Math.min(26, q[0] * Math.pow(1.6, Z - 13))) : 0; }
    fill('landcover', INK.green, function (f) { return f['class'] === 'wood' || f['class'] === 'grass' || f['class'] === 'wetland'; }); fill('park', INK.green);
    fill('water', INK.water); stroke('waterway', INK.water, Z > 13 ? 2 : 1); fill('aeroway', INK.air); stroke('aeroway', INK.air, Z > 12 ? 4 : 1.5);
    if (Z > 14) fill('building', INK.house);
    if (!tr) return;
    fill('transportation', INK.road, function (f) { return f['class'] !== 'pier'; });
    ORDER.forEach(function (cl) { var w = wide(cl); if (!w) return; run(tr, 2, function (f) { return f['class'] === cl; }); c.strokeStyle = w < 1.8 ? INK.thin : INK.edge; c.lineWidth = w < 1.8 ? w : w + 2; c.stroke(); });
    ORDER.forEach(function (cl) { var w = wide(cl); if (w < 1.8) return; run(tr, 2, function (f) { return f['class'] === cl; }); c.strokeStyle = INK.road; c.lineWidth = w; c.stroke(); });
    if (Z > 10) stroke('transportation', INK.rail, Z > 13 ? 1.6 : 1, function (f) { return (f['class'] === 'rail' || f['class'] === 'transit') && f.brunnel !== 'tunnel'; }); }

  function tiles() { return source || (source = fetch(SRC, ASK).then(function (r) { if (!r.ok) throw new Error('tiles'); return r.json(); }).then(function (j) { return j.tiles[0]; }).catch(function (e) { source = null; throw e; })); }
  function load(z, x, y) { var k = z + '/' + x + '/' + y; if (data[k]) return data[k];
    held.push(k); while (held.length > 36) delete data[held.shift()];
    return data[k] = tiles().then(function (t) { return fetch(t.replace('{z}', z).replace('{x}', x).replace('{y}', y), ASK); }).then(function (r) { if (r.status === 204 || r.status === 404) return new ArrayBuffer(0); if (!r.ok) throw new Error('tile'); return r.arrayBuffer(); })
      .then(decode).catch(function (e) { delete data[k]; throw e; }); }
  function px(lon, lat, z) { var s = T * Math.pow(2, z), n = Math.max(-.9999, Math.min(.9999, Math.sin(lat * RAD))); return [(lon + 180) / 360 * s, (.5 - Math.log((1 + n) / (1 - n)) / (4 * Math.PI)) * s]; }
  function ll(x, y, z) { var s = T * Math.pow(2, z), n = Math.PI - 2 * Math.PI * y / s; return [x / s * 360 - 180, Math.atan(.5 * (Math.exp(n) - Math.exp(-n))) / RAD]; }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }
  function expr(e, p, z) { if (!Array.isArray(e)) return e; var op = e[0], a = e.slice(1), x, s, i;
    if (op === 'get') return p[a[0]]; if (op === 'literal') return a[0]; if (op === 'zoom') return z; if (op === '!') return !expr(a[0], p, z);
    if (op === '==') return expr(a[0], p, z) === expr(a[1], p, z); if (op === '!=') return expr(a[0], p, z) !== expr(a[1], p, z);
    if (op === 'in') { x = expr(a[1], p, z); return x && x.indexOf ? x.indexOf(expr(a[0], p, z)) >= 0 : false; }
    if (op === 'interpolate') { x = expr(a[1], p, z); s = a.slice(2); if (x <= s[0]) return s[1];
      for (i = 2; i < s.length; i += 2) if (x <= s[i]) return s[i - 1] + (s[i + 1] - s[i - 1]) * (x - s[i - 2]) / (s[i] - s[i - 2]); return s[s.length - 1]; }
    return null; }

  function FMap(o) { var m = this, box = o.container; m.el = box; m.c = (o.center || [0, 0]).slice(); m.min = o.minZoom == null ? 2 : o.minZoom; m.z = m.zz(o.zoom == null ? 13 : o.zoom); m.h = {}; m.src = {}; m.lays = []; m.marks = []; m.tiles = {}; m.keys = []; m.miss = {}; m.w = m.h0 = 0; m.r = 1; m.raf = 0; m.rolled = 0;
    box.textContent = ''; box.classList.add('fmap'); m.cv = el('canvas'); m.cv.setAttribute('role', 'img'); m.cv.setAttribute('aria-label', 'Map'); m.layer = el('div', 'fmap-marks');
    var ctl = el('div', 'fmap-ctl'), zin = el('button', '', '+'), zout = el('button', '', '−'), by = el('p', 'fmap-by');
    zin.type = zout.type = 'button'; zin.setAttribute('aria-label', 'Zoom in'); zout.setAttribute('aria-label', 'Zoom out'); zin.onclick = function () { m.zoomBy(1, null, true); }; zout.onclick = function () { m.zoomBy(-1, null, true); }; ctl.appendChild(zin); ctl.appendChild(zout);
    [['OpenFreeMap', 'https://openfreemap.org'], ['© OpenMapTiles', 'https://www.openmaptiles.org/'], ['Data from OpenStreetMap', 'https://www.openstreetmap.org/copyright']].forEach(function (q) { var a = el('a', '', q[0]); a.href = q[1]; a.target = '_blank'; a.rel = 'noopener'; by.appendChild(a); by.appendChild(document.createTextNode(' ')); });
    if (o.credit === 'left') by.classList.add('left');
    box.appendChild(m.cv); box.appendChild(m.layer); if (o.controls !== false) box.appendChild(ctl); box.appendChild(by);
    var cv = m.cv, pts = {}, start = null, moved = false, gap = 0;
    function at(e) { var b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; }
    function two() { var k = Object.keys(pts), a = pts[k[0]], b = pts[k[1]]; return { d: Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; }
    cv.addEventListener('pointerdown', function (e) { if (e.button) return; pts[e.pointerId] = at(e); try { cv.setPointerCapture(e.pointerId); } catch (x) { }
      if (Object.keys(pts).length === 1) { start = at(e); moved = false; } else { gap = two().d; moved = true; } box.classList.add('drag'); });
    cv.addEventListener('pointermove', function (e) { var was = pts[e.pointerId], now; if (!was) return; now = at(e);
      if (Object.keys(pts).length > 1) { pts[e.pointerId] = now; var t = two(); if (gap && (t.d > gap * 1.5 || t.d < gap / 1.5)) { m.zoomBy(t.d > gap ? 1 : -1, t.m, true); gap = t.d; } return; }
      if (!moved && Math.abs(now[0] - start[0]) + Math.abs(now[1] - start[1]) < 5) return; moved = true; pts[e.pointerId] = now; m.panBy(was[0] - now[0], was[1] - now[1], true); });
    function up(e) { if (!pts[e.pointerId]) return; var p = at(e); delete pts[e.pointerId]; if (Object.keys(pts).length) return; box.classList.remove('drag'); if (moved) m.fire('moveend', { originalEvent: e }); else if (e.type === 'pointerup') m.fire('click', { lngLat: m.lngLat(p), point: { x: p[0], y: p[1] } }); }
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('dblclick', function (e) { e.preventDefault(); m.zoomBy(1, at(e), true); });
    cv.addEventListener('wheel', function (e) { e.preventDefault(); var now = Date.now(); if (now - m.rolled < 160) return; m.rolled = now; m.zoomBy(e.deltaY < 0 ? 1 : -1, at(e), true); }, { passive: false });
    if (window.ResizeObserver) { m.ro = new ResizeObserver(function () { m.resize(); }); m.ro.observe(box); }
    m.resize(); setTimeout(function () { if (!m.gone) { m.fire('style.load', {}); m.fire('load', {}); } }, 0); }
  FMap.prototype.zz = function (z) { return Math.max(this.min, Math.min(18, +z || 0)); };
  FMap.prototype.on = function (t, f) { if (typeof f === 'function') (this.h[t] = this.h[t] || []).push(f); return this; };
  FMap.prototype.once = function (t, f) { var m = this, g = function (e) { m.h[t] = m.h[t].filter(function (x) { return x !== g; }); f(e); }; return m.on(t, g); };
  FMap.prototype.fire = function (t, e) { (this.h[t] || []).slice().forEach(function (f) { f(e); }); };
  FMap.prototype.getCenter = function () { return { lng: this.c[0], lat: this.c[1] }; };
  FMap.prototype.getZoom = function () { return this.z; };
  FMap.prototype.getCanvas = function () { return this.cv; };
  FMap.prototype.getStyle = function () { return { layers: [] }; };
  FMap.prototype.isStyleLoaded = function () { return !this.gone; };
  FMap.prototype.project = function (p) { var q = Array.isArray(p) ? p : [p.lng, p.lat], o = this.origin(), v = px(q[0], q[1], this.z), W = T * Math.pow(2, this.z), x = v[0] - o[0];
    return { x: x - Math.round((x - this.w / 2) / W) * W, y: v[1] - o[1] }; };
  FMap.prototype.flyTo = function (o) { var m = this; m.jumpTo(o); setTimeout(function () { m.fire('moveend', {}); }, 0); return m; };
  FMap.prototype.easeTo = FMap.prototype.flyTo;
  function Src(m, d) { this.m = m; this.data = d; }
  Src.prototype.setData = function (d) { this.data = d; this.m.draw(); return this; };
  FMap.prototype.addSource = function (id, o) { this.src[id] = new Src(this, o && o.data); return this; };
  FMap.prototype.getSource = function (id) { return this.src[id]; };
  FMap.prototype.getLayer = function (id) { return this.lays.filter(function (L) { return L.id === id; })[0]; };
  FMap.prototype.addLayer = function (L) { if (!L || L.type !== 'line') return this; var p = L.paint || {}, f = L.filter;
    this.lays.push({ id: L.id, source: L.source, color: p['line-color'] || '#000', opacity: p['line-opacity'] == null ? 1 : p['line-opacity'], dash: p['line-dasharray'] || null,
      pick: f ? function (q) { return !!expr(f, q, 0); } : function () { return true; }, width: function (z) { return +expr(p['line-width'] == null ? 1 : p['line-width'], {}, z) || 1; } });
    this.draw(); return this; };
  FMap.prototype.paths = function (c, o) { var m = this, W = T * Math.pow(2, m.z);
    m.lays.forEach(function (L) { var s = m.src[L.source], fs = s && s.data && s.data.features || [], wd = L.width(m.z), any = false; if (!fs.length) return;
      c.save(); c.globalAlpha = L.opacity; c.strokeStyle = L.color; c.lineWidth = wd; c.lineJoin = 'round'; c.lineCap = L.dash ? 'butt' : 'round'; c.setLineDash(L.dash ? L.dash.map(function (v) { return v * wd; }) : []); c.beginPath();
      fs.forEach(function (f) { var g = f.geometry; if (!g || !L.pick(f.properties || {})) return;
        (g.type === 'MultiLineString' ? g.coordinates : g.type === 'LineString' ? [g.coordinates] : []).forEach(function (pts) { var lo = Infinity, hi = -Infinity, k,
          q = pts.map(function (p) { var v = px(p[0], p[1], m.z); v[0] -= o[0]; v[1] -= o[1]; lo = Math.min(lo, v[0]); hi = Math.max(hi, v[0]); return v; });
          for (k = Math.floor((-wd - hi) / W); lo + k * W <= m.w + wd; k++) { if (hi + k * W < -wd) continue; any = true; q.forEach(function (v, i) { if (i) c.lineTo(v[0] + k * W, v[1]); else c.moveTo(v[0] + k * W, v[1]); }); } }); });
      if (any) c.stroke(); c.restore(); }); };
  FMap.prototype.origin = function () { var p = px(this.c[0], this.c[1], this.z), r = this.r; return [Math.round((p[0] - this.w / 2) * r) / r, Math.round((p[1] - this.h0 / 2) * r) / r]; };
  FMap.prototype.lngLat = function (p) { var o = this.origin(), q = ll(o[0] + p[0], o[1] + p[1], this.z); return { lng: q[0], lat: q[1] }; };
  FMap.prototype.center = function (c) { this.c = [((c[0] + 540) % 360) - 180, Math.max(-85, Math.min(85, c[1]))]; };
  FMap.prototype.panBy = function (dx, dy, user) { var p = px(this.c[0], this.c[1], this.z); this.center(ll(p[0] + dx, p[1] + dy, this.z)); this.draw(); if (user) this.fire('move', { originalEvent: user }); };
  FMap.prototype.zoomBy = function (d, at, user) { var z = this.zz(this.z + d), g, q; if (z === this.z) return; at = at || [this.w / 2, this.h0 / 2]; g = this.lngLat(at); this.z = z;
    q = px(g.lng, g.lat, z); this.center(ll(q[0] - at[0] + this.w / 2, q[1] - at[1] + this.h0 / 2, z)); this.draw(); if (user) { this.fire('move', { originalEvent: user }); this.fire('moveend', { originalEvent: user }); } };
  FMap.prototype.jumpTo = function (o) { if (o.center) this.center(Array.isArray(o.center) ? o.center : [o.center.lng, o.center.lat]); if (o.zoom != null) this.z = this.zz(o.zoom); this.draw(); return this; };
  FMap.prototype.fitBounds = function (b, o) { o = o || {}; var pad = o.padding || 0, a = px(b.w, b.n, 0), c = px(b.e, b.s, 0), w = Math.max(40, (this.w || 400) - 2 * pad), h = Math.max(40, (this.h0 || 300) - 2 * pad);
    return this.jumpTo({ center: ll((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, 0), zoom: Math.min(o.maxZoom == null ? 18 : o.maxZoom, Math.floor(Math.log(Math.min(w / Math.max(1e-9, c[0] - a[0]), h / Math.max(1e-9, c[1] - a[1]))) / Math.LN2)) }); };
  FMap.prototype.resize = function () { var w = this.el.clientWidth, h = this.el.clientHeight, r = Math.min(2, window.devicePixelRatio || 1); if (!w || !h) return this;
    if (w !== this.w || h !== this.h0 || r !== this.r) { this.w = w; this.h0 = h; this.r = r; this.cv.width = Math.round(w * r); this.cv.height = Math.round(h * r); this.font = getComputedStyle(this.el).fontFamily || 'sans-serif'; }
    this.draw(); return this; };
  FMap.prototype.draw = function () { var m = this; if (m.raf || m.gone) return; m.raf = requestAnimationFrame(function () { m.raf = 0; m.render(); }); };
  FMap.prototype.remove = function () { this.gone = true; if (this.raf) cancelAnimationFrame(this.raf); if (this.ro) this.ro.disconnect(); this.el.textContent = ''; this.el.classList.remove('fmap'); };
  FMap.prototype.tile = function (Z, X, Y) { var m = this, key = Z + '/' + X + '/' + Y, t = m.tiles[key]; if (t) return t;
    var sh = Math.max(0, Z - DZ), f = Math.pow(2, sh), dx = Math.floor(X / f), dy = Math.floor(Y / f); t = m.tiles[key] = { ok: false, cv: null, d: null, k: (Z - sh) + '/' + dx + '/' + dy, x: dx, y: dy, f: f };
    m.keys.push(key); while (m.keys.length > 40) delete m.tiles[m.keys.shift()];
    load(Z - sh, dx, dy).then(function (d) { line = line.then(function () { return new Promise(function (go) { setTimeout(function () {
      if (m.tiles[key] === t && !m.gone) { try { var r = m.r, cv = el('canvas'); cv.width = cv.height = Math.round(T * r); paint(cv, d, Z, T / 4096 * f, -(X - dx * f) * T, -(Y - dy * f) * T, r); d.names = d.names || names(d); t.cv = cv; t.d = d; t.ok = true; m.draw(); } catch (e) { } }
      go(); }, 0); }); }); }, function () { m.miss[key] = (m.miss[key] || 0) + 1; if (m.miss[key] < 4) setTimeout(function () { if (m.tiles[key] === t) { delete m.tiles[key]; m.draw(); } }, 5000); });
    return t; };
  FMap.prototype.render = function () { var m = this, Z = Math.round(m.z), n = Math.pow(2, Z), S = T * Math.pow(2, m.z - Z), w = m.w, h = m.h0, c, o, X, Y, x, t, u, i, j, half, seen = {}, sets = [];
    if (!w || m.gone) return; c = m.cv.getContext('2d'); o = m.origin(); c.setTransform(m.r, 0, 0, m.r, 0, 0); c.fillStyle = INK.land; c.fillRect(0, 0, w, h);
    for (Y = Math.floor(o[1] / S); Y * S < o[1] + h; Y++) for (X = Math.floor(o[0] / S); X * S < o[0] + w; X++) { if (Y < 0 || Y >= n) continue; x = ((X % n) + n) % n; t = m.tile(Z, x, Y);
      if (t.ok) { c.drawImage(t.cv, X * S - o[0], Y * S - o[1], S, S); if (!seen[t.k + '/' + (X - x)]) { seen[t.k + '/' + (X - x)] = 1; sets.push([t, (X - x) * S]); } continue; }
      u = m.tiles[(Z - 1) + '/' + (x >> 1) + '/' + (Y >> 1)];
      if (u && u.ok) { half = u.cv.width / 2; c.drawImage(u.cv, (x & 1) * half, (Y & 1) * half, half, half, X * S - o[0], Y * S - o[1], S, S); continue; }
      for (i = 0; i < 2; i++) for (j = 0; j < 2; j++) { u = m.tiles[(Z + 1) + '/' + (x * 2 + i) + '/' + (Y * 2 + j)]; if (u && u.ok) c.drawImage(u.cv, X * S - o[0] + i * S / 2, Y * S - o[1] + j * S / 2, S / 2, S / 2); } }
    m.paths(c, o); m.words(c, sets, o, S, Z); m.marks.forEach(function (k) { m.place(k); }); };
  FMap.prototype.words = function (c, sets, o, S, Z) { var m = this, boxes = [], said = {}, all = [];
    function free(x, y, bw, bh) { var b = [x - bw / 2 - 3, y - bh / 2 - 2, x + bw / 2 + 3, y + bh / 2 + 2], i; if (b[2] < 0 || b[3] < 0 || b[0] > m.w || b[1] > m.h0) return false;
      for (i = 0; i < boxes.length; i++) if (b[0] < boxes[i][2] && b[2] > boxes[i][0] && b[1] < boxes[i][3] && b[3] > boxes[i][1]) return false; boxes.push(b); return true; }
    function write(l, x, y, turn) { c.save(); c.translate(x, y); if (turn) c.rotate(turn); c.lineWidth = 3; c.strokeStyle = INK.halo; c.strokeText(l.n, 0, 0); c.fillStyle = l.ink; c.fillText(l.n, 0, 0); c.restore(); }
    sets.forEach(function (s) { var t = s[0], span = S * t.f; t.d.names.forEach(function (l) { if (Z >= l.z) all.push([l, t.x * span + s[1] - o[0], t.y * span - o[1], span]); }); });
    all.sort(function (a, b) { return a[0].o - b[0].o; }); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    all.forEach(function (q) { var l = q[0], span = q[3], x, y, tw, p, len = 0, i, mid, a, was;
      c.font = l.font + m.font; tw = l.w || (l.w = c.measureText(l.n).width);
      if (!l.pts) { x = q[1] + l.x * span; y = q[2] + l.y * span; if (l.dot) { if (!free(x, y + 6, tw, 22)) return; c.fillStyle = l.ink; c.fillRect(x - 3, y - 6, 6, 6); write(l, x, y + 9); } else if (free(x, y, tw, 15)) write(l, x, y); return; }
      p = l.pts.map(function (v) { return [q[1] + v[0] * span, q[2] + v[1] * span]; }); for (i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      if (len < tw + 16) return; mid = len / 2;
      for (i = 1; i < p.length; i++) { a = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (mid <= a) break; mid -= a; } if (i >= p.length) return;
      x = p[i - 1][0] + (p[i][0] - p[i - 1][0]) * mid / a; y = p[i - 1][1] + (p[i][1] - p[i - 1][1]) * mid / a; a = Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0]); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI;
      was = said[l.n] || (said[l.n] = []); if (was.some(function (k) { return Math.abs(k[0] - x) + Math.abs(k[1] - y) < 260; })) return;
      if (free(x, y, Math.abs(Math.cos(a)) * tw + Math.abs(Math.sin(a)) * 13, Math.abs(Math.sin(a)) * tw + Math.abs(Math.cos(a)) * 13)) { was.push([x, y]); write(l, x, y, a); } }); };
  FMap.prototype.place = function (k) { var p = this.project(k.p); k.box.style.left = p.x + 'px'; k.box.style.top = p.y + 'px'; k.box.style.zIndex = k.el.style.zIndex; };

  function Marker(o) { o = o || {}; this.el = o.element || el('div'); this.box = el('div', 'fmap-mk' + (o.anchor === 'bottom' ? ' fmap-b' : o.anchor === 'left' ? ' fmap-l' : '')); this.box.appendChild(this.el); this.p = [0, 0]; this.m = null; }
  Marker.prototype.setLngLat = function (p) { this.p = Array.isArray(p) ? [p[0], p[1]] : [p.lng, p.lat]; if (this.m) this.m.place(this); return this; };
  Marker.prototype.getLngLat = function () { return { lng: this.p[0], lat: this.p[1] }; };
  Marker.prototype.getElement = function () { return this.el; };
  Marker.prototype.addTo = function (m) { this.m = m; m.marks.push(this); m.layer.appendChild(this.box); m.place(this); return this; };
  Marker.prototype.remove = function () { var m = this.m; if (m) m.marks = m.marks.filter(function (k) { return k !== this; }, this); if (this.box.parentNode) this.box.parentNode.removeChild(this.box); this.m = null; return this; };
  function Bounds() { this.w = this.s = Infinity; this.e = this.n = -Infinity; }
  Bounds.prototype.extend = function (p) { this.w = Math.min(this.w, p[0]); this.e = Math.max(this.e, p[0]); this.s = Math.min(this.s, p[1]); this.n = Math.max(this.n, p[1]); return this; };

  function Popup(o) { o = o || {}; var p = this, d = el('div', 'fmap-pop'); Marker.call(this, { element: d, anchor: 'bottom' }); this.box.classList.add('fmap-popbox'); this.body = el('div'); d.appendChild(this.body); this.h = {}; d.style.zIndex = '300';
    if (o.maxWidth) d.style.maxWidth = o.maxWidth;
    if (o.closeButton !== false) { var x = el('button', 'fmap-pop-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.onclick = function () { p.remove(); }; d.appendChild(x); } }
  Popup.prototype = Object.create(Marker.prototype);
  Popup.prototype.setDOMContent = function (n) { this.body.textContent = ''; this.body.appendChild(n); return this; };
  Popup.prototype.on = function (t, f) { (this.h[t] = this.h[t] || []).push(f); return this; };
  Popup.prototype.remove = function () { var was = !!this.m; Marker.prototype.remove.call(this); if (was) (this.h.close || []).forEach(function (f) { f(); }); return this; };

  TA.flatmap = { Map: FMap, Marker: Marker, Popup: Popup, LngLatBounds: Bounds };
})();
