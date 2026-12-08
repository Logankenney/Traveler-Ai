(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext) return;
  var KINDS = [['all', 'All'], ['restaurant', 'Restaurants'], ['cafe', 'Cafés'], ['bar', 'Bars']], SUB = { restaurant: 'dinner', cafe: 'breakfast', bar: 'drinks' }, MAX_USE = 500, NEAR = 0.15;
  var pickKind = 'all', index = null, cities = {}, credit = {};
  function X() { return TA.ext(); }

  function getJSON(u) { return fetch(u, { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }
  function loadIndex() { return index || (index = getJSON('places/index.json').then(function (j) { return Array.isArray(j) ? j : j && Array.isArray(j.cities) ? j.cities : []; }).catch(function (e) { index = null; throw e; })); }
  function loadCity(c) { var f = String(c.file || 'places/' + c.slug + '.json'); if (!/^places\/[a-z0-9-]+\.json$/.test(f)) return Promise.resolve(null);
    return cities[f] || (cities[f] = getJSON(f).then(function (j) { if (j && j.attribution) credit[j.city || c.city] = lines(j.attribution); return j; }).catch(function () { delete cities[f]; return null; })); }

  function lines(a) { return (Array.isArray(a) ? a : [a]).map(function (q) { return String(q || '').trim().slice(0, 200); }).filter(Boolean).slice(0, 6).join(' · '); }
  function cityAt(lat, lon) { return loadIndex().then(function (list) { var c = list.filter(function (c) { return c && covers(c, { lat: lat, lon: lon }); })[0]; return c ? loadCity(c) : null; }, function () { return null; }); }
  function spots() { var x = X(), seen = {}, out = [];
    function add(n) { var q = n && x.place(n); if (q && !seen[q[0]]) { seen[q[0]] = 1; out.push({ name: q[0], lat: q[1], lon: q[2] }); } }
    x.db.trips.forEach(function (t) { add(t.destination); (t.stops || []).forEach(add); });
    x.db.legs.forEach(function (l) { add(l.from); add(l.to); });
    return out; }
  function covers(c, s) { var b = c.bbox; return Array.isArray(b) && b.length === 4 && s.lon >= b[0] - NEAR && s.lon <= b[2] + NEAR && s.lat >= b[1] - NEAR && s.lat <= b[3] + NEAR; }
  function wanted(list) { var s = spots(); return list.filter(function (c) { return c && s.some(function (p) { return covers(c, p); }); }).slice(0, 12); }

  function feature(p, j) { var kind = KINDS.some(function (k) { return k[0] === p.kind; }) ? p.kind : 'restaurant';
    return { type: 'Feature', geometry: { type: 'Point', coordinates: [+p.lon, +p.lat] }, properties: {
      pid: String(p.id || ''), name: String(p.name || '').slice(0, 80), kind: kind, label: KINDS.filter(function (k) { return k[0] === kind; })[0][1].replace(/s$/, '') + (p.price ? ' · ' + '$'.repeat(Math.max(1, Math.min(4, +p.price || 1))) : ''),
      city: [j.city, j.country].filter(Boolean).join(', '), town: j.city || '', cuisine: p.cuisine ? String(p.cuisine).replace(/[;_]/g, ', ') : '', w: Math.max(0, +p.rank || 0), url: /^https?:\/\//.test(p.url || '') ? String(p.url) : '' } }; }
  function load() {
    return loadIndex().then(function (list) { return Promise.all(wanted(list).map(loadCity)); }).then(function (js) {
      var feats = []; js.forEach(function (j) { if (j && Array.isArray(j.places)) j.places.forEach(function (p) { if (isFinite(+p.lat) && isFinite(+p.lon) && (pickKind === 'all' || p.kind === pickKind)) feats.push(feature(p, j)); }); });
      return { type: 'FeatureCollection', features: feats }; }, function () { return { type: 'FeatureCollection', features: [] }; }); }

  function use(kind, p) { var x = X(), u = x.db.mapUse = Array.isArray(x.db.mapUse) ? x.db.mapUse : [];
    if (!p || !p.pid) return; var at = new Date().toISOString(); u.push({ id: 'mu-' + at + '-' + Math.random().toString(36).slice(2, 7), at: at, kind: kind, placeId: p.pid, lat: Math.round(p.lat * 1e5) / 1e5, lon: Math.round(p.lon * 1e5) / 1e5, city: p.town || '' });
    if (u.length > MAX_USE) u.splice(0, u.length - MAX_USE); x.save(); }
  function openTrips() { var x = X(); return x.db.trips.filter(function (t) { return x.tripStatus(t) !== 'past'; }).sort(function (a, b) { return String(a.start || '9').localeCompare(String(b.start || '9')); }); }
  function onTrip(t, p) { return X().db.items.some(function (i) { return i.tripId === t.id && (i.mapId === p.pid || String(i.name || '').toLowerCase() === p.name.toLowerCase()); }); }
  function card(props) {
    var p = { pid: String(props.pid || ''), name: String(props.name || ''), kind: String(props.kind || 'restaurant'), town: String(props.town || ''), city: String(props.city || ''), cuisine: String(props.cuisine || ''), url: String(props.url || ''), lat: 0, lon: 0 };
    var box = document.createElement('div'), ts = openTrips(), msg = document.createElement('span'), by = document.createElement('span'); box.className = 'ly-add'; msg.className = 'ly-msg'; msg.setAttribute('aria-live', 'polite');
    var at = (window.TravelerAi._eatsAt || {})[p.pid]; if (at) { p.lat = at[1]; p.lon = at[0]; } use('view', p);
    if (p.url) { var a = document.createElement('a'); a.href = p.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = 'Website'; a.className = 'link'; box.appendChild(a); }
    if (ts.length) { var sel = document.createElement('select'), go = document.createElement('button'); sel.setAttribute('aria-label', 'Trip to add it to');
      ts.forEach(function (t) { var o = document.createElement('option'); o.value = t.id; o.textContent = (t.name || t.destination || 'Trip').slice(0, 40); sel.appendChild(o); });
      var cur = TA.plan && TA.plan.current ? TA.plan.current() : ''; if (cur && ts.some(function (t) { return t.id === cur; })) sel.value = cur;
      go.type = 'button'; go.className = 'btn small'; go.textContent = 'Add to trip';
      var trip = function () { return ts.filter(function (q) { return q.id === sel.value; })[0]; }, mark = function () { var have = trip() && onTrip(trip(), p); go.disabled = !!have; msg.textContent = have ? 'On this trip' : ''; };
      sel.addEventListener('change', mark);
      go.addEventListener('click', function () { var t = trip(), x = X(); if (!t || onTrip(t, p)) return mark();
        x.db.items.push({ id: x.uid(), tripId: t.id, category: 'restaurant', name: p.name.slice(0, 80), place: p.city.slice(0, 120), date: '', endDate: '', cost: '', currency: t.currency || 'USD', rating: '',
          notes: [p.kind === 'restaurant' ? '' : p.kind, p.cuisine].filter(Boolean).join(' · ').slice(0, 200), sub: SUB[p.kind] || 'dinner', mapId: p.pid });
        x.save(); use('pick', p); x.render(); go.disabled = true; msg.textContent = 'Added to ' + (t.name || 'the trip') + '.'; });
      if (ts.length > 1) box.appendChild(sel); box.appendChild(go); mark(); }
    else msg.textContent = 'Plan a trip to add it to one.';
    box.appendChild(msg); by.className = 'small ly-by'; by.textContent = credit[p.town] || '© OpenStreetMap contributors'; box.appendChild(by);
    return box; }

  TA.mapUse = function (kind, item) { if (item && item.mapId && /^(pin|pick|book|vote|skip)$/.test(kind)) { var q = (window.TravelerAi._eatsAt || {})[item.mapId] || [0, 0];
    use(kind, { pid: item.mapId, lat: q[1], lon: q[0], town: String(item.place || '').split(',')[0] }); } };
  TA.eats = { cityAt: cityAt, credit: function (j) { return j ? lines(j.attribution) : ''; } };
  TA.mapLayers = TA.mapLayers || [];
  if (location.protocol !== 'file:') loadIndex().then(function (list) { if (list.length) TA.mapLayers.push(layer); }, function () { });
  var layer = { id: 'eats', label: 'Places to eat', icon: '🍽', chip: true, live: true, options: KINDS,
    value: function () { return pickKind; }, pick: function (v) { pickKind = KINDS.some(function (k) { return k[0] === v; }) ? v : 'all'; }, card: card,
    load: function () { return load().then(function (fc) { var at = window.TravelerAi._eatsAt = window.TravelerAi._eatsAt || {}; fc.features.forEach(function (f) { at[f.properties.pid] = f.geometry.coordinates; }); return fc; }); } };
})();
