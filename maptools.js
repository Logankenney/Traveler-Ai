// Travel Map: its demo, adding from the map, and stays and activities on the globe (Logan 2026-12-06 13:30Z: "the better
// enhanced travel map is in the header, lets build a demo on that page that auto loads the first time for users and
// constintly for guests. Use the high graphic map and interactive add cities, activities, hotels, into the functionalitly").
//
// Demo: on the Travel Map page the sample log of four trips (demo.js) plays on the map round and round, under a bar with
// "Add to my map" and "Show my map". Signed out it plays on every visit to the page; signed in, once for each travel
// profile (ta.mapdemo.<profile> keeps when). While it shows, only the map reads the sample (app.js sample()): the
// traveller's own log, every save and the account sync are untouched. Sample prices are USD.
// Add: "+ Add" on the map's bar, or a press on the globe (the nearest known city), opens a small form: a city stop (a
// journey into a trip, from its last stop), a hotel (check in and out) or an activity, into a trip or a new one, with a
// date and a cost in the shown currency (USD signed out). It saves to the traveller's own log through app.js like every
// other add: stamped with the profile in use, synced and backed up with the rest. Adding ends the demo first.
// Stays: hotels, activities, day trips and landmarks with a known place are teal points on the globe (a layer that starts
// on), each with its card: name, kind and trip, dates and cost.
(function () {
  'use strict';
  var TA = window.TravelerAi, stage = document.getElementById('view-map'), bar = document.getElementById('map-sample'),
      addBtn = document.getElementById('map-add'), panel = document.getElementById('map-addp');
  if (!TA || !TA.ext || !TA.sample || !stage || !panel || document.documentElement.classList.contains('ta-demo')) return;
  var X = TA.ext, off = false, idle = 0, still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      KINDS = [['stop', '📍', 'City stop'], ['hotel', '🏨', 'Hotel'], ['activity', '🎟', 'Activity']], SHOWN = { hotel: 1, activity: 1, daytrip: 1, landmark: 1 };
  function fx() { return window.TravelerAiFx; }
  function signedIn() { var F = fx(); return !!(F && F.signedIn && F.signedIn()); }
  function cur() { var F = fx(); return F && F.cur ? F.cur() : 'USD'; }
  function pid() { return TA.profiles && TA.profiles.active ? TA.profiles.active() : 'me'; }
  function onMap() { return location.hash === '#map'; }
  function $(s) { return panel.querySelector(s); }
  var toast, toastT;                                   // what was added, popped up over the map for a few seconds
  function note(t) { var c = stage.querySelector('.tm-canvas') || stage; if (!toast) { toast = document.createElement('div'); toast.className = 'tm-toast'; toast.setAttribute('role', 'status'); c.appendChild(toast); }
    toast.textContent = t; toast.classList.remove('on'); void toast.offsetWidth; toast.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { toast.classList.remove('on'); }, 4500); }

  // ---- the demo ------------------------------------------------------------------------------------------------------
  function key() { return 'ta.mapdemo.' + pid(); }
  function want() { if (off) return false; if (!signedIn()) return true; try { return !localStorage.getItem(key()); } catch (e) { return false; } }
  function begin() {
    if (TA.sampling() || !TA.sample(true)) return;
    if (signedIn()) try { localStorage.setItem(key(), new Date().toISOString()); } catch (e) { /* private mode: shown again next visit */ }
    if (bar) bar.hidden = false; stage.classList.add('is-sample');
  }
  function end(replay) {
    if (bar) bar.hidden = true; stage.classList.remove('is-sample'); off = true;
    if (TA.sample(false) && replay && TA.showMap) TA.showMap('all');
  }
  var tab = TA.onTab;                                  // the page opens: the demo first, then the map plays as always
  TA.onTab = function (id) { if (id === 'tab-map' && want()) begin(); if (tab) tab(id); };
  if (onMap() && want()) setTimeout(function () { begin(); if (tab) tab('tab-map'); }, 0);   // the visit began on the map
  window.addEventListener('ta:profile', function () { if (TA.sampling()) end(false); off = false; });
  if (!still) setInterval(function () {                // round and round while it shows
    var play = document.getElementById('map-play'), seek = document.getElementById('map-seek'), again = document.getElementById('map-restart');
    if (!TA.sampling() || !onMap() || !play || !seek || !again) { idle = 0; return; }
    idle = play.getAttribute('aria-pressed') !== 'true' && +seek.value >= +seek.max ? idle + 1 : 0;
    if (idle >= 3) { idle = 0; again.click(); }
  }, 1000);
  TA.mapOwn = function () { if (TA.sampling()) end(false); off = true; };   // one of the traveller's own trips asked for on the map: the demo ends
  TA.mapPlan = function () { if (TA.sampling()) end(false); off = true; open('stop', ''); };   // "Plan on the map" on an upcoming trip (map.js): no demo, the add form on that trip
  if (bar) bar.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-s]'); if (!b) return;
    if (b.getAttribute('data-s') === 'mine') end(true); else open('stop', ''); });

  // ---- add a city stop, a hotel or an activity -----------------------------------------------------------------------
  function esc(s) { return X().esc(s); }
  function label(t, inner, cls) { return '<label' + (cls ? ' class="' + cls + '"' : '') + '><span>' + t + '</span>' + inner + '</label>'; }
  function lastStop(tid) { var x = X(), ls = x.db.legs.filter(function (l) { return l.tripId === tid; }).sort(function (a, b) { return String(a.depart).localeCompare(String(b.depart)); });
    if (ls.length) return ls[ls.length - 1].to; var t = x.db.trips.filter(function (r) { return r.id === tid; })[0];   // else where the trip is, else home
    if (t && t.destination) return t.destination; var p = TA.profiles && TA.profiles.current ? TA.profiles.current() : null; return p && p.homeCity || ''; }
  function trips() { var x = X(), now = x.today();                                     // the trip under way or next first, then the latest
    return x.db.trips.slice().sort(function (a, b) { var fa = (a.end || a.start || '') >= now, fb = (b.end || b.start || '') >= now;
      return fa !== fb ? (fa ? -1 : 1) : fa ? String(a.start).localeCompare(String(b.start)) : String(b.start).localeCompare(String(a.start)); }); }
  function open(kind, city) {
    var x = X(), ts = trips(), pick = (x.openTripId && x.openTripId()) || (ts[0] && ts[0].id) || 'new', today = x.today();
    if (TA._gl) TA._gl.close();
    panel.innerHTML = '<button type="button" class="tm-x" data-a="close" aria-label="Close">&times;</button><h3>Add to my map</h3>' +
      '<div class="tm-kinds" role="radiogroup" aria-label="What to add">' + KINDS.map(function (k) {
        return '<button type="button" role="radio" data-k="' + k[0] + '" aria-checked="' + (k[0] === kind) + '"><span aria-hidden="true">' + k[1] + '</span>' + k[2] + '</button>'; }).join('') + '</div>' +
      '<form novalidate>' + label('City', '<input name="city" list="cities" required autocomplete="off" maxlength="80" value="' + esc(city || '') + '">') +
      label('Trip', '<select name="trip">' + ts.map(function (t) { return '<option value="' + esc(t.id) + '"' + (t.id === pick ? ' selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') +
        '<option value="new"' + (pick === 'new' ? ' selected' : '') + '>New trip…</option></select>') +
      label('New trip name', '<input name="tname" maxlength="80" placeholder="' + esc(city ? 'Trip to ' + city : 'My next trip') + '">', 'tm-new') +
      (kind === 'stop' ? label('From', '<input name="from" list="cities" autocomplete="off" maxlength="80" value="' + esc(lastStop(pick)) + '">') +
        label('How', '<select name="mode">' + x.MODES.map(function (m) { return '<option value="' + m.id + '">' + m.icon + ' ' + m.label + '</option>'; }).join('') + '</select>')
        : label(kind === 'hotel' ? 'Hotel' : 'Activity', '<input name="name" maxlength="80" required>')) +
      label(kind === 'hotel' ? 'Check in' : 'Date', '<input type="date" name="date" value="' + today + '">') +
      (kind === 'hotel' ? label('Check out', '<input type="date" name="end">') : '') +
      label('Cost (' + esc(cur()) + ')', '<input name="cost" inputmode="decimal" maxlength="12" placeholder="0">') +
      '<p class="tm-msg" role="status"></p><div class="tm-acts"><button type="submit" class="btn">Add</button><button type="button" class="btn ghost" data-a="close">Cancel</button></div></form>';
    panel.setAttribute('data-kind', kind); panel.hidden = false; newTrip();
    var first = $(city ? (kind === 'stop' ? '[name="from"]' : '[name="name"]') : '[name="city"]'); if (first && first.focus) first.focus();
  }
  function close() { panel.hidden = true; panel.innerHTML = ''; if (addBtn && addBtn.focus) addBtn.focus(); }
  function newTrip() { var s = $('[name="trip"]'), n = panel.querySelector('.tm-new'); if (n && s) n.hidden = s.value !== 'new';
    var f = $('[name="from"]'); if (f && s && !f.dataset.typed) f.value = lastStop(s.value); }
  panel.addEventListener('click', function (e) { var t = e.target.closest ? e.target : null; if (!t) return;
    var k = t.closest('[data-k]'); if (k) { var c = $('[name="city"]'); open(k.getAttribute('data-k'), c ? c.value : ''); return; }
    if (t.closest('[data-a="close"]')) close(); });
  panel.addEventListener('change', function (e) { if (e.target.name === 'trip') newTrip(); });
  panel.addEventListener('input', function (e) { if (e.target.name === 'from') e.target.dataset.typed = '1'; });
  panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  panel.addEventListener('submit', function (e) { e.preventDefault(); add(); });
  if (addBtn) addBtn.addEventListener('click', function () { if (panel.hidden) open('stop', ''); else close(); });

  function add() {
    var x = X(), f = panel.querySelector('form'), kind = panel.getAttribute('data-kind'), msg = $('.tm-msg'), v = function (n) { var i = f.elements[n]; return i ? String(i.value || '').trim() : ''; };
    var c = x.place(v('city')), from = kind === 'stop' ? x.place(v('from')) : null, name = v('name').slice(0, 80), date = v('date'), endDate = v('end'), cost = v('cost').replace(',', '.');
    var bad = !c ? 'Pick the city from the list, so it can go on the map.' : kind === 'stop' && !from ? 'Pick where you leave from in the list.'
      : kind === 'stop' && from[0] === c[0] ? 'From and the city are the same place.' : kind !== 'stop' && !name ? 'Give the ' + (kind === 'hotel' ? 'hotel' : 'activity') + ' a name.'
      : kind === 'stop' && !/^\d{4}-\d\d-\d\d$/.test(date) ? 'Give the day you travel.' : endDate && date && endDate < date ? 'Check out comes after check in.'
      : cost && !/^\d{1,9}(\.\d{1,2})?$/.test(cost) ? 'The cost is a number, like 120 or 89.50.' : '';
    if (bad) { msg.textContent = bad; return; }
    if (TA.sampling()) end(false);                     // the sample stops: what is added goes on the traveller's own map
    var db = X().db, tid = v('trip'), money = cur(), t;
    if (tid === 'new' || !db.trips.some(function (r) { return r.id === tid; })) {
      t = { id: x.uid(), name: (v('tname') || 'Trip to ' + c[0]).slice(0, 80), destination: c[0], start: date, end: endDate || date, currency: money, notes: '' }; db.trips.push(t); tid = t.id;
    } else { t = db.trips.filter(function (r) { return r.id === tid; })[0];
      if (date && (!t.start || date < t.start)) t.start = date; var last = endDate || date; if (last && (!t.end || last > t.end)) t.end = last; if (!t.destination) t.destination = c[0]; }
    if (kind === 'stop') db.legs.push({ id: x.uid(), tripId: tid, mode: v('mode') || 'flight', from: from[0], to: c[0], depart: date, departTime: '', arrive: '', carrier: '', ref: '',
      distanceKm: String(x.estimate(from[0], c[0]) || ''), distanceEstimated: true, cost: cost, currency: money, notes: 'Added on the Travel Map.' });
    else db.items.push({ id: x.uid(), tripId: tid, category: kind, name: name, place: c[0], date: date, endDate: kind === 'hotel' ? endDate : '', cost: cost, currency: money, rating: '', notes: 'Added on the Travel Map.' });
    x.save(); x.render(); close();
    var what = kind === 'stop' ? 'a stop in ' + c[0] : name + (kind === 'hotel' ? ', a hotel in ' : ', an activity in ') + c[0] + ',';
    if (kind === 'stop' && TA.showMap) TA.showMap(tid);                                // the trip plays with its new stop
    else if (!(TA._gl && TA._gl.fly(c[2], c[1], 9)) && TA._place) TA._place(c[0]);
    setTimeout(function () { note('Added ' + what + ' to ' + t.name + '.'); }, 50);
  }

  // ---- a press on the globe: the nearest known city, and what to add there -------------------------------------------
  TA.onMapClick = function (lon, lat, zoom) {
    var x = X(), reach = Math.min(900, 9000 / Math.pow(2, Math.max(0, zoom))), best = null, d = Infinity;
    (window.TA_CITIES || []).forEach(function (c) { var k = x.haversine([0, lat, lon], c); if (k < d) { d = k; best = c; } });
    var box = document.createElement('div'); box.className = 'tm-here';
    if (best && d <= reach) {
      box.innerHTML = '<b>' + esc(best[0]) + '</b><span>Add to my map</span>' + KINDS.map(function (k) { return '<button type="button" class="link" data-k="' + k[0] + '">' + k[1] + ' ' + k[2] + '</button>'; }).join('');
      box.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-k]'); if (b) open(b.getAttribute('data-k'), best[0]); });
    } else {
      box.innerHTML = '<b>No city on our list close by</b><span>Zoom in, or look a city up.</span><button type="button" class="link">Look up a city</button>';
      box.querySelector('button').addEventListener('click', function () { open('stop', ''); });
    }
    if (TA._gl) TA._gl.popup(lon, lat, box);
  };

  // ---- stays and things to do on the globe ---------------------------------------------------------------------------
  TA.mapLayers = TA.mapLayers || [];
  TA.mapLayers.push({ id: 'stays', icon: '🏨', label: 'Hotels and activities on your trips', live: true, on: true, load: function () {
    var v = TA.view(), x = X(), db = v.db, names = {}, at = {}, F = [];
    db.trips.forEach(function (t) { names[t.id] = t.name; });
    db.items.forEach(function (it) {
      var c = SHOWN[it.category] && v.place(it.place); if (!c) return;
      var n = at[c[0]] = (at[c[0]] || 0) + 1, a = n * 2.4, r = n > 1 ? 0.012 * Math.sqrt(n) : 0;             // several in a city: a small spiral
      var when = [it.date, it.endDate].filter(Boolean).map(function (s) { return x.fmtDate(s); }).join(' to '), price = +it.cost ? x.money(+it.cost, it.currency) : '';
      F.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [c[2] + r * Math.cos(a), c[1] + r * Math.sin(a)] },
        properties: { name: it.name, label: x.catOf(it.category).one + (names[it.tripId] ? ' · ' + names[it.tripId] : ''), city: c[0], detail: [when, price].filter(Boolean).join(' · '), place: c[0], w: 0 } });
    });
    return { type: 'FeatureCollection', features: F };
  } });
  var rendered = TA.onRender;                          // a change to the log (or the demo starting or ending) redraws them
  TA.onRender = function () { if (rendered) rendered(); if (TA._gl) TA._gl.refresh('stays'); };
})();
