// Traveler Ai: Destinations, a map layer of every destination added up from everyone's journeys (edit 27).
// Logan 2026-12-04 11:26Z: "all adds and edits will be public, showing who created them but all will be aggregated under
// destinations, individual trips and journeys". Each place anyone arrived at, or set as a trip's destination, becomes one
// point: its arrivals, the travellers who went (by the profile or credit name), favourites (anything rated 4 or 5 there),
// trips and the last visit. Until sign-in is live it adds up the profiles on this device; with accounts it will add up
// everyone's public log the same way. It reads the logs only: nothing is stored or sent. basemap.js draws the toggle.
(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext) return;
  var KEY = 'traveler-ai.v1';

  function logs() {                                                 // [{ who, log }] for every profile on this device
    var x = TA.ext(), out = [], list = TA.profiles && !/[?&]demo\b/.test(location.search) ? TA.profiles.list() : [];
    var active = TA.profiles && TA.profiles.active ? TA.profiles.active() : 'me';
    if (!list.length) return [{ who: 'Sample traveller', log: x.db }];
    list.forEach(function (p) {
      var log = null;
      if (p.id === active) log = x.db;                              // the open profile: as it is now, saved or not
      else try { log = JSON.parse(localStorage.getItem(p.id === 'me' ? KEY : KEY + ':' + p.id)); } catch (e) { log = null; }
      if (log && Array.isArray(log.legs)) out.push({ who: p.name || 'A traveller', log: log });
    });
    return out;
  }

  function build() {
    var x = TA.ext(), by = {}, today = x.today();
    function at(name) {
      var q = x.place(name); if (!q) return null;
      return by[q[0]] || (by[q[0]] = { name: q[0], ll: [q[2], q[1]], arrivals: 0, who: {}, favs: 0, trips: {}, last: '', next: '' });
    }
    function who(d, r, fallback) { var n = (r && r.byName) || fallback; if (n) d.who[n] = 1; }
    logs().forEach(function (o) {
      var L = o.log, trips = {};
      (L.trips || []).forEach(function (t) { trips[t.id] = t;                    // every stop on the way and the final destination
        (t.stops || []).concat(t.destination ? [t.destination] : []).forEach(function (n) { var d = at(n); if (d) { d.trips[t.name || t.id] = 1; who(d, t, o.who); } }); });
      (L.legs || []).forEach(function (l) {
        var d = at(l.to); if (!d || x.place(l.from) && x.place(l.from)[0] === d.name) return;   // a round trip is not an arrival
        var day = String(l.arrive || l.depart || '').slice(0, 10);
        if (day && day <= today) { d.arrivals++; if (day > d.last) d.last = day; } else if (day && (!d.next || day < d.next)) d.next = day;
        if (+l.rating >= 4) d.favs++;
        if (l.tripId && trips[l.tripId]) d.trips[trips[l.tripId].name || l.tripId] = 1;
        who(d, l, o.who);
      });
      (L.items || []).forEach(function (i) { var d = +i.rating >= 4 && i.place && at(i.place); if (d) { d.favs++; who(d, i, o.who); } });
    });
    var feats = Object.keys(by).map(function (k) {
      var d = by[k], people = Object.keys(d.who), nt = Object.keys(d.trips).length;
      var bits = [d.arrivals ? d.arrivals + ' visit' + (d.arrivals === 1 ? '' : 's') : 'planned', people.length + ' traveller' + (people.length === 1 ? '' : 's')];
      if (d.favs) bits.push(d.favs + ' favourite' + (d.favs === 1 ? '' : 's'));
      return { type: 'Feature', geometry: { type: 'Point', coordinates: d.ll }, properties: {
        name: d.name, place: d.name, w: d.arrivals + d.favs * 2 + people.length, label: bits.join(' · '),
        city: people.slice(0, 4).join(', ') + (people.length > 4 ? ' and ' + (people.length - 4) + ' more' : ''),
        detail: [nt ? nt + ' trip' + (nt === 1 ? '' : 's') : '', d.last ? 'last visit ' + x.fmtDate(d.last) : '', d.next ? 'next visit ' + x.fmtDate(d.next) : ''].filter(Boolean).join(' · ') } };
    });
    return { type: 'FeatureCollection', features: feats };
  }

  TA.destinations = build;                                          // for the ML feed and tests: the same rows the map shows
  TA.mapLayers = TA.mapLayers || [];
  TA.mapLayers.push({ id: 'destinations', label: 'Destinations, added up from every traveller on this device', icon: '📍', live: true,
    load: function () { return Promise.resolve(build()); } });
})();
