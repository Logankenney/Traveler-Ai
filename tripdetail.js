// Trip plan details under the Travel Map (64h edit 26; Logan 2026-12-04 11:15Z "increase the user interface 100x better,
// make the journeys more robust and allow each location to be clickable in the map that opens to the active progress
// representation in the trip plan details lower description"). Clicking any place on the map (a globe pin, a dot on the
// drawn map, a destination chip, the tour) opens the trip it belongs to in a panel under the map, at that place: the trip's
// stops and journeys in order, each journey in full (mode, route, date and time, carrier and booking reference, distance,
// a door-to-door time estimate, cost booked or paid, rating, its reminders and notes), what was done there (stays, meals,
// sights) under each stop, and the progress two ways: by today's date (done, under way, next, planned) and live with the
// map as it plays (the journey being travelled fills as the traveller moves). Each journey plays from there, each stop flies
// the map to it, and the trip's own page is one press away. It reads the log through TravelerAi.ext() and the map through
// TravelerAi._engine(); nothing is stored or sent.
(function () {
  'use strict';
  var TA = window.TravelerAi, box = document.getElementById('map-detail');
  if (!TA || !TA.ext || !box) return;
  var SPEED = { flight: 800, train: 110, car: 75, bus: 65, boat: 30, bicycle: 16, walk: 4.5 }, cur = null, timer = null;

  function hm(h) { var m = Math.max(5, Math.round(h * 60 / 5) * 5); return (m >= 60 ? Math.floor(m / 60) + ' h ' : '') + (m % 60 ? m % 60 + ' min' : '').trim(); }
  function legKm(x, l) { var d = parseFloat(l.distanceKm); if (d > 0) return d; var e = x.estimate(l.from, l.to); return e > 0 ? e : 0; }
  function legHours(l, km) { var s = SPEED[l.mode] || 60; return km ? km / s + (l.mode === 'flight' ? 0.75 : 0) : 0; }   // a flight adds taxi and climb
  function canon(x, p) { var q = x.place(p); return q ? q[0] : String(p || '').trim(); }
  function stateOf(x, l, today) { var end = l.arrive || l.depart || ''; return !l.depart ? 'planned' : end < today ? 'done' : l.depart <= today ? 'now' : 'planned'; }

  // the trip a place belongs to: the one the map is playing, else the one with the journey under way there, else the latest
  function tripFor(x, name) {
    var touch = x.db.legs.filter(function (l) { return canon(x, l.from) === name || canon(x, l.to) === name; });
    if (!touch.length) return null;
    var sel = document.getElementById('map-trip'), want = sel && sel.value !== 'all' ? sel.value : null, E = TA._engine && TA._engine(), on = E && E.current >= 0 && E.legs[E.current];
    var ids = []; touch.forEach(function (l) { var k = l.tripId || ''; if (ids.indexOf(k) < 0) ids.push(k); });
    if (want && ids.indexOf(want) >= 0) return { id: want, all: ids };
    if (on && ids.indexOf(on.leg.tripId || '') >= 0) return { id: on.leg.tripId || '', all: ids };
    touch.sort(function (a, b) { return (b.tripId ? 1 : 0) - (a.tripId ? 1 : 0) || (b.depart || '').localeCompare(a.depart || ''); });   // a named trip first, then the latest
    return { id: touch[0].tripId || '', all: ids };
  }

  function render(name, pick, quiet) {
    var x = TA.ext(), esc = x.esc, today = x.today(), f = tripFor(x, name);
    if (!f) { box.hidden = true; return; }
    var id = pick != null && f.all.indexOf(pick) >= 0 ? pick : f.id;
    var trip = x.db.trips.filter(function (t) { return t.id === id; })[0] || { id: '', name: 'Journeys without a trip' };
    var legs = x.db.legs.filter(function (l) { return (l.tripId || '') === id; })
      .sort(function (a, b) { return ((a.depart || '') + (a.departTime || '')).localeCompare((b.depart || '') + (b.departTime || '')); });
    var items = x.db.items.filter(function (i) { return id && i.tripId === id; }), rems = (x.db.reminders || []).filter(function (r) { return !r.done; });
    cur = { name: name, id: id, legs: legs };
    // stops: the first departure, then every arrival; what was done there goes to the stop the date falls in
    var stops = [], seq = [], km = 0, hours = 0, done = 0, next = null, costs = {};
    legs.forEach(function (l, i) {
      var k = legKm(x, l), st = stateOf(x, l, today); km += k; hours += legHours(l, k); if (st === 'done') done++; else if (!next) next = l;
      if (l.cost) costs[(l.currency || 'USD').toUpperCase()] = (costs[(l.currency || 'USD').toUpperCase()] || 0) + (parseFloat(l.cost) || 0);
      var from = canon(x, l.from), to = canon(x, l.to), last = stops[stops.length - 1];
      if (!last || last.name !== from) { last = { name: from, at: l.depart || '', items: [], start: !stops.length }; stops.push(last); seq.push(last); }   // the start, or a gap
      seq.push({ leg: l });
      if (to !== from) { var s2 = { name: to, at: l.arrive || l.depart || '', items: [] }; stops.push(s2); seq.push(s2); }
    });
    items.forEach(function (it) {
      if (it.cost) costs[(it.currency || 'USD').toUpperCase()] = (costs[(it.currency || 'USD').toUpperCase()] || 0) + (parseFloat(it.cost) || 0);
      var p = x.place(it.place), at = p ? stops.filter(function (s) { return s.name === p[0]; }) : [];
      var s = at.length ? at[at.length - 1] : stops.filter(function (s) { return !it.date || !s.at || s.at <= it.date; }).pop() || stops[stops.length - 1];
      if (s) s.items.push(it);
    });
    var phase = !legs.length ? 'planned' : done === legs.length ? 'done' : legs.some(function (l) { return stateOf(x, l, today) === 'now'; }) || done ? 'now' : 'planned';
    var PH = { done: 'Past', now: 'Under way', planned: 'Upcoming' }, pct = legs.length ? Math.round(done / legs.length * 100) : 0;
    var dates = trip.start ? x.fmtDate(trip.start) + (trip.end ? ' to ' + x.fmtDate(trip.end) : '') : legs.length ? x.fmtDate(legs[0].depart) + ' to ' + x.fmtDate(legs[legs.length - 1].arrive || legs[legs.length - 1].depart) : '';
    var stars = function (r) { r = +r || 0; return r ? '<span class="stars" aria-label="' + r + ' stars">' + '★'.repeat(r) + '</span>' : ''; };
    var row = [];
    seq.forEach(function (e) {
      if (!e.leg) {
        var s = e, si = stops.indexOf(s), nxt = stops[si + 1], nights = nxt && s.at && nxt.at ? Math.max(0, x.daysBetween(s.at, nxt.at)) : 0;
        row.push('<li class="td-stop' + (s.name === name ? ' is-here' : '') + '" data-td-place="' + esc(s.name) + '"><span class="td-dot" aria-hidden="true"></span><div>' +
          '<button type="button" class="td-place" data-td-fly="' + esc(s.name) + '">' + esc(s.name) + '</button> <span class="small">' + (s.start ? 'start' : 'arrive') +
          (s.at ? ' ' + esc(x.fmtDate(s.at)) : '') + (nights ? ' &middot; ' + nights + ' night' + (nights === 1 ? '' : 's') : '') + '</span>' +
          (s.items.length ? '<ul class="td-items">' + s.items.slice(0, 6).map(function (it) { var c = x.catOf(it.category);
            return '<li>' + (c.icon || '') + ' ' + esc(it.name) + (it.cost ? ' <span class="small">' + esc(x.money(parseFloat(it.cost) || 0, it.currency, it.date || true)) + '</span>' : '') + ' ' + stars(it.rating) + (x.isNew && x.isNew(it) ? ' <span class="td-tag td-new">New</span>' : '') + '</li>'; }).join('') +
            (s.items.length > 6 ? '<li class="small">and ' + (s.items.length - 6) + ' more on the trip page</li>' : '') + '</ul>' : '') + '</div></li>');
        return;
      }
      var l = e.leg, from = canon(x, l.from), loop = from === canon(x, l.to);
      var m = x.modeOf(l.mode), k = legKm(x, l), h = legHours(l, k), st = stateOf(x, l, today), lr = rems.filter(function (r) { return r.legId === l.id; });
      var tag = st === 'done' ? 'Past' : st === 'now' ? 'Under way' : next && next.id === l.id ? 'Upcoming' : 'Planned';
      row.push('<li class="td-leg st-' + st + (next && next.id === l.id ? ' is-next' : '') + '" data-td-leg="' + esc(l.id) + '">' +
        '<span class="ico"><canvas class="mi" data-mode="' + esc(l.mode) + '" width="34" height="34" aria-hidden="true"></canvas></span><div class="td-legbody">' +
        '<b>' + esc(m.label) + ' &middot; ' + esc(loop ? from + ' (round trip)' : from + ' to ' + canon(x, l.to)) + '</b> <span class="td-tag">' + tag + '</span>' + (x.isNew && x.isNew(l) ? ' <span class="td-tag td-new">New</span>' : '') + '<br><span class="small">' +
        [esc(x.fmtDate(l.depart)) + (l.departTime ? ' ' + esc(l.departTime) : ''), [l.carrier, l.ref].filter(Boolean).map(esc).join(' '),
         k ? x.dist(k) + (l.distanceEstimated || !parseFloat(l.distanceKm) ? ' est.' : '') : '', h ? 'about ' + hm(h) : '',
         l.cost ? esc(x.money(parseFloat(l.cost) || 0, l.currency, l.depart || true)) + (l.costKind === 'booked' ? ' booked' : l.costKind === 'actual' ? ' paid' : '') : ''].filter(Boolean).join(' &middot; ') +
        '</span> ' + stars(l.rating) +
        (lr.length ? '<span class="td-rem">' + lr.map(function (r) { return '⏰ ' + esc(r.title || 'Reminder') + ' ' + esc(x.fmtDate(r.date)); }).join(' &middot; ') + '</span>' : '') +
        (l.notes ? '<span class="td-note">' + esc(l.notes) + '</span>' : '') +
        '<span class="td-legbar" aria-hidden="true"><i></i></span></div><a class="btn small ghost" href="#journey/' + encodeURIComponent(l.id) + '">Page</a><button type="button" class="btn small ghost" data-td-play="' + esc(l.id) + '">Play</button></li>');
    });
    var others = f.all.filter(function (k) { return k !== id; }).map(function (k) { var t = x.db.trips.filter(function (q) { return q.id === k; })[0];
      return '<button type="button" class="td-chip" data-td-pick="' + esc(k) + '">' + esc(t ? t.name : 'Journeys without a trip') + '</button>'; }).join('');
    box.innerHTML = '<header class="td-head"><div><p class="td-eyebrow">Trip plan &middot; <span class="td-ph ph-' + phase + '">' + PH[phase] + '</span></p>' +
      '<h3>' + esc(trip.name) + '</h3><p class="small">' + [esc(dates), legs.length + ' journey' + (legs.length === 1 ? '' : 's'), stops.length + ' stop' + (stops.length === 1 ? '' : 's'),
        km ? x.dist(km) : '', hours ? 'about ' + hm(hours) + ' on the move' : '', Object.keys(costs).length ? esc(x.moneyList(costs, true)) : ''].filter(Boolean).join(' &middot; ') + '</p></div>' +
      '<div class="td-acts">' + (trip.id ? '<a class="btn small" href="#trip/' + encodeURIComponent(trip.id) + '">Trip page</a>' : '') +
      '<button type="button" class="tm-x" data-td-close aria-label="Close trip details">&times;</button></div></header>' +
      (others ? '<p class="td-also small">' + esc(name) + ' is also in: ' + others + '</p>' : '') +
      '<div class="td-progress"><div class="td-bar" role="progressbar" aria-label="Journeys done" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i><b class="td-play" hidden></b></div>' +
      '<p class="small">' + done + ' of ' + legs.length + ' journeys done' + (next ? ' &middot; upcoming: ' + esc(x.modeOf(next.mode).label.toLowerCase() + ' to ' + canon(x, next.to)) + ' ' + esc(x.fmtDate(next.depart)) : '') +
      ' <span class="td-live"></span></p></div><ol class="td-steps">' + row.join('') + '</ol>';
    if (TA.drawIcons) TA.drawIcons(box);
    box.hidden = false; live();
    var here = box.querySelector('.is-here'); if (!quiet && here && here.scrollIntoView) here.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    clearInterval(timer); timer = setInterval(live, 300);
  }

  // live with the map: the journey being travelled fills, the trip's marker moves along the progress bar
  function live() {
    if (box.hidden || document.hidden || !cur || !TA._engine) return;
    var E = TA._engine(), at = {}, first = null, last = null; if (!E || !E.legs) return;
    E.legs.forEach(function (g) { if (cur.legs.some(function (l) { return l.id === g.leg.id; })) { at[g.leg.id] = g; if (first == null) first = g.start; last = g.start + g.dur; } });
    var riding = '';
    Array.prototype.forEach.call(box.querySelectorAll('.td-leg'), function (li) {
      var g = at[li.getAttribute('data-td-leg')], p = !g ? 0 : Math.max(0, Math.min(1, (E.t - g.start) / g.dur)), on = g && p > 0 && p < 1;
      var bar = li.querySelector('.td-legbar i'); if (bar) bar.style.width = Math.round(p * 100) + '%';
      li.classList.toggle('is-riding', !!on); li.classList.toggle('is-travelled', !!g && p >= 1);
      if (on) riding = li.querySelector('b').textContent;
    });
    var mk = box.querySelector('.td-play'), lv = box.querySelector('.td-live');
    if (mk) { mk.hidden = first == null; if (first != null) mk.style.left = Math.round(Math.max(0, Math.min(1, (E.t - first) / Math.max(0.01, last - first))) * 100) + '%'; }
    if (lv) lv.textContent = riding ? '· on the map now: ' + riding : '';
  }

  box.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-td-close')) { box.hidden = true; clearInterval(timer); }
    else if (b.dataset.tdPlay) { if (TA.playLeg) TA.playLeg(b.dataset.tdPlay); }
    else if (b.dataset.tdFly) { if (TA._place) TA._place(b.dataset.tdFly); var v = document.getElementById('view-map'); if (v && v.scrollIntoView) v.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    else if (b.dataset.tdPick != null && cur) render(cur.name, b.dataset.tdPick);
  });
  TA.tripDetail = function (name) { if (name) render(name); };
  TA.hooks.push(function () { if (!box.hidden && cur) render(cur.name, cur.id, true); });     // the log changed: show it as it is now
})();
