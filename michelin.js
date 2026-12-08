// Michelin stars for trip planning (Logan 2026-12-04 11:26Z: "for the trip planning feature, lets also add a "Michelin
// Star" map toggle feature"). The restaurants are kept in the Windows app's database and published to
// the site as michelin-data.js with only the rows their licence lets the site show, the source and licence of each, and
// how many sources list each restaurant (Logan 11:35Z: "a combined comparative").
// Two places use them: a "Michelin stars" layer on the Travel Map globe (TravelerAi.mapLayers, drawn by basemap.js),
// and a Michelin section in the Plan tab: the starred restaurants near a trip's places, filtered by stars, each one a
// click from the trip log (a restaurant entry, Dinner). Read on this device only; nothing is sent.
(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext) return;
  var D = window.TA_MICHELIN || { updated: '', sources: [], rows: [] }, NEAR_KM = 40, minStars = 1;
  function X() { return TA.ext(); }
  function row(r) { return { name: r[0], stars: r[1], green: !!r[2], city: r[3], country: r[4], lat: r[5], lon: r[6], cuisine: r[7], sources: r[8] || 1 }; }
  function all() { return D.rows.map(row); }
  function credit() { return D.sources.length ? 'Source: ' + D.sources.map(function (s) { return s.source + ' (' + s.licence + ')'; }).join('; ') + (D.updated ? ', updated ' + D.updated : '') + '.' : ''; }

  // the map layer: one GeoJSON point a restaurant, with what its popup shows
  TA.mapLayers = TA.mapLayers || [];
  TA.mapLayers.push({ id: 'michelin', label: 'Michelin stars', icon: '⭐', load: function () {
    return Promise.resolve({ type: 'FeatureCollection', features: all().map(function (r) { return { type: 'Feature', geometry: { type: 'Point', coordinates: [r.lon, r.lat] },
      properties: { name: r.name, stars: r.stars, label: '★'.repeat(r.stars) + (r.green ? ' · green star' : ''), city: [r.city, r.country].filter(Boolean).join(', '), cuisine: r.cuisine || '', sources: r.sources } }; }) }); } });

  // the trip's places: its destination, every journey's ends and every entry's place that cities.js knows
  function tripPlaces(t) { var x = X(), seen = {}, out = [];
    [t.destination].concat(t.stops || [], x.db.legs.filter(function (l) { return l.tripId === t.id; }).reduce(function (a, l) { return a.concat([l.from, l.to]); }, []))
      .concat(x.db.items.filter(function (i) { return i.tripId === t.id; }).map(function (i) { return i.place; }))
      .forEach(function (n) { var p = n && x.place(n); if (p && !seen[p[0]]) { seen[p[0]] = 1; out.push(p); } }); return out; }
  function near(t, min) { var x = X(), ps = tripPlaces(t);
    return all().map(function (r) { var d = Infinity, at = '';
      ps.forEach(function (p) { var k = x.haversine ? x.haversine(p, ['', r.lat, r.lon]) : Infinity; if (k < d) { d = k; at = p[0]; } }); return Object.assign(r, { km: d, near: at }); })
      .filter(function (r) { return r.km <= NEAR_KM && r.stars >= (min || minStars); }).sort(function (a, b) { return b.stars - a.stars || a.km - b.km; }); }
  // for the Daily Itinerary's Michelin filter (spots.js): the restaurants around one point, and the row a name belongs to
  function around(c, min, km) { var x = X(); if (!c || !x.haversine) return [];
    return all().map(function (r) { return Object.assign(r, { km: x.haversine(c, ['', r.lat, r.lon]), near: c[0] }); })
      .filter(function (r) { return r.km <= (km || NEAR_KM) && r.stars >= (min || 1); }).sort(function (a, b) { return b.stars - a.stars || a.km - b.km; }); }
  var byName = null, byRows = null;
  function find(name) { if (byRows !== D.rows) { byName = {}; byRows = D.rows; D.rows.forEach(function (r) { byName[String(r[0]).toLowerCase()] = r; }); }
    var r = byName[String(name || '').trim().toLowerCase()]; return r ? row(r) : null; }
  function onTrip(t, r) { return X().db.items.some(function (i) { return i.tripId === t.id && i.category === 'restaurant' && i.name.toLowerCase() === r.name.toLowerCase(); }); }

  function render(t) { var x = X(), esc = x.esc;
    var head = '<div class="mich-filter" role="group" aria-label="Stars">' + [1, 2, 3].map(function (n) { return '<button type="button" class="btn small' + (minStars === n ? '' : ' ghost') + '" data-mich-stars="' + n + '" aria-pressed="' + (minStars === n) + '">' + '★'.repeat(n) + (n < 3 ? ' and up' : '') + '</button>'; }).join('') + '</div>';
    if (!D.rows.length) return head + '<p class="empty">No Michelin restaurants are loaded yet. They are refreshed four times a year; they show here and on the Travel Map once loaded.</p>';
    var list = near(t), ps = tripPlaces(t);
    if (!ps.length) return head + '<p class="empty">Add a destination, a journey or a place this trip goes to, and the starred restaurants within ' + x.dist(NEAR_KM) + ' show here.</p>';
    return head + (list.length ? '<div class="list">' + list.slice(0, 40).map(function (r, i) { var have = onTrip(t, r);
      return '<div class="row"><span class="ico mich" aria-label="' + r.stars + ' Michelin star' + (r.stars > 1 ? 's' : '') + '">' + '★'.repeat(r.stars) + '</span><div><span class="title">' + esc(r.name) + '</span>' + (r.green ? ' <span class="pill">green star</span>' : '') +
        '<br><span class="meta">' + esc([r.cuisine, [r.city, r.country].filter(Boolean).join(', '), (r.km < 1 ? 'in ' + r.near : x.dist(r.km) + ' from ' + r.near), r.sources > 1 ? 'in ' + r.sources + ' sources' : ''].filter(Boolean).join(' · ')) + '</span></div>' +
        '<span class="acts">' + (have ? '<span class="pill past">On the trip</span>' : '<button type="button" class="btn small" data-mich-add="' + i + '">Add to trip</button>') + '</span></div>'; }).join('') + '</div>'
      : '<p class="empty">No ' + '★'.repeat(minStars) + (minStars < 3 ? ' or more' : '') + ' restaurants within ' + x.dist(NEAR_KM) + ' of this trip\'s places.</p>') +
      '<p class="small">' + esc(credit()) + ' Stars as the source lists them; check with the restaurant before you go.</p>'; }

  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-mich-stars], [data-mich-add]'); if (!b) return;
    var x = X(), tid = TA.plan && TA.plan.current ? TA.plan.current() : '', t = x.db.trips.filter(function (q) { return q.id === tid; })[0];
    if (b.dataset.michStars) { minStars = +b.dataset.michStars; if (TA.plan) TA.plan.show(tid, 'michelin'); return; }
    if (!t) return; var r = near(t)[+b.dataset.michAdd]; if (!r) return;
    x.db.items.push({ id: x.uid(), tripId: t.id, category: 'restaurant', name: r.name.slice(0, 80), place: [r.city, r.country].filter(Boolean).join(', ').slice(0, 120), date: '', endDate: '', cost: '',
      currency: t.currency || 'USD', rating: '', notes: '★'.repeat(r.stars) + ' Michelin' + (r.green ? ', green star' : '') + (r.cuisine ? ' · ' + r.cuisine : ''), sub: 'dinner' });
    x.save(); x.render(); if (TA.plan) TA.plan.show(t.id, 'michelin'); });

  TA.michelin = { render: render, near: near, around: around, find: find, km: NEAR_KM, all: all, credit: credit, data: function () { return D; } };
})();
