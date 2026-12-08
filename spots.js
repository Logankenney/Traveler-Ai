// Trip planner: the spots of a trip, one page each, #plan/<trip id> (Logan 2026-12-06 14:28Z: "how can we make the sub
// breakdown of a trip 1000% when dealing with the overwhelm of organizing creating voting (if requested by creator of
// proposed activity) to eleviate and reduce the stress surrounding finding all the right spots, in the right order and
// making reservations ... (breakfast, lunch, dinner, activities, drinks, bars, restaurants, night clubs, museums,
// landmarks, sightseeing, etc) into more digestible and easily navigatable also highly suggestible by Rova").
//
// - Spots, by category, in three lanes (Eat, Drink and night, See and do). A spot is an ordinary entry in the trip's log
//   with a few optional fields: spot (its category here), plan: 'idea' while it is only proposed (an idea is never
//   counted in costs, totals or the breakdown), voteAsk (its proposer asked the group to vote; only the proposer can),
//   date and slot (when in the day), reserve ('needed', 'requested', 'confirmed' or 'walkin') and reserveBy, url.
// - Votes: group.js's, only on an upcoming trip's spots whose proposer asked for them. Ideas rank by the group's votes.
// - Day by day: each day's slots in time order (breakfast, morning, lunch, afternoon, dinner, evening, late), the right
//   spots in the right order (Arrange my days fills the free slots that suit each spot, the lightest day first, nothing
//   late before an early journey, and orders a slot's spots by distance when their places are known), and what is
//   missing or clashing: a meal with nothing planned, a full day, two spots in one meal.
// - Bookings: every spot that needs a reservation, by its deadline, with a reminder in one press. Rova never books,
//   pays or sends anything: the spot's own link does the booking.
// - Rova suggests up to three spots for each category: Michelin stars near the trip, the wish list, the traveller's
//   own favourites from earlier trips there, and anything pushed to TravelerAi.spotSources (her database, later:
//   function (trip, type) -> [{ name, place, why, url, lat, lon, reserve }]).
// Nothing is stored outside the travel log, and nothing is deleted: a spot set aside is archived (archived: true).
(function () {
  'use strict';
  var TA = window.TravelerAi, wrap = null;
  if (!TA || !TA.ext) return;
  function X() { return TA.ext(); }

  // ---- the categories (TA-PAGE-13) -----------------------------------------------------------------------------------
  var LANES = [['eat', 'Eat'], ['night', 'Drink and night'], ['do', 'See and do']];
  var TYPES = [
    { id: 'breakfast', label: 'Breakfast', icon: '🍳', lane: 'eat', cat: 'food', sub: 'breakfast', slots: ['breakfast'], meal: 1 },
    { id: 'lunch', label: 'Lunch', icon: '🥪', lane: 'eat', cat: 'restaurant', sub: 'lunch', slots: ['lunch'], meal: 1 },
    { id: 'dinner', label: 'Dinner', icon: '🍝', lane: 'eat', cat: 'restaurant', sub: 'dinner', slots: ['dinner'], meal: 1 },
    { id: 'restaurants', label: 'Restaurants and cafés', icon: '🍽', lane: 'eat', cat: 'restaurant', sub: '', slots: ['lunch', 'dinner'] },
    { id: 'drinks', label: 'Drinks', icon: '🍹', lane: 'night', cat: 'drink', sub: 'drinks', slots: ['evening', 'afternoon'] },
    { id: 'bars', label: 'Bars', icon: '🍸', lane: 'night', cat: 'bar', sub: 'drinks', slots: ['evening'] },
    { id: 'clubs', label: 'Night clubs', icon: '🪩', lane: 'night', cat: 'bar', sub: 'clubbing', slots: ['late'] },
    { id: 'activities', label: 'Activities', icon: '🎟', lane: 'do', cat: 'activity', sub: '', slots: ['afternoon', 'morning'] },
    { id: 'museums', label: 'Museums', icon: '🏛', lane: 'do', cat: 'landmark', sub: '', slots: ['morning', 'afternoon'] },
    { id: 'landmarks', label: 'Landmarks', icon: '🗽', lane: 'do', cat: 'landmark', sub: '', slots: ['morning', 'afternoon'] },
    { id: 'sightseeing', label: 'Sightseeing', icon: '📸', lane: 'do', cat: 'activity', sub: '', slots: ['afternoon', 'morning'] },
    { id: 'misc', label: 'Misc', icon: '✨', lane: 'do', cat: 'activity', sub: 'misc', slots: ['afternoon', 'morning', 'evening'] }];
  var BY = {}; TYPES.forEach(function (t) { BY[t.id] = t; });
  var SLOTS = [['breakfast', 'Breakfast', '08:30', 1], ['morning', 'Morning', '10:00', 2], ['lunch', 'Lunch', '13:00', 1], ['afternoon', 'Afternoon', '15:00', 2],
    ['dinner', 'Dinner', '19:30', 1], ['evening', 'Evening', '21:30', 2], ['late', 'Late', '23:30', 1]];
  var SLOT = {}; SLOTS.forEach(function (s, k) { SLOT[s[0]] = { label: s[1], time: s[2], cap: s[3], rank: k }; });
  // A trip's own rows (Logan 2026-12-08 05:05Z: "add ability to create rows in the part of the day column and allow for
  // renaming of rows in part of the day column"). Kept with the trip's log as one flat setting, id "rows:<trip>", its
  // value JSON: n = the new names of the rows that came with the page, a = the added rows [id, name, time, hidden].
  // An added row sits where its time puts it, takes any kind of spot, and is hidden, never deleted, once it is empty.
  var BASE = SLOTS.map(function (s) { return s.slice(); }), ROW_MAX = 8, rowEdit = '', rowsFor = null;
  function rowsOf(t) { var r = X().db.settings.filter(function (q) { return q.id === 'rows:' + t.id; })[0], v = null; try { v = r ? JSON.parse(r.value) : null; } catch (e) { v = null; }
    var out = { n: {}, a: [] }; if (!v || typeof v !== 'object') return out;
    BASE.forEach(function (b) { var n = v.n && typeof v.n[b[0]] === 'string' ? v.n[b[0]].trim().slice(0, 24) : ''; if (n) out.n[b[0]] = n; });
    (Array.isArray(v.a) ? v.a : []).slice(0, 40).forEach(function (a) { if (Array.isArray(a) && /^r[a-z0-9]{1,12}$/.test(a[0]) && typeof a[1] === 'string' && a[1].trim() && /^([01]\d|2[0-3]):[0-5]\d$/.test(a[2])) out.a.push([a[0], a[1].trim().slice(0, 24), a[2], a[3] ? 1 : 0]); });
    return out; }
  function saveRows(t, v) { var x = X(), id = 'rows:' + t.id, r = x.db.settings.filter(function (q) { return q.id === id; })[0], val = JSON.stringify(v);
    if (r) r.value = val; else x.db.settings.push({ id: id, value: val }); rowsFor = null; x.save(); }
  // the rows of the trip in hand: every function below reads SLOTS and SLOT, so they are set for the trip before it is planned or drawn
  function useRows(t) { var v = t ? rowsOf(t) : { n: {}, a: [] }, key = (t ? t.id : '') + JSON.stringify(v); if (key === rowsFor) return; rowsFor = key;
    var list = BASE.map(function (b) { return [b[0], v.n[b[0]] || b[1], b[2], b[3]]; }).concat(v.a.filter(function (a) { return !a[3]; }).map(function (a) { return [a[0], a[1], a[2], 2, 1]; }))
      .map(function (s, k) { return { s: s, k: k }; }).sort(function (a, b) { return a.s[2] < b.s[2] ? -1 : a.s[2] > b.s[2] ? 1 : a.k - b.k; }).map(function (q) { return q.s; });
    SLOTS.length = 0; list.forEach(function (s) { SLOTS.push(s); }); Object.keys(SLOT).forEach(function (k) { delete SLOT[k]; });
    SLOTS.forEach(function (s, k) { SLOT[s[0]] = { label: s[1], time: s[2], cap: s[3], rank: k, own: !!s[4] }; }); }
  var RESERVE = [['', 'No booking'], ['needed', 'Book it'], ['requested', 'Requested'], ['confirmed', 'Booked'], ['walkin', 'Walk in']];
  // places that sell out: timed tickets or long waits (a booking is suggested 30 days ahead)
  var SELLS_OUT = /louvre|vatican|sistine|sagrada|alhambra|uffizi|anne frank|last supper|cenacolo|teamlab|ghibli|colosseum|acropolis|eiffel|burj khalifa|edge|top of the rock|neuschwanstein|borghese|hamilton|broadway|opera|ballet|kaiseki|omakase|tasting menu/;

  // the type of an entry: its own spot field, else a guess from its category and sub-category
  function typeOf(i) { if (i.spot && BY[i.spot]) return BY[i.spot]; var x = X(), s = x.subOf ? x.subOf(i) : null, n = (i.name + ' ' + (i.notes || '')).toLowerCase();
    if (i.category === 'restaurant' || i.category === 'food') return BY[s && BY[s.id] ? s.id : (/breakfast|brunch|bakery|caf[eé]|coffee/.test(n) ? 'breakfast' : 'restaurants')] || BY.restaurants;
    if (i.category === 'drink') return BY.drinks;
    if (i.category === 'bar') return s && s.id === 'clubbing' || /club|disco/.test(n) ? BY.clubs : BY.bars;
    if (i.category === 'landmark') return /museum|gallery|museo|mus[eé]e|exhibit/.test(n) ? BY.museums : BY.landmarks;
    if (i.category === 'activity' || i.category === 'daytrip') return /tour|view|walk|cruise|lookout|panorama/.test(n) ? BY.sightseeing : BY.activities;
    return null; }
  function tripOf(id) { return X().db.trips.filter(function (t) { return t.id === id; })[0] || null; }
  function spotsOf(t, all) { return X().db.items.filter(function (i) { return i.tripId === t.id && (all || !i.archived) && typeOf(i); }); }
  function me() { return TA.profiles ? TA.profiles.active() : 'me'; }
  function mine(i) { return !i.by || i.by === me(); }

  // ---- votes: group.js's, on an upcoming trip, only where the proposer asked ------------------------------------------
  function votesOn(t, i) { var G = TA.group; if (!G || !i.voteAsk || !G.votable(t) || !G.votesOf) return null; return G.tally(G.votesOf(t.id, i.id)); }
  function score(t, i) { var n = votesOn(t, i); return n ? n.up * 2 + n.maybe - n.down * 2 : 0; }

  // ---- days and the arranging (TA-PAGE-13) -----------------------------------------------------------------------------
  function addDays(d, n) { var t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() + n); return t.toISOString().slice(0, 10); }
  function days(t) { var x = X(), list = [];
    var dates = spotsOf(t).map(function (i) { return i.date; }).concat(x.db.legs.filter(function (l) { return l.tripId === t.id; }).map(function (l) { return l.depart; })).filter(Boolean).sort();
    var a = t.start || dates[0], b = t.end || dates[dates.length - 1] || a; if (!a) return list;
    for (var d = a, k = 0; d <= b && k < 60; d = addDays(d, 1), k++) list.push(d); return list; }
  // a journey that day: nothing late the night before an early one, nothing before it leaves, nothing before it lands
  function travelOn(t, d) { var out = { leaveAt: '', landAt: '', earlyNext: false };
    X().db.legs.filter(function (l) { return l.tripId === t.id; }).forEach(function (l) {
      if (l.depart === d && l.departTime && (!out.leaveAt || l.departTime > out.leaveAt)) out.leaveAt = l.departTime;
      if ((l.arrive || l.depart) === d && l.arriveTime) out.landAt = out.landAt > l.arriveTime ? out.landAt : l.arriveTime;
      if (l.depart === addDays(d, 1) && l.departTime && l.departTime < '10:00') out.earlyNext = true; });
    if (out.leaveAt && out.landAt && out.leaveAt < out.landAt) out.leaveAt = '';   // the journey in: it left before it landed, the day starts on landing
    return out; }
  function slotOpen(t, d, s) { var tr = travelOn(t, d), tm = SLOT[s].time;
    if (tr.leaveAt && tm > minus(tr.leaveAt, 180)) return false; if (tr.landAt && tm < plus(tr.landAt, 90)) return false;
    if (s === 'late' && tr.earlyNext) return false; return true; }
  function plus(hm, m) { var p = hm.split(':'), v = +p[0] * 60 + +p[1] + m; v = Math.max(0, Math.min(v, 1439)); return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'); }
  function minus(hm, m) { return plus(hm, -m); }
  // 12-hour times by default, "8:30 AM" (Logan 2026-12-07 07:15Z: "change times to am and pm by default (show as local to
  // the trip desination)"). Every time on the page is the wall-clock time where the trip is that day; nothing is converted.
  function ampm(hm) { var m = /^(\d{1,2}):(\d{2})/.exec(hm || ''); if (!m) return hm || ''; var h = +m[1]; return (h % 12 || 12) + ':' + m[2] + ' ' + (h < 12 ? 'AM' : 'PM'); }
  // getting from one spot to the next that day (Logan 07:15Z: "also add a travel between each activity"): a straight line
  // stretched by a third for streets; on foot up to 1.2 miles (3 mph), else by car or transit (12 mph plus 10 minutes).
  // With no map pin on either spot it only says to allow time, never a made-up distance.
  function hop(a, b) { var x = X(), pa = a.lat != null && a.lat !== '' && a.lon != null && a.lon !== '' ? where(a) : null, pb = b.lat != null && b.lat !== '' && b.lon != null && b.lon !== '' ? where(b) : null;
    if (!pa || !pb) { var ca = a.place && x.place(a.place), cb = b.place && x.place(b.place);
      if (ca && cb && x.haversine(ca, cb) > 15) { pa = ca; pb = cb; }
      else return { icon: '🚶', text: a.place && b.place && a.place.trim().toLowerCase() === b.place.trim().toLowerCase() ? 'same place' : 'allow ~20 min', guess: true }; }
    var km = x.haversine(pa, pb) * 1.33, mi = km * 0.621371, walk = mi <= 1.2, min = Math.max(1, Math.round(walk ? mi / 3 * 60 : mi / 12 * 60 + 10));
    var d = x.unit && x.unit() === 'km' ? km : mi, ds = (d < 10 ? Math.round(d * 10) / 10 : Math.round(d)) + ' ' + (x.unit && x.unit() === 'km' ? 'km' : 'mi');
    return { icon: walk ? '🚶' : '🚕', text: (min >= 60 ? Math.floor(min / 60) + ' h ' + (min % 60 ? min % 60 + ' min' : '') : min + ' min') + ' ' + (walk ? 'walk' : 'ride') + ' · ' + ds, guess: false }; }
  function where(i) { if (i.lat != null && i.lon != null && i.lat !== '' && i.lon !== '') return ['', +i.lat, +i.lon]; var p = i.place && X().place(i.place); return p || null; }
  // the plan: each day's slots with their spots in order, and what needs a look
  function plan(t) { useRows(t); var x = X(), ds = days(t), picked = spotsOf(t).filter(function (i) { return i.plan !== 'idea'; }), out = { days: [], loose: [], flags: [] };
    ds.forEach(function (d) { var day = { date: d, slots: {}, count: 0, travel: travelOn(t, d) }; SLOTS.forEach(function (s) { day.slots[s[0]] = []; }); out.days.push(day); });
    var at = {}; out.days.forEach(function (d) { at[d.date] = d; });
    picked.forEach(function (i) { var d = at[i.date], s = i.slot && SLOT[i.slot] ? i.slot : typeOf(i).slots[0]; if (d) { d.slots[s].push(i); d.count++; } else out.loose.push(i); });
    out.days.forEach(function (d) { SLOTS.forEach(function (s) { var list = d.slots[s[0]]; if (list.length > 1) d.slots[s[0]] = route(list); }); });
    // what needs a look
    out.days.forEach(function (d, k) { var tr = d.travel;
      [['breakfast', 'breakfast'], ['lunch', 'lunch'], ['dinner', 'dinner']].forEach(function (m) {
        if (!d.slots[m[0]].length && slotOpen(t, d.date, m[0])) out.flags.push({ kind: 'gap', date: d.date, slot: m[0], text: 'No ' + m[1] + ' planned' });
        if (d.slots[m[0]].length > 1) out.flags.push({ kind: 'clash', date: d.date, slot: m[0], text: d.slots[m[0]].length + ' places for ' + m[1] + ': keep one' }); });
      if (d.count > 6) out.flags.push({ kind: 'full', date: d.date, text: d.count + ' spots: a full day, move one' });
      if (d.slots.late.length && tr.earlyNext) out.flags.push({ kind: 'clash', date: d.date, slot: 'late', text: 'A late night before an early journey' });
      SLOTS.forEach(function (s) { d.slots[s[0]].forEach(function (i) { if (!slotOpen(t, d.date, s[0])) out.flags.push({ kind: 'clash', date: d.date, slot: s[0], text: i.name + ' is close to a journey that day' }); }); }); });
    bookings(t).forEach(function (b) { if (b.late) out.flags.push({ kind: 'book', date: b.i.date || '', text: 'Book ' + b.i.name + (b.by ? ' (by ' + x.fmtDate(b.by) + ')' : '') }); });
    return out; }
  // nearest first, from the first spot of the slot (only where both places are known)
  function route(list) { var left = list.slice(), out = [left.shift()];
    while (left.length) { var last = where(out[out.length - 1]), best = 0, bd = Infinity;
      left.forEach(function (i, k) { var p = where(i), d = last && p ? X().haversine(last, p) : 0; if (d < bd) { bd = d; best = k; } }); out.push(left.splice(best, 1)[0]); }
    return out; }
  // Arrange my days: every picked spot with no day goes to the lightest day with a free, open slot that suits it
  function arrange(t) { var p = plan(t), moved = 0, x = X();
    p.loose.sort(function (a, b) { return (typeOf(a).meal ? 0 : 1) - (typeOf(b).meal ? 0 : 1) || score(t, b) - score(t, a); }).forEach(function (i) {
      var ty = typeOf(i), best = null;
      ty.slots.forEach(function (s) { p.days.forEach(function (d) { if (d.slots[s].length >= SLOT[s].cap || !slotOpen(t, d.date, s)) return;
        var load = d.count + (s === ty.slots[0] ? 0 : 0.5); if (!best || load < best.load) best = { d: d, s: s, load: load }; }); });
      if (best) { i.date = best.d.date; i.slot = best.s; best.d.slots[best.s].push(i); best.d.count++; moved++; } });
    if (moved) { x.save(); x.render(); } return moved; }

  // ---- bookings --------------------------------------------------------------------------------------------------------
  function suggestBooking(i) { var n = (i.name + ' ' + (i.notes || '')).toLowerCase(), stars = (n.match(/★/g) || []).length;
    if (/michelin/.test(n) || stars) return { reserve: 'needed', days: stars >= 2 ? 30 : 14, why: stars ? stars + ' Michelin star' + (stars > 1 ? 's' : '') + ': tables go weeks ahead' : 'Michelin: book ahead' };
    if (SELLS_OUT.test(n)) return { reserve: 'needed', days: 30, why: 'Sells out: timed tickets' };
    var ty = typeOf(i); if (ty && ty.id === 'dinner') return { reserve: 'needed', days: 3, why: 'Dinner: a table is safer booked' };
    if (ty && ty.id === 'clubs') return { reserve: '', days: 2, why: 'Guest list or tickets on busy nights' };
    return null; }
  function bookings(t) { var x = X(), today = x.today();
    return spotsOf(t).filter(function (i) { return i.plan !== 'idea' && (i.reserve === 'needed' || i.reserve === 'requested' || i.reserve === 'confirmed'); }).map(function (i) {
      var by = i.reserveBy || (i.date ? addDays(i.date, -((suggestBooking(i) || {}).days || 3)) : '');
      return { i: i, by: by, late: i.reserve === 'needed' && by && by <= today, open: i.reserve !== 'confirmed' }; })
      .sort(function (a, b) { return (a.open ? 0 : 1) - (b.open ? 0 : 1) || ((a.by || '9') < (b.by || '9') ? -1 : 1); }); }
  function remind(t, i, by) { var x = X(); if (!by) return false;
    if (x.db.reminders.some(function (r) { return r.spotId === i.id && !r.done; })) return false;
    x.db.reminders.push({ id: x.uid(), kind: 'booking', title: 'Book: ' + i.name, date: by, tripId: t.id, spotId: i.id, notes: i.url || '', done: false }); return true; }

  // ---- Rova's suggestions ----------------------------------------------------------------------------------------------
  TA.spotSources = TA.spotSources || [];
  function suggest(t, ty) { var x = X(), have = {}, out = [];
    spotsOf(t, true).forEach(function (i) { have[i.name.toLowerCase()] = 1; });
    function add(s) { if (!s || !s.name || have[s.name.toLowerCase()] || out.length >= 3) return; have[s.name.toLowerCase()] = 1; out.push(s); }
    // the trip's places: its destination and where its journeys go, but not home (where the first journey leaves from)
    var legs = x.db.legs.filter(function (l) { return l.tripId === t.id; }).sort(function (a, b) { return (a.depart || '') < (b.depart || '') ? -1 : 1; }), home = legs[0] && x.place(legs[0].from), here = {};
    [t.destination].concat(legs.map(function (l) { return l.to; })).forEach(function (n) { var p = n && x.place(n); if (p && !(home && home[0] === p[0])) here[p[0]] = 1; });
    TA.spotSources.forEach(function (f) { try { (f(t, ty) || []).forEach(add); } catch (e) { /* a source fault never stops the page */ } });
    if (TA.michelin && /^(lunch|dinner|restaurants)$/.test(ty.id)) { try { TA.michelin.near(t).filter(function (r) { return here[r.near]; }).forEach(function (r) {
      add({ name: r.name, place: [r.city, r.country].filter(Boolean).join(', '), lat: r.lat, lon: r.lon, why: '★'.repeat(r.stars) + ' Michelin' + (r.cuisine ? ' · ' + r.cuisine : ''), notes: '★'.repeat(r.stars) + ' Michelin', from: 'michelin' }); }); } catch (e) { /* no data */ } }
    var near = function (n) { var p = n && x.place(n); return p && here[p[0]]; };
    (x.db.wishes || []).forEach(function (w) { if ((w.kind === 'do' || w.kind === 'fav') && near(w.place) && guess(w.title) === ty.id) add({ name: w.title, place: w.place, why: w.kind === 'do' ? 'On your wish list' : 'One of your favourites', from: 'wish' }); });
    x.db.items.forEach(function (i) { if (i.tripId !== t.id && +i.rating >= 4 && near(i.place) && typeOf(i) && typeOf(i).id === ty.id) add({ name: i.name, place: i.place, why: 'You rated it ' + i.rating + ' of 5 before', from: 'favourite' }); });
    return out; }
  function guess(title) { var i = { name: String(title || ''), category: 'activity' }, n = i.name.toLowerCase();
    if (/breakfast|brunch|caf[eé]|bakery/.test(n)) return 'breakfast'; if (/lunch/.test(n)) return 'lunch'; if (/dinner|restaurant|tasting/.test(n)) return 'dinner';
    if (/club|disco|rave/.test(n)) return 'clubs'; if (/\bbar\b|pub|cocktail|wine/.test(n)) return 'bars'; if (/museum|gallery|museo/.test(n)) return 'museums';
    if (/tower|cathedral|castle|palace|bridge|temple|monument|square/.test(n)) return 'landmarks'; if (/tour|view|walk|cruise|boat/.test(n)) return 'sightseeing'; return typeOf(i) ? typeOf(i).id : 'activities'; }

  // ---- adding, picking, archiving (never deleting) -------------------------------------------------------------------
  function addSpot(t, ty, f) { var x = X(), name = String(f.name || '').trim().slice(0, 80); if (!name) return null;
    var i = { id: x.uid(), tripId: t.id, category: ty.cat, name: name, place: String(f.place || '').slice(0, 120), date: '', endDate: '', cost: '', currency: t.currency || 'USD', rating: '',
      notes: String(f.notes || '').slice(0, 300), spot: ty.id, plan: f.pick ? '' : 'idea', slot: '', reserve: '', reserveBy: '', url: /^https:\/\//.test(f.url || '') ? String(f.url).slice(0, 300) : '' };
    if (ty.sub) i.sub = ty.sub; if (f.voteAsk && TA.group && TA.group.votable(t)) i.voteAsk = true;
    if (f.lat != null && f.lon != null) { i.lat = Math.round(+f.lat * 1e5) / 1e5; i.lon = Math.round(+f.lon * 1e5) / 1e5; }
    var sb = suggestBooking(i); if (sb && sb.reserve) i.reserve = sb.reserve;
    x.db.items.push(i); x.save(); x.render(); return i; }

  // ---- Michelin stars ----------------------------------------------------------------------------------------------------
  // Logan 2026-12-08 03:41Z, on the "Michelin stars" button: "add this as a feature in the travel map globe and within the
  // daily itinerary builder filters and features". Here: a Michelin stars filter beside the views (stars and up, green
  // star), the stars beside every starred restaurant on the days, the starred restaurants near the trip with a day and
  // meal to put each on, and, while the filter is on, only starred places suggested for lunch and dinner. The rows are
  // michelin.js's (the live guide when it is newer, else the copy that came with the site). The filter is kept for the
  // visit only; nothing is stored or sent.
  var mich = { on: false, min: 1, green: false }, MEAL = /^(lunch|dinner|restaurants)$/;
  function michOf(i) { var M = TA.michelin; return M && M.find && i && (!i.category || i.category === 'restaurant' || i.category === 'food') ? M.find(i.name) : null; }
  function michOk(r) { return !!r && r.stars >= mich.min && (!mich.green || r.green); }
  function michWord(r) { return r.stars + ' Michelin star' + (r.stars > 1 ? 's' : '') + (r.green ? ', green star' : ''); }
  function michBadge(i) { var r = michOf(i); return r ? ' <span class="sp-mich" title="' + michWord(r) + '" aria-label="' + michWord(r) + '">' + '★'.repeat(r.stars) + '</span>' : ''; }
  function michSug(r) { return { name: r.name, place: [r.city, r.country].filter(Boolean).join(', '), lat: r.lat, lon: r.lon, why: '★'.repeat(r.stars) + ' Michelin' + (r.green ? ' · green star' : '') + (r.cuisine ? ' · ' + r.cuisine : ''),
    notes: '★'.repeat(r.stars) + ' Michelin' + (r.green ? ', green star' : '') + (r.cuisine ? ' · ' + r.cuisine : ''), from: 'michelin' }; }
  function michBar() { if (!TA.michelin || !TA.michelin.find) return '';
    var b = function (attr, label, on, title) { return '<button type="button" class="btn small' + (on ? '' : ' ghost') + '" ' + attr + ' aria-pressed="' + !!on + '"' + (title ? ' title="' + title + '"' : '') + '>' + label + '</button>'; };
    return '<div class="sp-filters" role="group" aria-label="Filters"><span class="small">Filters</span>' + b('data-sp-mich', 'Michelin stars', mich.on, 'Show only Michelin-starred places to eat') +
      (mich.on ? '<span class="sp-filters-s" role="group" aria-label="Stars">' + [1, 2, 3].map(function (n) { return b('data-sp-michmin="' + n + '"', '★'.repeat(n) + (n < 3 ? ' and up' : ''), mich.min === n); }).join('') + b('data-sp-michgreen', 'Green star', mich.green, 'Only restaurants with a green star') + '</span>' : '') + '</div>'; }
  // the open lunches and dinners a starred restaurant can go on, the days in its city first
  function michSlots(t, p, r) { var P = TA.plan && TA.plan.days ? TA.plan.days(t) : [], where = {}, out = []; P.forEach(function (d) { where[d.date] = d.where; });
    p.days.forEach(function (d, k) { ['lunch', 'dinner'].forEach(function (s) { if (slotOpen(t, d.date, s) && d.slots[s].length < SLOT[s].cap) out.push({ v: d.date + '|' + s, label: 'Day ' + (k + 1) + ' · ' + SLOT[s].label, here: where[d.date] === r.near, dinner: s === 'dinner' }); }); });
    return out; }
  function michList(t) { var M = TA.michelin; try { return M.near(t, mich.min).filter(michOk); } catch (e) { return []; } }
  function michPanel(t, p) { if (!mich.on || !TA.michelin) return ''; var x = X(), e = x.esc, M = TA.michelin, list = michList(t), have = {}, MAX = 6;
    spotsOf(t, true).forEach(function (i) { have[i.name.toLowerCase()] = i; });
    var what = '★'.repeat(mich.min) + (mich.min < 3 ? ' and up' : '') + (mich.green ? ', green star' : '');
    return '<section class="sp-michp" aria-label="Michelin stars near this trip"><div class="sp-fill-h"><b>Michelin stars near this trip</b> <span class="small">' + what + ' · within ' + fmtDist(M.km || 40) + ' of its places · ' + list.length + ' found</span></div>' +
      (list.length ? '<div class="list">' + list.slice(0, MAX).map(function (r, n) { var on = have[r.name.toLowerCase()], sl = michSlots(t, p, r), def = sl.filter(function (q) { return q.here && q.dinner; })[0] || sl.filter(function (q) { return q.here; })[0] || sl.filter(function (q) { return q.dinner; })[0] || sl[0];
          return '<div class="row"><span class="ico mich" aria-label="' + michWord(r) + '">' + '★'.repeat(r.stars) + '</span><div><span class="title">' + e(r.name) + '</span>' + (r.green ? ' <span class="pill">green star</span>' : '') +
            '<br><span class="meta">' + e([r.cuisine, [r.city, r.country].filter(Boolean).join(', '), r.km < 1 ? 'in ' + r.near : fmtDist(r.km) + ' from ' + r.near].filter(Boolean).join(' · ')) + '</span></div><span class="acts">' +
            (on ? '<span class="pill past">' + (on.archived ? 'Archived on this trip' : on.date ? 'On ' + e(x.fmtDate(on.date)) : 'On the trip') + '</span>'
              : '<select data-sp-michslot aria-label="Day and meal for ' + e(r.name) + '">' + sl.map(function (q) { return '<option value="' + q.v + '"' + (q === def ? ' selected' : '') + '>' + e(q.label) + '</option>'; }).join('') + '<option value=""' + (def ? '' : ' selected') + '>No day yet</option></select> ' +
                '<button type="button" class="btn small" data-sp-michadd="' + n + '">Add</button>') + '</span></div>'; }).join('') + '</div>' +
          (list.length > MAX ? '<p class="small">The ' + MAX + ' with the most stars, nearest first, of ' + list.length + '. Raise the stars to narrow the list.</p>' : '')
        : '<p class="empty">No ' + what + ' restaurants within ' + fmtDist(M.km || 40) + ' of this trip\'s places.</p>') +
      '<p class="small">' + e(M.credit()) + ' Stars as the source lists them; check with the restaurant before you go.</p></section>'; }

  // ---- the page ----------------------------------------------------------------------------------------------------------
  var view = 'days', open = {}, cur = '', pending = null;
  function ensure() { if (wrap) return wrap; var main = document.querySelector('main') || document.body, sec = document.getElementById('plan-days');
    if (!sec) { sec = document.createElement('section'); sec.id = 'plan-days'; sec.className = 'page trip-page spots-page'; sec.setAttribute('aria-labelledby', 'sp-h');
      sec.innerHTML = '<div class="wrap-wide"><div id="spots-root"></div></div>'; var trip = document.getElementById('trip'); main.insertBefore(sec, trip ? trip.nextSibling : null); }
    wrap = sec.querySelector('#spots-root'); wrap.addEventListener('click', onClick); wrap.addEventListener('change', onChange); wrap.addEventListener('submit', onSubmit); return wrap; }
  function chip(i, t) { var x = X(), e = x.esc, ty = typeOf(i), n = votesOn(t, i);
    return '<span class="sp-chip' + (i.plan === 'idea' ? ' idea' : '') + (mich.on && !michOk(michOf(i)) ? ' dim' : '') + '" data-sp="' + e(i.id) + '">' + ty.icon + ' ' + e(i.name) + michBadge(i) + (i.reserve === 'confirmed' ? ' <span class="sp-ok" title="Booked">✓</span>' : i.reserve === 'needed' ? ' <span class="sp-warn" title="Needs booking">!</span>' : '') + (n ? ' <span class="small">👍' + n.up + '</span>' : '') + '</span>'; }
  // Logan 2026-12-07 04:35Z: "By category" and the Arrange my days button removed; "default always show chronilogically": the page always opens on Day by day
  // "stays to book" (Logan 2026-12-08 05:21Z: "show as stays to book and base it on the stays for each night being filled"):
  // the nights of the trip with no stay on the Stays row yet; things to book besides stays keep their count on the Bookings view
  function staysOpen(t, p) { var P = TA.plan && TA.plan.days ? TA.plan.days(t) : null, has = {}; if (P) P.forEach(function (d) { has[d.date] = !!d.stay; });
    return p.days.filter(function (d, k) { return k < p.days.length - 1 && !(P ? has[d.date] : stayOn(t, d.date)); }).length; }
  function head(t, p) { var x = X(), e = x.esc, all = spotsOf(t), ideas = all.filter(function (i) { return i.plan === 'idea'; }).length, bk = bookings(t).filter(function (b) { return b.open; }).length, nv = all.filter(function (i) { return i.voteAsk; }).length;
    var st = x.tripStatus(t), gaps = p.flags.filter(function (f) { return f.kind === 'gap'; }).length;
    return '<div class="tb-head"><div><h2 id="sp-h">' + e(t.name) + ': Daily Itinerary</h2><p class="small">' + e([x.tripRoute(t).join(' → '), t.start ? x.fmtDate(t.start) + (t.end ? ' to ' + x.fmtDate(t.end) : '') : 'dates not set'].filter(Boolean).join(' · ')) +
      (st === 'upcoming' && t.start ? ' · in ' + x.daysBetween(x.today(), t.start) + ' days' : '') + '</p></div><div class="tb-acts"><a class="btn small ghost" href="#trip/' + encodeURIComponent(t.id) + '">Trip breakdown</a><button class="btn small ghost" data-sp-copy>Copy day plan</button></div></div>' +
      '<div class="sp-stats"><div><b>' + (all.length - ideas) + '</b><span>picked</span></div><div><b>' + ideas + '</b><span>ideas</span></div><div><b>' + staysOpen(t, p) + '</b><span>' + (staysOpen(t, p) === 1 ? 'stay to book' : 'stays to book') + '</span></div><div><b>' + gaps + '</b><span>meals open</span></div></div>' +
      '<div class="sp-views" role="tablist">' + [['days', 'Day by day'], ['book', 'Bookings' + (bk ? ' (' + bk + ')' : '')]].concat(TA.group && TA.group.votable(t) ? [['votes', 'Votes' + (nv ? ' (' + nv + ')' : '')]] : []).map(function (v) {
        return '<button type="button" role="tab" class="btn small' + (view === v[0] ? '' : ' ghost') + '" aria-selected="' + (view === v[0]) + '" data-sp-view="' + v[0] + '">' + e(v[1]) + '</button>'; }).join('') + '</div>' + (view === 'days' ? michBar() : ''); }
  function cats(t, p) { var x = X(), e = x.esc, all = spotsOf(t), nDays = p.days.length, up = TA.group && TA.group.votable(t);
    return LANES.map(function (ln) { return '<section class="sp-lane"><h3>' + e(ln[1]) + '</h3><div class="sp-cats">' + TYPES.filter(function (ty) { return ty.lane === ln[0]; }).map(function (ty) {
      var list = all.filter(function (i) { return typeOf(i).id === ty.id; }).sort(function (a, b) { return (a.plan === 'idea' ? 1 : 0) - (b.plan === 'idea' ? 1 : 0) || score(t, b) - score(t, a) || ((a.date || '9') < (b.date || '9') ? -1 : 1); });
      var picked = list.filter(function (i) { return i.plan !== 'idea'; }).length, cover = ty.meal && nDays ? picked + ' of ' + nDays + ' days' : picked + ' picked', isOpen = open[ty.id] || list.length > 0 && list.length < 4;
      var sug = suggest(t, ty);
      return '<div class="sp-cat' + (isOpen ? ' open' : '') + '"><button type="button" class="sp-cat-h" data-sp-open="' + ty.id + '" aria-expanded="' + !!isOpen + '"><span class="sp-ic">' + ty.icon + '</span><b>' + e(ty.label) + '</b><span class="small">' + e(cover) + (list.length - picked ? ' · ' + (list.length - picked) + ' idea' + (list.length - picked > 1 ? 's' : '') : '') + '</span></button>' +
        (isOpen ? '<div class="sp-body">' + list.map(function (i) { return row(t, i, up); }).join('') +
          (sug.length ? '<div class="sp-sug"><span class="small">Rova suggests</span>' + sug.map(function (s, k) { return '<button type="button" class="pill" data-sp-sug="' + ty.id + ':' + k + '" title="' + e(s.why || '') + '">+ ' + e(s.name) + '</button>'; }).join('') + '</div>' : '') +
          '<form class="sp-add" data-sp-add="' + ty.id + '"><input name="name" maxlength="80" placeholder="Add a ' + e(ty.label.toLowerCase().replace(/s$/, '').replace(/ and cafés$/, '')) + ' spot" aria-label="Name"><input name="place" maxlength="120" placeholder="Where (optional)" aria-label="Where"><input name="url" maxlength="300" placeholder="Link (optional)" aria-label="Link">' +
          (up ? '<label class="inline small"><input type="checkbox" name="voteAsk"> Ask the group to vote</label>' : '') + '<button class="btn small">Add idea</button></form></div>' : '') + '</div>'; }).join('') + '</div></section>'; }).join(''); }
  // Votes (Logan 2026-12-07 04:35Z: "add button here for votes"): upcoming trips only. What the group is voting on, best
  // first; the traveller's own ideas, each with "Ask the group to vote"; and a form to propose a spot for a vote.
  function votesView(t) { var x = X(), e = x.esc, all = spotsOf(t);
    var asked = all.filter(function (i) { return i.voteAsk; }).sort(function (a, b) { return score(t, b) - score(t, a); }), quiet = all.filter(function (i) { return !i.voteAsk && i.plan === 'idea' && mine(i); });
    return '<p class="small">Propose a place and the group votes 👍 🤔 👎. Only whoever proposed a spot can put it to a vote. Pick a winner to put it on a day.</p>' +
      '<form class="sp-add sp-vote-add" data-sp-propose><select name="type" aria-label="Kind of spot">' + TYPES.map(function (y) { return '<option value="' + y.id + '">' + y.icon + ' ' + e(y.label) + '</option>'; }).join('') + '</select>' +
      '<input name="name" maxlength="80" placeholder="Name" required aria-label="Name"><input name="place" maxlength="120" placeholder="Where (optional)" aria-label="Where"><input name="url" maxlength="300" placeholder="Link (optional)" aria-label="Link"><button class="btn small">Put to a vote</button></form>' +
      '<h4>Being voted on</h4>' + (asked.length ? '<div class="sp-body">' + asked.map(function (i) { return row(t, i, true); }).join('') + '</div>' : '<p class="empty">Nothing is up for a vote yet.</p>') +
      (quiet.length ? '<h4>Your ideas</h4><div class="sp-body">' + quiet.map(function (i) { return row(t, i, true); }).join('') + '</div>' : ''); }
  function row(t, i, up) { var x = X(), e = x.esc, n = votesOn(t, i), ds = days(t), sb = suggestBooking(i);
    var who = i.byName && !mine(i) ? ' · from ' + i.byName : '';
    return '<div class="sp-row' + (i.plan === 'idea' ? ' idea' : '') + '" data-sp-row="' + e(i.id) + '"><div class="sp-main"><span class="title">' + e(i.name) + '</span>' + (i.plan === 'idea' ? ' <span class="pill">Idea</span>' : '') +
      '<br><span class="meta">' + e([i.place, i.notes, who.slice(3)].filter(Boolean).join(' · ')) + '</span>' + (i.url ? ' <a class="small" href="' + e(i.url) + '" target="_blank" rel="noopener noreferrer">Open</a>' : '') +
      (n ? '<div class="sp-votes" role="group" aria-label="Votes">' + [[1, '👍', n.up], [0, '🤔', n.maybe], [-1, '👎', n.down]].map(function (v) { return '<button type="button" class="pill" data-sp-vote="' + v[0] + '">' + v[1] + ' ' + v[2] + '</button>'; }).join('') + '</div>'
        : up && mine(i) && i.plan === 'idea' ? '<button type="button" class="link small" data-sp-ask>Ask the group to vote</button>' : '') + '</div>' +
      '<div class="sp-ctl">' + (i.plan === 'idea' ? '<button type="button" class="btn small" data-sp-pick>Pick</button>' : '<button type="button" class="btn small ghost" data-sp-unpick>Back to ideas</button>') +
      '<select data-sp-day aria-label="Day"><option value="">Any day</option>' + ds.map(function (d) { return '<option value="' + d + '"' + (i.date === d ? ' selected' : '') + '>' + e(x.fmtDate(d)) + '</option>'; }).join('') + '</select>' +
      '<select data-sp-slot aria-label="When"><option value="">Any time</option>' + SLOTS.map(function (s) { return '<option value="' + s[0] + '"' + (i.slot === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select>' +
      '<select data-sp-reserve aria-label="Booking">' + RESERVE.map(function (r) { return '<option value="' + r[0] + '"' + ((i.reserve || '') === r[0] ? ' selected' : '') + '>' + r[1] + '</option>'; }).join('') + '</select>' +
      (sb && !i.reserve && sb.reserve ? '<span class="small sp-hint">' + e(sb.why) + '</span>' : '') +
      '<button type="button" class="link small" data-sp-archive title="Set aside (kept, never deleted)">Set aside</button></div></div>'; }
  // Day by day is a calendar: the parts of the day down the side, the trip's days across, every open slot with its own
  // "+ Add" (Logan 2026-12-07 04:09Z: "when the purple plan the days is clicked, load the days calendar breakdown with the
  // open slots for all the parts of the day").
  function slotTypes(s) { return SLOT[s] && SLOT[s].own ? TYPES.slice() : TYPES.filter(function (y) { return y.slots.indexOf(s) >= 0; }); }
  function addPanel(t, p) { var x = X(), e = x.esc; if (!pending) return '';
    var k = p.days.map(function (d) { return d.date; }).indexOf(pending.date); if (k < 0) { pending = null; return ''; }
    if (pending.slot === 'stay') { var left = Math.max(1, p.days.length - 1 - k);
      return '<form class="sp-pend" data-sp-addstay><b>Day ' + (k + 1) + ' · ' + e(x.fmtDate(pending.date)) + ' · Stay from this night</b>' +
        '<input name="name" placeholder="Hotel, rental or friend\'s place" maxlength="80" required aria-label="Stay name"><input name="place" placeholder="Place (optional)" maxlength="120" aria-label="Place">' +
        '<label class="small">Nights <select name="nights" aria-label="Nights">' + Array.apply(null, Array(Math.min(left, 30))).map(function (_, n) { return '<option value="' + (n + 1) + '"' + (n + 1 === left ? ' selected' : '') + '>' + (n + 1) + '</option>'; }).join('') + '</select></label>' +
        '<button class="btn small">Add stay</button><button type="button" class="btn small ghost" data-sp-pclose>Cancel</button></form>'; }
    return fillPanel(t, p, k); }
  // ---- the fill window (Logan 2026-12-07 07:32Z: "when opening a timeline detail, open a fill window in the purple area,
  // extends below as needed. show the map tight in with the hotel as a map icon, the suggested timeline detail locations as
  // dotted map icons, the ability to input multiple options all which show as a unique colored icon by user in trip. - show
  // this breakdown of options, travel time from hotel, travel options to each, the google review score of each place, tips
  // associated with timing and a link to have rova book the reservation"). His cards, 07:34Z: the Google score is a link to
  // the place on Google Maps (nothing is fetched from Google); "Rova books for real": Have Rova book hands a booking request
  // to a booking partner plugged into TravelerAi.bookers (none yet), and until one is there it opens the place's own page.
  // An option is an ordinary idea entry with the slot's day and slot; Choose makes it the slot's pick. Nothing is deleted.
  // Logan 09:09Z: "add the have rova book button only populate once the booking is approved": Have Rova book shows only on
  // the chosen option (the approved pick), never on an option still being weighed or voted on.
  var PAL = ['#7c3aed', '#0b7a75', '#d9480f', '#1971c2', '#c2255c', '#5c940d', '#e67700', '#495057'];
  function members(t) { var G = TA.group; return G && G.travellers ? G.travellers(t) : [{ who: me(), name: 'You', me: true }]; }
  function colorOf(t, who) { who = who || me(); var k = -1; members(t).forEach(function (q, n) { if (q.who === who) k = n; });
    if (k < 0) { k = 0; String(who).split('').forEach(function (c) { k = (k * 31 + c.charCodeAt(0)) % 997; }); } return PAL[k % PAL.length]; }
  function whoName(t, who) { who = who || me(); var q = members(t).filter(function (m) { return m.who === who; })[0]; return q ? q.name : String(who); }
  function pinned(i) { return !!i && i.lat != null && i.lat !== '' && i.lon != null && i.lon !== ''; }
  function stayOn(t, d) { var its = X().db.items.filter(function (i) { return i.tripId === t.id && i.category === 'hotel' && !i.archived && i.date; });
    return its.filter(function (i) { return i.date <= d && (i.endDate ? d < i.endDate : d === i.date); })[0] || its.filter(function (i) { return i.endDate === d; })[0] || null; }
  function optionsOf(t, d, s) { return spotsOf(t).filter(function (i) { return i.date === d && i.slot === s; }).sort(function (a, b) { return (a.plan === 'idea') - (b.plan === 'idea') || score(t, b) - score(t, a); }); }
  // street distance in km between two entries: their map pins, else their cities when those are far apart; null when unknown
  function gap(a, b) { var x = X(), pa = pinned(a) ? ['', +a.lat, +a.lon] : null, pb = pinned(b) ? ['', +b.lat, +b.lon] : null;
    if (!pa || !pb) { var ca = a && a.place && x.place(a.place), cb = b && b.place && x.place(b.place); if (ca && cb && x.haversine(ca, cb) > 15) { pa = ca; pb = cb; } else return null; }
    return x.haversine(pa, pb) * 1.33; }
  function mins(km, how) { var mi = km * 0.621371; return Math.max(1, Math.round(how === 'walk' ? mi / 3 * 60 : how === 'transit' ? mi / 12 * 60 + 8 : mi / 15 * 60 + 5)); }
  function fmtMin(m) { return m >= 60 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '') : m + ' min'; }
  function fmtDist(km) { var u = X().unit && X().unit() === 'km', d = u ? km : km * 0.621371; return (d < 10 ? Math.round(d * 10) / 10 : Math.round(d)) + (u ? ' km' : ' mi'); }
  // ways to get there, quickest first: walking (to about 5 miles), transit (past a quarter mile) and a taxi or car
  function ways(km) { if (km == null) return []; var mi = km * 0.621371, out = [];
    // each with an estimated one-way fare in US dollars (Logan 09:12Z: "add the cost of public transit estimated from start to
    // end destination shown within () after the time ... do this typically for all modes of transport"): walking is free, a
    // transit ride about $3 (most city fares are $2 to $4), a taxi or ride-hail about $4 plus $2.50 a mile
    if (mi <= 5) out.push(['🚶', 'Walk', mins(km, 'walk'), 'free']); if (mi >= 0.25) out.push(['🚇', 'Transit', mins(km, 'transit'), '~$3']);
    out.push(['🚕', 'Taxi or car', mins(km, 'car'), '~$' + Math.max(8, Math.round(4 + 2.5 * mi))]);
    return out.sort(function (a, b) { return a[2] - b[2]; }); }
  // timing tips for a place in a part of a day: booking lead time, the best hour, the weather, when to leave the hotel
  function tips(t, ty, s, d, i, fromHotel) { var out = i.hours ? ['Hours: ' + i.hours + '.'] : [], n = (i.name + ' ' + (i.notes || '')).toLowerCase(), dow = new Date(d + 'T12:00:00').getDay(), W = TA.weather, pl = X().place(t.destination), w = W && pl ? W.day(pl[1], pl[2], d) : null;
    var sb = suggestBooking(Object.assign({ spot: ty && ty.id }, i)); if (sb && sb.reserve) out.push(sb.why + ': book about ' + sb.days + ' day' + (sb.days === 1 ? '' : 's') + ' ahead.');
    var id = ty ? ty.id : '';
    if (id === 'breakfast') out.push('Before 9 AM there is rarely a wait.');
    else if (id === 'museums') out.push(dow === 1 ? 'It is a Monday, when many museums close: check it is open.' : 'The first hour after opening is the quietest.');
    else if (id === 'landmarks' || id === 'sightseeing') out.push(s === 'morning' ? 'Mornings have fewer crowds and softer light.' : 'The hour before sunset has the best light.');
    else if (id === 'lunch') out.push('Arrive by noon or after 1:30 PM to miss the rush.');
    else if (id === 'dinner' || id === 'restaurants') out.push(dow === 5 || dow === 6 ? 'Friday and Saturday nights fill first.' : 'Early evening tables are easiest to get.');
    else if (id === 'bars' || id === 'drinks') out.push('Happy hour is often 5 to 7 PM.');
    else if (id === 'clubs') out.push('It fills after midnight; check the door policy and dress code.');
    if (w && ty && ty.lane === 'do' && id !== 'museums' && (w.rain >= 50 || w.wet >= 50 || /rain|snow|storm|shower/i.test(w.word))) out.push(w.word + ' is likely that day: keep an indoor option.');
    if (fromHotel != null && SLOT[s]) out.push('Leave the hotel by ' + ampm(minus(SLOT[s].time, fromHotel + 5)) + '.');
    return out.slice(0, i.hours ? 4 : 3); }
  // cost in dollar signs, 1 to 5 (Logan 2026-12-07 09:10Z: "add a dollar sign value for each location under a column "cost"
  // represent it in dollar signs, 1-5 $-$$$$$"): the traveller's own pick (price), else an estimate from Michelin stars, the
  // cost logged per person in US dollars, or the kind of place, marked "est."
  var PRICE_BY = { breakfast: 1, landmarks: 1, lunch: 2, drinks: 2, bars: 2, museums: 2, sightseeing: 2, activities: 2, misc: 2, dinner: 3, restaurants: 3, clubs: 3 };
  function price(i, ty) { if (+i.price >= 1 && +i.price <= 5) return { n: +i.price, est: false };
    var n = (i.name + ' ' + (i.notes || '') + ' ' + (i.why || '')).toLowerCase(), st = (n.match(/★/g) || []).length;
    if (st >= 2) return { n: 5, est: true }; if (st === 1) return { n: 4, est: true }; if (/bib gourmand/.test(n)) return { n: 2, est: true };
    var c = +i.cost; if (c > 0 && (!i.currency || i.currency === 'USD')) return { n: c < 15 ? 1 : c < 30 ? 2 : c < 60 ? 3 : c < 120 ? 4 : 5, est: true };
    var k = (typeOf(i) || ty || {}).id; return PRICE_BY[k] ? { n: PRICE_BY[k], est: true } : null; }
  function dollars(n) { return '$$$$$'.slice(0, n); }
  function googleUrl(t, i) { return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(i.name + ', ' + (i.place || t.destination || '')); }
  // ---- nearby places from OpenStreetMap (Logan 2026-12-07 10:24Z, on the fill window: "why wasnt the open pop down activity
  // built out?": with no Michelin row or wish for a slot it came up empty). The Overpass API (overpass-api.de, no key,
  // OpenStreetMap data under the ODbL, credited under the map) is asked once a visit per kind of place and area for named
  // places within 1.5 km of the night's hotel (its pin, else its city) or the trip's city: only those coordinates and the
  // kind of place are sent, never anything from the log; never in demo mode; answers are kept in memory only.
  var OSM = 'https://overpass-api.de/api/interpreter', NEAR_R = 1500, near = {}, nearBusy = {};
  var NEAR_Q = { breakfast: [['amenity', 'cafe'], ['shop', 'bakery']], lunch: [['amenity', 'restaurant|fast_food|food_court']], dinner: [['amenity', 'restaurant']], restaurants: [['amenity', 'restaurant']],
    drinks: [['amenity', 'bar|pub|cafe']], bars: [['amenity', 'bar|pub|biergarten']], clubs: [['amenity', 'nightclub']], museums: [['tourism', 'museum|gallery']],
    landmarks: [['historic', 'monument|castle|memorial|ruins|archaeological_site'], ['tourism', 'attraction']], sightseeing: [['tourism', 'viewpoint|attraction']],
    activities: [['leisure', 'park|garden|water_park'], ['tourism', 'zoo|aquarium|theme_park']], misc: [['tourism', 'attraction']] };
  function nearby(ty, c) { if (!ty || !c || !NEAR_Q[ty.id] || window.TA_DEMO || !window.fetch) return [];
    var k = ty.id + '|' + (+c[1]).toFixed(2) + ',' + (+c[2]).toFixed(2); if (near[k]) return near[k]; if (nearBusy[k]) return []; nearBusy[k] = 1;
    var lat = (+c[1]).toFixed(4), lon = (+c[2]).toFixed(4), q = '[out:json][timeout:20];(' + NEAR_Q[ty.id].map(function (f) { return 'nwr(around:' + NEAR_R + ',' + lat + ',' + lon + ')[name][' + f[0] + '~"^(' + f[1] + ')$"];'; }).join('') + ');out center 60;';
    fetch(OSM, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (j) {
        var x = X(), seen = {}, list = ((j && j.elements) || []).map(function (el) { var g = el.tags || {}, la = el.lat != null ? el.lat : el.center && el.center.lat, lo = el.lon != null ? el.lon : el.center && el.center.lon;
          if (!g.name || la == null || seen[g.name.toLowerCase()]) return null; seen[g.name.toLowerCase()] = 1;
          var web = g.website || g['contact:website'] || '', kind = (g.cuisine || g.tourism || g.historic || g.leisure || g.amenity || '').split(';')[0].replace(/_/g, ' ');
          return { name: String(g.name).slice(0, 80), place: [g['addr:street'] ? (g['addr:housenumber'] ? g['addr:housenumber'] + ' ' : '') + g['addr:street'] : '', c[0]].filter(Boolean).join(', ').slice(0, 120),
            lat: Math.round(la * 1e5) / 1e5, lon: Math.round(lo * 1e5) / 1e5, url: /^https:\/\//.test(web) ? web.slice(0, 300) : '', hours: String(g.opening_hours || '').slice(0, 80),
            why: 'Nearby' + (kind ? ': ' + kind : '') + ' · OpenStreetMap', from: 'osm', d: x.haversine(c, ['', la, lo]) + (web ? 0 : 0.3) + (g.opening_hours ? 0 : 0.2) + (g.wikidata ? -0.3 : 0) }; }).filter(Boolean);
        near[k] = list.sort(function (a, b) { return a.d - b.d; }).slice(0, 5); delete nearBusy[k];
        if (pending && pending.slot !== 'stay' && cur && /^#plan\//.test(location.hash)) { keepDraft(); show(cur); } }); return []; }
  // what the open slot's form holds, so a redraw (a late answer from OpenStreetMap) keeps what was typed
  function keepDraft() { var f = wrap && wrap.querySelector('[data-sp-addslot]'); if (!f || !pending) return; pending.draft = {};
    ['name', 'place', 'url'].forEach(function (n) { var el = f.elements.namedItem(n); if (el) pending.draft[n] = el.value; }); }
  // where the slot's day is: the night's hotel (its pin, else its city), else the trip's city
  function fillCenter(t, d) { var x = X(), h = stayOn(t, d); return h && pinned(h) ? [h.place || h.name, +h.lat, +h.lon] : (h && h.place && x.place(h.place)) || x.place(t.destination) || null; }
  // the slot's suggestions: Rova's own (Michelin, wishes, favourites), then nearby places, six at most
  function fillSug(t, ty, d) { var taken0 = {};
    // the Michelin stars filter: for lunch and dinner only starred places, around where the day is
    if (mich.on && MEAL.test(ty.id) && TA.michelin && TA.michelin.around) { spotsOf(t, true).forEach(function (i) { taken0[i.name.toLowerCase()] = 1; });
      return TA.michelin.around(fillCenter(t, d), mich.min).filter(function (r) { return michOk(r) && !taken0[r.name.toLowerCase()]; }).slice(0, 6).map(michSug); }
    var own = suggest(t, ty), have = {}; own.forEach(function (g) { have[g.name.toLowerCase()] = 1; });
    var taken = {}; spotsOf(t, true).forEach(function (i) { taken[i.name.toLowerCase()] = 1; });
    return own.concat(nearby(ty, fillCenter(t, d)).filter(function (g) { return !have[g.name.toLowerCase()] && !taken[g.name.toLowerCase()]; })).slice(0, 6); }
  function fillPanel(t, p, k) { var x = X(), e = x.esc, d = pending.date, s = pending.slot, tys = slotTypes(s), ty = BY[pending.type] && tys.indexOf(BY[pending.type]) >= 0 ? BY[pending.type] : tys[0];
    var sug = fillSug(t, ty, d), opts = optionsOf(t, d, s), hotel = stayOn(t, d), dr = pending.draft || {};
    var hp = hotel ? (pinned(hotel) ? ['', +hotel.lat, +hotel.lon] : hotel.place && x.place(hotel.place) || x.place(t.destination)) : null;
    var row = function (i, isSug, n) { var km = hotel ? gap(hotel, i) : null, wy = ways(km), fh = wy.length ? wy[0][2] : null, c = isSug ? '' : colorOf(t, i.by), v = isSug ? null : votesOn(t, i);
      return '<tr' + (isSug ? ' class="sug"' : ' data-sp-row="' + e(i.id) + '"') + '><td><span class="sp-dot' + (isSug ? ' sug' : '') + '"' + (c ? ' style="--c:' + c + '"' : '') + ' aria-hidden="true"></span> <b>' + e(i.name) + '</b>' + (isSug ? '' : michBadge(i)) +
        (isSug ? '<br><span class="small">Rova suggests' + (i.why ? ': ' + e(i.why) : '') + '</span>' : '<br><span class="small">' + e(whoName(t, i.by)) + (i.plan === 'idea' ? '' : ' · <b>Chosen</b>') + (v && (v.up || v.down || v.maybe) ? ' · 👍 ' + v.up + ' 👎 ' + v.down : '') + (pinned(i) ? '' : ' · no map pin') + '</span>') + '</td>' +
        '<td>' + (!hotel ? '<span class="small">Add a stay to see this</span>' : fh != null ? fmtMin(fh) + ' · ' + fmtDist(km) : '<span class="small">Pin both on the map</span>') + '</td>' +
        '<td>' + (wy.length ? wy.map(function (w) { return '<span class="sp-way" title="' + w[1] + ', an estimated one-way fare">' + w[0] + ' ' + fmtMin(w[2]) + ' <span class="small">(' + w[3] + ')</span></span>'; }).join(' ') : '<span class="small">–</span>') + '</td>' +
        (function () { var pr = price(i, ty); return '<td class="sp-cost">' + (isSug ? (pr ? '<span title="' + (pr.est ? 'An estimate' : '') + '">' + dollars(pr.n) + '</span>' + (pr.est ? ' <span class="small">est.</span>' : '') : '–')
          : '<select data-sp-price aria-label="Cost">' + (pr && pr.est ? '<option value="">' + dollars(pr.n) + ' est.</option>' : !pr ? '<option value="">–</option>' : '') + [1, 2, 3, 4, 5].map(function (v) { return '<option value="' + v + '"' + (pr && !pr.est && pr.n === v ? ' selected' : '') + '>' + dollars(v) + '</option>'; }).join('') + '</select>') + '</td>'; })() +
        '<td><a href="' + e(googleUrl(t, i)) + '" target="_blank" rel="noopener noreferrer">Google reviews</a></td>' +
        '<td><ul class="sp-tips">' + tips(t, ty, s, d, i, fh).map(function (q) { return '<li>' + e(q) + '</li>'; }).join('') + '</ul></td>' +
        '<td>' + (isSug ? '<button type="button" class="btn small ghost" data-sp-psug="' + n + '">Add as option</button>'
          : (i.plan === 'idea' ? '<button type="button" class="btn small" data-sp-choose>Choose</button> ' : '') +
            (i.reserve === 'confirmed' ? '<span class="pill">Booked</span>' : i.reserve === 'requested' ? '<span class="pill">Rova is booking</span>' : i.plan !== 'idea' ? '<button type="button" class="btn small ghost" data-sp-rbook>Have Rova book</button>' : '')) + '</td></tr>'; };
    var mem = members(t), legend = mem.map(function (m) { return '<span class="sp-key"><span class="sp-dot" style="--c:' + colorOf(t, m.who) + '"></span> ' + e(m.name) + '</span>'; }).join(' ');
    setTimeout(function () { mapUpdate(t, d, s, ty, opts, sug, hotel, hp); }, 0);
    return '<section class="sp-pend sp-fill" data-sp-fill aria-label="Fill this part of the day"><div class="sp-fill-h"><b>Day ' + (k + 1) + ' · ' + e(dayDate(d)) + ' · ' + e(SLOT[s].label) + ' (' + ampm(SLOT[s].time) + ')</b>' +
      '<button type="button" class="btn small ghost" data-sp-pclose>Close</button></div><div class="sp-fill-b"><div class="sp-fill-map"><div id="sp-map-slot" class="sp-map"></div>' +
      '<p class="small sp-map-key"><span class="sp-key">🏨 ' + (hotel ? e(hotel.name) + (pinned(hotel) ? '' : ' (no pin: shown at the city centre)') : 'no stay that night') + '</span> <span class="sp-key"><span class="sp-dot sug"></span> Rova\'s suggestions</span> ' + legend + (sug.some(function (g) { return g.from === 'osm'; }) ? ' <span class="sp-key small">Places © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors</span>' : '') + (mich.on && MEAL.test(ty.id) ? ' <span class="sp-key small">Michelin stars filter on: only starred places are suggested' + (sug.length ? '' : ', and none is within ' + fmtDist((TA.michelin && TA.michelin.km) || 40) + ' of this day') + '</span>' : '') + '</p></div>' +
      '<form class="sp-fill-f" data-sp-addslot><select name="type" data-sp-ptype aria-label="Kind of spot">' + tys.map(function (y) { return '<option value="' + y.id + '"' + (y === ty ? ' selected' : '') + '>' + y.icon + ' ' + e(y.label) + '</option>'; }).join('') + '</select>' +
      '<input name="name" placeholder="Name" maxlength="80" required aria-label="Name" value="' + e(dr.name || '') + '"><input name="place" placeholder="Place (optional)" maxlength="120" aria-label="Place" value="' + e(dr.place || '') + '"><input name="url" placeholder="Link (optional)" maxlength="300" aria-label="Link" value="' + e(dr.url || '') + '">' +
      '<span class="small" data-sp-pinnote>' + (pending.pin ? '📍 Pinned on the map' : 'Tap the map to pin it') + '</span>' +
      '<span class="sp-fill-btns"><button class="btn small">Add option</button><button type="button" class="btn small ghost" data-sp-addpick>Add and choose</button></span></form></div>' +
      goStrip(t, p, k, s) + '<div class="sp-opts-wrap"><table class="sp-opts"><thead><tr><th scope="col">Option</th><th scope="col">From the hotel</th><th scope="col">Ways there</th><th scope="col">Cost</th><th scope="col">Google</th><th scope="col">Timing tips</th><th scope="col">Booking</th></tr></thead><tbody>' +
      opts.map(function (i) { return row(i, false); }).join('') + sug.map(function (g, n) { return row(g, true, n); }).join('') +
      (!opts.length && !sug.length ? '<tr><td colspan="7" class="small">No options yet: add one above, or several to compare and vote on.</td></tr>' : '') + '</tbody></table></div></section>'; }
  // the map, kept between draws (MapLibre and OpenFreeMap tiles, as on the Travel Map): the hotel, each option in the colour of
  // who added it, Rova's suggestions dotted, fitted tight around them; a tap pins the option being typed
  var fm = { ml: null, map: null, el: null, marks: [], failed: false, loading: false, want: null };
  function mapUpdate() { var a = fm.want = arguments.length ? [].slice.call(arguments) : fm.want, slot = wrap && wrap.querySelector('#sp-map-slot'); if (!slot || !a) return;
    if (fm.failed) { slot.innerHTML = '<p class="small sp-map-off">The map could not load here; the list below has everything.</p>'; return; }
    if (!fm.ml) { if (!fm.loading) { fm.loading = true;
        if (!document.querySelector('link[href="vendor/maplibre/maplibre-gl.css"]')) { var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'vendor/maplibre/maplibre-gl.css'; document.head.appendChild(css); }
        import('./vendor/maplibre/maplibre-gl.mjs').then(function (m) { fm.ml = m.default || m; mapUpdate(); }, function () { fm.failed = true; mapUpdate(); }); } return; }
    var t = a[0], opts = a[4], sug = a[5], hotel = a[6], hp = a[7], x = X(), ty = a[3], pts = [];
    if (hp) pts.push({ kind: 'hotel', lat: hp[1], lon: hp[2], icon: '🏨', title: hotel.name });
    opts.forEach(function (i) { if (pinned(i)) pts.push({ kind: 'opt', lat: +i.lat, lon: +i.lon, icon: (typeOf(i) || ty || {}).icon || '', color: colorOf(t, i.by), title: i.name + ' · ' + whoName(t, i.by) }); });
    sug.forEach(function (g) { if (g.lat != null && g.lon != null) pts.push({ kind: 'sug', lat: +g.lat, lon: +g.lon, icon: (ty || {}).icon || '', title: g.name + ' · Rova suggests' }); });
    if (pending && pending.pin) pts.push({ kind: 'pin', lat: pending.pin[0], lon: pending.pin[1], icon: '📍', title: 'The option you are adding' });
    var c = hp || x.place(t.destination) || ['', 0, 0];
    if (!fm.el) { fm.el = document.createElement('div'); fm.el.className = 'sp-map-c'; }
    if (fm.el.parentNode !== slot) slot.appendChild(fm.el);
    if (!fm.map) { try { fm.map = new fm.ml.Map({ container: fm.el, style: 'https://tiles.openfreemap.org/styles/positron', center: [c[2], c[1]], zoom: 13, attributionControl: { compact: true } });
        fm.map.on('click', function (ev) { if (!pending || pending.slot === 'stay') return; pending.pin = [Math.round(ev.lngLat.lat * 1e5) / 1e5, Math.round(ev.lngLat.lng * 1e5) / 1e5];
          var nt = wrap.querySelector('[data-sp-pinnote]'); if (nt) nt.textContent = '📍 Pinned on the map'; mapUpdate(); });
      } catch (err) { fm.failed = true; return mapUpdate(); } } else fm.map.resize();
    fm.marks.forEach(function (m) { m.remove(); }); fm.marks = [];
    pts.forEach(function (q) { var el = document.createElement('div'); el.className = 'sp-mk ' + q.kind; if (q.color) el.style.setProperty('--c', q.color); el.title = q.title; el.textContent = q.icon;
      fm.marks.push(new fm.ml.Marker({ element: el }).setLngLat([q.lon, q.lat]).addTo(fm.map)); });
    var geo = pts.filter(function (q) { return q.kind !== 'pin'; });
    if (geo.length > 1) { var b = new fm.ml.LngLatBounds(); geo.forEach(function (q) { b.extend([q.lon, q.lat]); }); fm.map.fitBounds(b, { padding: 48, maxZoom: 15, duration: 0 }); }
    else if (!(pending && pending.pin)) fm.map.jumpTo({ center: geo.length ? [geo[0].lon, geo[0].lat] : [c[2], c[1]], zoom: 14 }); }
  TA.bookers = TA.bookers || [];   // booking partners plug in here: function (request) -> Promise of { ok, ref } or null
  // Have Rova book (Logan's 07:34Z card, "Rova books for real"): the request (place, day, time, party) goes to the first
  // booking partner that takes it; with none connected the place's own page opens and the spot is marked to book
  function rovaBook(t, i) { useRows(t); var x = X(), s = SLOT[i.slot] || null, req = { trip: t.id, item: i.id, name: i.name, place: i.place || t.destination || '', date: i.date, time: s ? s.time : '', party: members(t).length, url: i.url || '' };
    var say = function (m) { if (x.say) x.say('rova', m); };
    var fallback = function () { if (i.reserve !== 'confirmed') i.reserve = 'needed'; if (!i.reserveBy && i.date) i.reserveBy = addDays(i.date, -((suggestBooking(i) || {}).days || 3)); remind(t, i, i.reserveBy);
      try { window.open(i.url || googleUrl(t, i), '_blank', 'noopener'); } catch (e) { /* a blocked pop-up: the link is in the list */ }
      say('No booking partner is connected yet, so I opened ' + i.name + '\'s page: ask for ' + dayDate(i.date) + (s ? ' at ' + ampm(s.time) : '') + ' for ' + req.party + '. I marked it to book and set a reminder.'); done(); };
    var bk = TA.bookers.filter(function (f) { return typeof f === 'function'; });
    if (!bk.length) return fallback();
    i.reserve = 'requested'; done(); say('Booking ' + i.name + ' for ' + dayDate(i.date) + (s ? ' at ' + ampm(s.time) : '') + ', party of ' + req.party + '…');
    (function next(n) { if (n >= bk.length) { i.reserve = 'needed'; return fallback(); }
      Promise.resolve().then(function () { return bk[n](req); }).then(function (r) { if (r && r.ok) { i.reserve = 'confirmed'; if (r.ref) i.notes = (i.notes ? i.notes + ' · ' : '') + 'Booking ' + String(r.ref).slice(0, 40); done(); say('Booked: ' + i.name + '.'); } else next(n + 1); }, function () { next(n + 1); }); })(0); }
  // the day's weather right next to the day (Logan 2026-12-07 04:39Z and 04:43Z: "put the predicted weather right next to the day"), from weather.js:
  // the forecast, or the usual weather for the date; no "typical" after it (Logan 07:15Z), the tooltip and the note under the grid say which
  function wx(t, d, where) { var W = TA.weather, x = X(), pl = x.place(where || t.destination); if (!W || !pl) return '';
    var w = W.day(pl[1], pl[2], d); if (!w) return W.allowed() ? ' <span class="sp-wx small">weather…</span>' : '';
    return ' <span class="sp-wx" title="' + x.esc((w.typical ? 'Typical for ' + pl[0] + ' on this date (average of the last 3 years)' : 'Forecast for ' + pl[0]) + ' · Open-Meteo') + '">' + w.icon + ' ' + w.hi + '°/' + w.lo + w.unit +
      '<span class="small"> ' + x.esc(w.word.toLowerCase()) + (w.rain != null ? ', rain ' + w.rain + '%' : w.wet >= 50 && !/rain|drizzle|shower|storm|snow/i.test(w.word) ? ', rain likely' : '') + '</span></span>'; }
  // "Fri Apr 2, '27": the weekday first and a short year (Logan 2026-12-07 04:44Z: "show the day of the week before the date,
  // ex Mon, Tues, Wed, etc and show year as '27")
  var WD = ['Sun', 'Mon', 'Tues', 'Wed', 'Thurs', 'Fri', 'Sat'], MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dayDate(d) { var t = new Date(d + 'T12:00:00'); return WD[t.getDay()] + ' ' + MO[t.getMonth()] + ' ' + t.getDate() + ", '" + String(t.getFullYear()).slice(2); }
  function daysView(t, p) { var x = X(), e = x.esc;
    if (!p.days.length) return '<p class="empty">Give the trip its dates and the days show here, each with its breakfast, sights, lunch, dinner and night.</p>';
    // once the trip is over, a meal with nothing planned is no longer a to-do (check 2026-12-08)
    var over = x.tripStatus(t) === 'past', fl = {}, shown = p.flags.filter(function (f) { return !(over && (f.kind === 'gap' || f.kind === 'book')); }); shown.forEach(function (f) { (fl[f.date] = fl[f.date] || []).push(f); });
    // the itinerary (planner.js): journeys, check-ins, check-outs and other dated entries, and where the night is
    var P = TA.plan && TA.plan.days && TA.plan.evIcon ? TA.plan : null, itin = {};
    if (P) P.days(t).forEach(function (d) { itin[d.date] = { where: d.where, stay: d.stay, events: d.events.filter(function (v) { return v.leg || v.kind === 'checkin' || v.kind === 'checkout' || (v.item && !typeOf(v.item)); }) }; });
    else P = { evIcon: function () { return ''; }, evText: function () { return ''; } };
    // the last day's journey home leaves from where the traveller is, not from home
    var legs0 = X().db.legs.filter(function (l) { return l.tripId === t.id; }).sort(function (a, b) { return (a.depart || '') < (b.depart || '') ? -1 : 1; }), home0 = legs0[0] && legs0[0].from, prevW = '';
    p.days.forEach(function (d) { var it = itin[d.date]; if (!it) return; if (it.where && home0 && it.where === home0 && d.travel.leaveAt && prevW) it.where = prevW; prevW = it.where || prevW; });
    var open = 0; p.days.forEach(function (d) { SLOTS.forEach(function (s) { if (!d.slots[s[0]].length && slotOpen(t, d.date, s[0])) open++; }); });
    return '<div class="sp-arr"><span class="small">' + open + ' open slot' + (open === 1 ? '' : 's') + ' across ' + p.days.length + ' day' + (p.days.length === 1 ? '' : 's') +
      '. Press Open on any slot to fill it.</span></div>' +
      (p.loose.length ? '<p class="small">Not on a day yet: ' + p.loose.map(function (i) { return chip(i, t); }).join(' ') + '</p>' : '') + michPanel(t, p) + addPanel(t, p) + (goEdit && !pending ? goPanel(t, p) : '') +
      '<div class="sp-cal-wrap"><table class="sp-cal"><thead><tr><th scope="col" class="sp-cal-c">Part of the day<br><span class="small sp-tz">local time' + tzOf(t) + '</span></th>' + p.days.map(function (d, k) { var tr = d.travel;
        return '<th scope="col"><span class="sp-cal-d">Day ' + (k + 1) + '</span>' + wx(t, d.date, itin[d.date] && itin[d.date].where) + '<br>' + e(dayDate(d.date)) + (itin[d.date] && itin[d.date].where ? '<br><span class="small">in ' + e(itin[d.date].where) + '</span>' : '') + (tr.landAt ? '<br><span class="pill">lands ' + e(ampm(tr.landAt)) + '</span>' : '') + (tr.leaveAt ? '<br><span class="pill">leaves ' + e(ampm(tr.leaveAt)) + '</span>' : '') + '</th>'; }).join('') + '</tr></thead><tbody>' +
      // "Stays" (Logan 07:15Z: "Change the journeys and stays label to just stays and add the feature to open and add there as
      // well"): the day's check-ins, check-outs and journeys, and "Open" on a night with no stay yet (Logan 07:23Z: "change the open + add button to just open")
      '<tr class="sp-cal-it sp-cal-stay"><th scope="row" class="sp-cal-c"><span class="sp-l">Stays</span></th>' + p.days.map(function (d, k) { var it = itin[d.date], night = k < p.days.length - 1, on = pending && pending.date === d.date && pending.slot === 'stay';
        return '<td class="' + (night && !(it && it.stay) ? 'open' : '') + (on ? ' on' : '') + '">' + (it && it.events.length ? it.events.map(function (v) { return '<div class="sp-ev">' + (v.time && v.kind !== 'checkin' && v.kind !== 'checkout' ? '<span class="sp-t">' + e(ampm(v.time)) + '</span> ' : '') + '<span aria-hidden="true">' + P.evIcon(v) + '</span> ' + e(P.evText(v)) + '</div>'; }).join('') : '') +
          (night && !(it && it.stay) ? '<button type="button" class="sp-plus" data-sp-slotadd="' + d.date + '|stay" aria-label="Add a stay, ' + e(x.fmtDate(d.date)) + '">Open</button>' : '') + '</td>'; }).join('') + '</tr>' +
      SLOTS.map(function (s, n) { return (n ? travelRow(t, p, n) : '') + '<tr' + (s[4] ? ' class="sp-cal-own"' : '') + '><th scope="row" class="sp-cal-c">' + (rowEdit === s[0] ? rowForm(t, s) : '<span class="sp-l">' + e(s[1]) + '</span> <span class="sp-t">' + ampm(s[2]) + '</span> <button type="button" class="sp-row-e" data-sp-rowedit="' + s[0] + '" aria-label="Rename the ' + e(s[1]) + ' row" title="Rename this row">✎</button>') + '</th>' + p.days.map(function (d) {
          var list = d.slots[s[0]], nopt = optionsOf(t, d.date, s[0]).length - list.length, ok = slotOpen(t, d.date, s[0]), on = pending && pending.date === d.date && pending.slot === s[0], room = ok && list.length < SLOT[s[0]].cap;
          return '<td class="' + (list.length ? 'full' : ok ? 'open' : 'shut') + (on ? ' on' : '') + '">' + list.map(function (i) { return chip(i, t); }).join(' ') +
            (room ? '<button type="button" class="sp-plus" data-sp-slotadd="' + d.date + '|' + s[0] + '" aria-label="Add to ' + e(s[1]) + ', ' + e(x.fmtDate(d.date)) + '">' + (list.length ? '+' + (nopt ? ' ' + nopt + ' more' : '') : nopt ? nopt + ' option' + (nopt === 1 ? '' : 's') : 'Open') + '</button>' : '') +
            (!ok && !list.length ? '<span class="small">' + (s[0] === 'late' && d.travel.earlyNext ? 'early start tomorrow' : 'travelling') + '</span>' : '') + '</td>'; }).join('') + '</tr>'; }).join('') +
      '<tr class="sp-cal-new"><th scope="row" class="sp-cal-c">' + (rowEdit === 'new' ? rowForm(t, null) : '<button type="button" class="sp-row-add" data-sp-rowedit="new">Add a row</button>') + '</th><td colspan="' + p.days.length + '"><span class="small">' + (rowEdit === 'new' ? 'Name the row and give it a time: it goes where its time puts it, on every day of this trip.' : '') + '</span></td></tr>' +
      '<tr class="sp-cal-it"><th scope="row" class="sp-cal-c"><span class="sp-l">Night</span></th>' + p.days.map(function (d, k) { var it = itin[d.date];
        return '<td>' + (it && it.stay && k < p.days.length - 1 ? '🛏 ' + e(it.stay.name) : '') + '</td>'; }).join('') + '</tr>' +
      '</tbody></table></div>' + (TA.weather ? '<p class="small sp-wx-note">' + 'Times are local to each day\'s city. Weather: the forecast up to 15 days ahead, further out the usual weather for the date (the last 3 years), for each day\'s city. Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo.com</a>.' + '</p>' : '') +
      (shown.length ? '<ul class="sp-flags">' + p.days.map(function (d, k) { return (fl[d.date] || []).map(function (f) { return '<li class="' + f.kind + '">Day ' + (k + 1) + ': ' + e(f.text) + '</li>'; }).join(''); }).join('') + '</ul>' : ''); }
  // the form in the Part of the day column: a new row (name and time), or a row's new name (an added row's time too)
  function rowForm(t, s) { var e = X().esc, own = !s || s[4], used = s && spotsOf(t, true).some(function (i) { return i.slot === s[0]; });
    return '<form class="sp-row-f" data-sp-rowform="' + (s ? s[0] : 'new') + '"><input name="label" maxlength="24" required placeholder="' + (s ? 'Row name' : 'New row, e.g. Spa') + '" aria-label="Row name" value="' + (s ? e(s[1]) : '') + '">' +
      (own ? '<input name="time" type="time" required aria-label="Time" value="' + (s ? s[2] : '16:30') + '">' : '') +
      '<span class="sp-row-b"><button class="btn small">' + (s ? 'Save' : 'Add row') + '</button><button type="button" class="btn small ghost" data-sp-rowedit="">Cancel</button>' +
      (s && !own && rowsOf(t).n[s[0]] ? '<button type="button" class="btn small ghost" data-sp-rowreset="' + s[0] + '">Use the usual name</button>' : '') +
      (s && own ? '<button type="button" class="btn small ghost" data-sp-rowhide="' + s[0] + '"' + (used ? ' disabled title="Move or set aside what is on this row first"' : '') + '>Hide row</button>' : '') + '</span></form>'; }
  // the travel row between two parts of the day: from the last spot before it to the first spot after it, that day
  function tzOf(t) { var W = TA.weather, pl = W && W.tz && X().place(t.destination), z = pl ? W.tz(pl[1], pl[2]) : ''; return z ? ' (' + X().esc(z) + ')' : ''; }
  // ---- travel between two parts of the day, chosen by the traveller ----------------------------------------------------
  // Logan 2026-12-08 05:16Z: "add a travel edit button for each travel row in the daily itinerary that integrates into the
  // above and below actions as options as well". Each Travel row has an Edit button: it opens that row for every day, with
  // the spot above, the spot below and the ways between them (walk, transit, taxi or car with their estimated time and
  // fare, bike, own car, other), minutes of the traveller's own and a note; a day with nothing above or below offers to
  // open that part of the day. The same choice is offered inside the fill window of the part of the day above and of the
  // one below ("Getting here", "Going on"). Kept with the trip's log as one flat setting, id "travel:<trip>", its value
  // JSON: "<date>|<row below>" -> [way, minutes, note]. With no choice the row shows the estimate as before.
  var goEdit = '', WAYS = [['walk', '🚶', 'Walk'], ['transit', '🚇', 'Transit'], ['taxi', '🚕', 'Taxi or car'], ['bike', '🚲', 'Bike'], ['drive', '🚗', 'Own car'], ['other', '🧭', 'Other']];
  function goAll(t) { var r = X().db.settings.filter(function (q) { return q.id === 'travel:' + t.id; })[0], v = null, out = {}; try { v = r ? JSON.parse(r.value) : null; } catch (e) { v = null; }
    if (v && typeof v === 'object') Object.keys(v).slice(0, 400).forEach(function (k) { var c = v[k]; if (!/^\d{4}-\d\d-\d\d\|[a-z0-9]{1,16}$/.test(k) || !Array.isArray(c)) return;
      var w = WAYS.some(function (q) { return q[0] === c[0]; }) ? c[0] : '', m = Math.max(0, Math.min(1440, Math.round(+c[1] || 0))), nt = String(c[2] || '').slice(0, 80); if (w || m || nt) out[k] = [w, m, nt]; });
    return out; }
  function goSave(t, key, c) { var x = X(), id = 'travel:' + t.id, r = x.db.settings.filter(function (q) { return q.id === id; })[0], v = goAll(t);
    if (!c || (!c[0] && !c[1] && !c[2])) delete v[key]; else v[key] = c;
    var val = JSON.stringify(v); if (r) r.value = val; else x.db.settings.push({ id: id, value: val }); x.save(); }
  // the spots a travel row joins on a day: the last one above it and the first one in the part of the day below it
  function goEnds(d, n) { var a = null, b = d.slots[SLOTS[n][0]][0]; for (var j = n - 1; j >= 0 && !a; j--) { var l = d.slots[SLOTS[j][0]]; if (l.length) a = l[l.length - 1]; } return { a: a, b: b }; }
  // every way between two spots: the three estimated ones when both have a place on the map, then bike, own car and other
  function goWays(a, b) { var km = a && b ? gap(a, b) : null, est = {}, mi = km == null ? 0 : km * 0.621371;
    ways(km).forEach(function (w) { est[w[1] === 'Walk' ? 'walk' : w[1] === 'Transit' ? 'transit' : 'taxi'] = w; });
    return WAYS.map(function (w) { var q = est[w[0]], m = q ? q[2] : km == null ? 0 : w[0] === 'bike' ? Math.max(1, Math.round(mi / 9 * 60)) : w[0] === 'drive' ? mins(km, 'car') : w[0] === 'walk' ? mins(km, 'walk') : w[0] === 'transit' ? mins(km, 'transit') : 0;
      return { id: w[0], icon: w[1], label: w[2], min: m, fare: q ? q[3] : w[0] === 'walk' || w[0] === 'bike' ? 'free' : '' }; }); }
  function goChosen(t, d, n) { var c = goAll(t)[d.date + '|' + SLOTS[n][0]]; if (!c) return null; var en = goEnds(d, n), w = goWays(en.a, en.b).filter(function (q) { return q.id === c[0]; })[0] || { id: '', icon: '🧭', label: 'Travel', min: 0, fare: '' };
    var m = c[1] || w.min; return { way: w, min: m, own: !!c[1], note: c[2], text: [w.label + (m ? ' ' + fmtMin(m) : ''), !c[1] && w.fare ? '(' + w.fare + ')' : ''].filter(Boolean).join(' ') }; }
  function goSelect(t, d, n) { var en = goEnds(d, n), c = goAll(t)[d.date + '|' + SLOTS[n][0]] || ['', 0, ''], est = en.a && en.b ? hop(en.a, en.b) : null;
    return '<select data-sp-goway="' + d.date + '|' + SLOTS[n][0] + '" aria-label="How you get from ' + X().esc(en.a ? en.a.name : 'the part of the day above') + ' to ' + X().esc(en.b ? en.b.name : 'the part of the day below') + '"><option value="">' + (est ? 'Rova\'s estimate: ' + X().esc(est.text) : 'Not chosen') + '</option>' +
      goWays(en.a, en.b).map(function (w) { return '<option value="' + w.id + '"' + (c[0] === w.id ? ' selected' : '') + '>' + w.icon + ' ' + w.label + (w.min ? ' · ' + fmtMin(w.min) : '') + (w.fare ? ' (' + w.fare + ')' : '') + '</option>'; }).join('') + '</select>'; }
  function goPanel(t, p) { var x = X(), e = x.esc, n = -1; SLOTS.forEach(function (s, k) { if (s[0] === goEdit) n = k; }); if (n < 1) { goEdit = ''; return ''; }
    var all = goAll(t);
    return '<section class="sp-pend sp-fill sp-gop" data-sp-gopanel aria-label="Edit travel"><div class="sp-fill-h"><b>Travel before ' + e(SLOTS[n][1]) + ' (' + ampm(SLOTS[n][2]) + ')</b><button type="button" class="btn small ghost" data-sp-goedit="">Close</button></div>' +
      '<p class="small">How you get from the spot above to the spot below, day by day. Times and fares are estimates; type your own minutes to replace one.</p>' +
      '<div class="sp-opts-wrap"><table class="sp-opts sp-got"><thead><tr><th scope="col">Day</th><th scope="col">From (above)</th><th scope="col">To (below)</th><th scope="col">Way</th><th scope="col">Minutes</th><th scope="col">Note</th></tr></thead><tbody>' +
      p.days.map(function (d, k) { var en = goEnds(d, n), key = d.date + '|' + SLOTS[n][0], c = all[key] || ['', 0, ''], up = '';
        for (var j = n - 1; j >= 0 && !up; j--) if (slotOpen(t, d.date, SLOTS[j][0])) up = SLOTS[j][0];
        var open = function (sid, label) { return sid && slotOpen(t, d.date, sid) ? '<button type="button" class="sp-plus" data-sp-slotadd="' + d.date + '|' + sid + '" aria-label="Open ' + e(label) + ', ' + e(x.fmtDate(d.date)) + '">Open</button> <span class="small">' + e(label) + '</span>' : '<span class="small">–</span>'; };
        return '<tr><td><b>Day ' + (k + 1) + '</b><br><span class="small">' + e(dayDate(d.date)) + '</span></td>' +
          '<td>' + (en.a ? typeOf(en.a).icon + ' ' + e(en.a.name) : open(up, up ? SLOT[up].label : '')) + '</td><td>' + (en.b ? typeOf(en.b).icon + ' ' + e(en.b.name) : open(SLOTS[n][0], SLOTS[n][1])) + '</td>' +
          '<td>' + goSelect(t, d, n) + '</td><td><input type="number" min="0" max="1440" step="1" inputmode="numeric" data-sp-gomin="' + key + '" value="' + (c[1] || '') + '" placeholder="est." aria-label="Your own minutes, day ' + (k + 1) + '"></td>' +
          '<td><input data-sp-gonote="' + key + '" maxlength="80" value="' + e(c[2]) + '" placeholder="Line, ticket, where to meet" aria-label="Note, day ' + (k + 1) + '"></td></tr>'; }).join('') + '</tbody></table></div></section>'; }
  // the travel row between two parts of the day: from the last spot before it to the first spot after it, that day; the
  // traveller's own choice when there is one, else the estimate
  function travelRow(t, p, n) { var e = X().esc, on = goEdit === SLOTS[n][0];
    return '<tr class="sp-cal-go' + (on ? ' on' : '') + '"><th scope="row" class="sp-cal-c"><span class="small">Travel</span> <button type="button" class="sp-go-e" data-sp-goedit="' + (on ? '' : SLOTS[n][0]) + '" aria-expanded="' + on + '" aria-label="Edit travel before ' + e(SLOTS[n][1]) + '">' + (on ? 'Close' : 'Edit') + '</button></th>' + p.days.map(function (d) {
      var en = goEnds(d, n), a = en.a, b = en.b, c = goChosen(t, d, n);
      if (c) return '<td><span class="sp-go chosen" title="' + (a && b ? 'From ' + e(a.name) + ' to ' + e(b.name) + ': your choice' : 'Your choice') + '"><span aria-hidden="true">' + c.way.icon + '</span> ' + e(c.text) + (c.note ? ' · ' + e(c.note) : '') + '</span></td>';
      var h = a && b ? hop(a, b) : null;
      return '<td>' + (h ? '<span class="sp-go' + (h.guess ? ' guess' : '') + '" title="From ' + e(a.name) + ' to ' + e(b.name) + (h.guess ? ' (add a map pin to each for a better estimate)' : ' (an estimate)') + '"><span aria-hidden="true">' + h.icon + '</span> ' + e(h.text) + '</span>' : '<span class="sp-go-none" aria-hidden="true">↓</span>') + '</td>'; }).join('') + '</tr>'; }
  // inside the fill window of a part of the day: how to get here from the spot above, and on to the next spot below
  function goStrip(t, p, k, s) { var d = p.days[k], e = X().esc, n = -1, m = -1; SLOTS.forEach(function (q, j) { if (q[0] === s) n = j; }); if (n < 0 || !d) return '';
    if (!d.slots[s].length) return '<p class="small sp-gos">Travel: choose an option below, then set how you get here and where you go on.</p>';
    for (var j = n + 1; j < SLOTS.length && m < 0; j++) if (d.slots[SLOTS[j][0]].length) m = j;
    var here = n > 0 && goEnds(d, n).a ? goEnds(d, n) : null, on = m > 0 ? goEnds(d, m) : null;
    if (!here && !on) return '<p class="small sp-gos">Travel: nothing else is on this day yet, so there is no way to choose.</p>';
    return '<div class="sp-gos" data-sp-gostrip><b class="small">Travel</b>' + (here ? '<label class="small">Getting here from ' + e(here.a.name) + ' ' + goSelect(t, d, n) + '</label>' : '') + (on ? '<label class="small">Going on to ' + e(on.b.name) + ' ' + goSelect(t, d, m) + '</label>' : '') + '</div>'; }
  function bookView(t) { var x = X(), e = x.esc, b = bookings(t);
    var hint = spotsOf(t).filter(function (i) { var s = suggestBooking(i); return i.plan !== 'idea' && !i.reserve && s && s.reserve; });
    return '<p class="small">Rova never books, pays or sends anything: each spot\'s own link does the booking. Mark it booked here and the plan knows.</p>' +
      (b.length ? '<div class="list">' + b.map(function (o) { var i = o.i;
        return '<div class="row sp-book' + (o.late ? ' late' : '') + '" data-sp-row="' + e(i.id) + '"><span class="ico">' + typeOf(i).icon + '</span><div><span class="title">' + e(i.name) + '</span><br><span class="meta">' +
          e([i.date ? x.fmtDate(i.date) + (i.slot && SLOT[i.slot] ? ', ' + SLOT[i.slot].label.toLowerCase() : '') : 'no day yet', o.by ? (o.open ? 'book by ' : 'booked; was due ') + x.fmtDate(o.by) : '', (suggestBooking(i) || {}).why].filter(Boolean).join(' · ')) + '</span></div>' +
          '<span class="acts"><select data-sp-reserve aria-label="Booking">' + RESERVE.map(function (r) { return '<option value="' + r[0] + '"' + ((i.reserve || '') === r[0] ? ' selected' : '') + '>' + r[1] + '</option>'; }).join('') + '</select>' +
          (i.url ? '<a class="btn small ghost" href="' + e(i.url) + '" target="_blank" rel="noopener noreferrer">Book on their site</a>' : '') +
          (o.open && o.by ? '<button type="button" class="btn small ghost" data-sp-remind>Remind me</button>' : '') + '</span></div>'; }).join('') + '</div>' : '<p class="empty">Nothing to book yet.</p>') +
      (hint.length ? '<h4>Worth booking</h4><div class="list">' + hint.map(function (i) { return '<div class="row" data-sp-row="' + e(i.id) + '"><span class="ico">' + typeOf(i).icon + '</span><div><span class="title">' + e(i.name) + '</span><br><span class="meta">' + e(suggestBooking(i).why) + '</span></div><span class="acts"><button type="button" class="btn small" data-sp-needs>Needs booking</button></span></div>'; }).join('') + '</div>' : ''); }
  function show(id) { var t = tripOf(id), r = ensure(); if (cur !== id) rowEdit = ''; cur = id;
    if (!t) { r.innerHTML = '<div class="empty">Open a trip in <a href="#app">the app</a> and choose Daily Itinerary.</div>'; return; }
    var p = plan(t); r.innerHTML = head(t, p) + '<div class="sp-view">' + (view === 'book' ? bookView(t) : view === 'votes' && TA.group && TA.group.votable(t) ? votesView(t) : daysView(t, p)) + '</div>'; }

  // ---- events --------------------------------------------------------------------------------------------------------
  function item(el) { var r = el.closest('[data-sp-row]'); if (!r) return null; var id = r.getAttribute('data-sp-row'); return X().db.items.filter(function (i) { return i.id === id; })[0] || null; }
  function done() { var x = X(); x.save(); x.render(); show(cur); }
  function onClick(ev) { var b = ev.target.closest('button, [data-sp]'); if (!b) return; var t = tripOf(cur); if (!t) return; var i = item(b), x = X();
    if (b.dataset.spView) { view = b.dataset.spView; return show(cur); }
    if (b.dataset.spGoedit != null) { goEdit = b.dataset.spGoedit; pending = null; return show(cur); }
    // a spot on the day calendar opens its part of the day: its options, its booking and its travel
    if (b.dataset.sp && b.closest('.sp-cal')) { var ci = x.db.items.filter(function (q) { return q.id === b.dataset.sp; })[0];
      if (ci && ci.date && SLOT[ci.slot || (typeOf(ci) || { slots: [''] }).slots[0]]) { var cs = ci.slot || typeOf(ci).slots[0]; pending = pending && pending.date === ci.date && pending.slot === cs ? null : { date: ci.date, slot: cs, type: '' }; return show(cur); } return; }
    if (b.dataset.spRowedit != null) { rowEdit = b.dataset.spRowedit; show(cur); var rf = wrap.querySelector('.sp-row-f [name="label"]'); if (rf) { rf.focus(); rf.select(); } return; }
    if (b.dataset.spRowreset) { var rv0 = rowsOf(t); delete rv0.n[b.dataset.spRowreset]; saveRows(t, rv0); rowEdit = ''; return show(cur); }
    if (b.dataset.spRowhide) { var rv1 = rowsOf(t), hid = b.dataset.spRowhide; if (spotsOf(t, true).some(function (q) { return q.slot === hid; })) return;
      rv1.a.forEach(function (a) { if (a[0] === hid) a[3] = 1; }); saveRows(t, rv1); rowEdit = ''; if (pending && pending.slot === hid) pending = null; return show(cur); }
    if (b.hasAttribute('data-sp-mich')) { keepDraft(); mich.on = !mich.on; return show(cur); }
    if (b.dataset.spMichmin) { keepDraft(); mich.min = +b.dataset.spMichmin || 1; return show(cur); }
    if (b.hasAttribute('data-sp-michgreen')) { keepDraft(); mich.green = !mich.green; return show(cur); }
    if (b.dataset.spMichadd != null) { var mr = michList(t)[+b.dataset.spMichadd], msel = b.parentNode.querySelector('[data-sp-michslot]'), mv = msel && msel.value ? msel.value.split('|') : null; if (!mr) return;
      var mi = addSpot(t, BY[mv ? mv[1] : 'dinner'], Object.assign(michSug(mr), { pick: !mv })); if (mi && mv) { mi.date = mv[0]; mi.slot = mv[1]; } return done(); }
    if (b.dataset.spOpen) { open[b.dataset.spOpen] = !(b.getAttribute('aria-expanded') === 'true'); return show(cur); }
    if (b.dataset.spSug) { var k = b.dataset.spSug.split(':'), ty = BY[k[0]], s = suggest(t, ty)[+k[1]]; if (s) { addSpot(t, ty, s); open[ty.id] = true; } return show(cur); }
    if (b.hasAttribute('data-sp-arrange')) { var n = arrange(t); show(cur); x.say && x.say('rova', n ? 'I put ' + n + ' spot' + (n > 1 ? 's' : '') + ' on your days.' : 'Every picked spot already has a day, or no free slot suits it.'); return; }
    if (b.dataset.spSlotadd) { var q = b.dataset.spSlotadd.split('|'); pending = pending && pending.date === q[0] && pending.slot === q[1] ? null : { date: q[0], slot: q[1], type: '' }; show(cur);
      var f0 = wrap.querySelector('.sp-pend [name="name"]'); if (f0) f0.focus(); return; }
    if (b.hasAttribute('data-sp-pclose')) { pending = null; return show(cur); }
    if (b.dataset.spPsug != null && pending) { var f1 = wrap.querySelector('[data-sp-addslot]'), ty1 = f1 && BY[f1.elements.namedItem('type').value], g1 = ty1 && fillSug(t, ty1, pending.date)[+b.dataset.spPsug];
      if (g1) { var n1 = addSpot(t, ty1, Object.assign({}, g1, { pick: false })); if (n1) { n1.date = pending.date; n1.slot = pending.slot; if (g1.hours) n1.hours = g1.hours; done(); } } return; }
    if (b.hasAttribute('data-sp-addpick')) { var f2 = b.closest('form'); if (f2 && f2.reportValidity()) addOption(t, f2, true); return; }
    if (b.hasAttribute('data-sp-copy')) { var txt = text(t); if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(function () {}); return; }
    if (!i) return;
    if (b.hasAttribute('data-sp-pick')) { delete i.plan; return done(); }
    if (b.hasAttribute('data-sp-choose')) { delete i.plan; return done(); }
    if (b.hasAttribute('data-sp-rbook') && i.plan !== 'idea') return rovaBook(t, i);   // only once the option is chosen (Logan 09:09Z)
    if (b.hasAttribute('data-sp-unpick')) { i.plan = 'idea'; return done(); }
    if (b.hasAttribute('data-sp-ask') && mine(i) && TA.group && TA.group.votable(t)) { i.voteAsk = true; return done(); }
    if (b.dataset.spVote != null && TA.group) { TA.group.vote(t.id, i.id, me(), +b.dataset.spVote); return show(cur); }
    if (b.hasAttribute('data-sp-archive')) { i.archived = true; return done(); }
    if (b.hasAttribute('data-sp-needs')) { i.reserve = 'needed'; return done(); }
    if (b.hasAttribute('data-sp-remind')) { var bk = bookings(t).filter(function (o) { return o.i.id === i.id; })[0]; if (bk && remind(t, i, bk.by)) done(); b.textContent = 'Reminder set'; b.disabled = true; } }
  function onChange(ev) { var el = ev.target; if (el.hasAttribute('data-sp-ptype') && pending) { pending.type = el.value; return show(cur); }
    var gk = el.getAttribute('data-sp-goway') || el.getAttribute('data-sp-gomin') || el.getAttribute('data-sp-gonote');
    if (gk) { var gt = tripOf(cur); if (!gt) return; var gc = goAll(gt)[gk] || ['', 0, ''];
      if (el.hasAttribute('data-sp-goway')) gc[0] = el.value; else if (el.hasAttribute('data-sp-gomin')) gc[1] = Math.max(0, Math.min(1440, Math.round(+el.value || 0))); else gc[2] = String(el.value || '').trim().slice(0, 80);
      keepDraft(); goSave(gt, gk, gc); return show(cur); } var i = item(el); if (!i) return;
    if (el.hasAttribute('data-sp-price')) { if (el.value) i.price = +el.value; else delete i.price; return done(); }
    if (el.hasAttribute('data-sp-day')) i.date = el.value; else if (el.hasAttribute('data-sp-slot')) i.slot = el.value;
    else if (el.hasAttribute('data-sp-reserve')) { i.reserve = el.value; if (el.value === 'needed' && !i.reserveBy && i.date) i.reserveBy = addDays(i.date, -((suggestBooking(i) || {}).days || 3)); } else return;
    if (i.date && !i.slot) i.slot = typeOf(i).slots[0]; done(); }
  // an option for the open slot (or, with choose, the slot's pick); it takes the map pin when one was tapped
  function addOption(t, f, choose) { var ty = BY[f.elements.namedItem('type').value]; if (!ty || !pending) return;
    var ni = addSpot(t, ty, { name: f.elements.namedItem('name').value, place: f.elements.namedItem('place').value, url: (f.elements.namedItem('url') || {}).value, pick: choose }); if (!ni) return;
    ni.date = pending.date; ni.slot = pending.slot; if (pending.pin) { ni.lat = pending.pin[0]; ni.lon = pending.pin[1]; } pending.pin = null; pending.draft = null; if (choose) pending = null; done(); }
  function onSubmit(ev) { var rf = ev.target.closest('[data-sp-rowform]');
    if (rf) { ev.preventDefault(); var rt = tripOf(cur); if (!rt) return; var rid = rf.getAttribute('data-sp-rowform'), rl = String(rf.elements.namedItem('label').value || '').trim().slice(0, 24), re = rf.elements.namedItem('time'), rtm = re ? re.value : '', rv = rowsOf(rt);
      if (!rl || (re && !/^([01]\d|2[0-3]):[0-5]\d$/.test(rtm))) return;
      if (rid === 'new') { if (rv.a.filter(function (a) { return !a[3]; }).length >= ROW_MAX) return; rv.a.push(['r' + X().uid().replace(/[^a-z0-9]/gi, '').toLowerCase().slice(-8), rl, rtm, 0]); }
      else if (BASE.some(function (q) { return q[0] === rid; })) { var b0 = BASE.filter(function (q) { return q[0] === rid; })[0]; if (rl === b0[1]) delete rv.n[rid]; else rv.n[rid] = rl; }
      else rv.a.forEach(function (a) { if (a[0] === rid) { a[1] = rl; a[2] = rtm; } });
      saveRows(rt, rv); rowEdit = ''; return show(cur); }
    var sf = ev.target.closest('[data-sp-addstay]');
    if (sf) { ev.preventDefault(); var st = tripOf(cur), x = X(), nm = String(sf.elements.namedItem('name').value || '').trim().slice(0, 80); if (!st || !pending || !nm) return;
      x.db.items.push({ id: x.uid(), tripId: st.id, category: 'hotel', name: nm, place: String(sf.elements.namedItem('place').value || '').slice(0, 120), date: pending.date,
        endDate: addDays(pending.date, Math.max(1, +sf.elements.namedItem('nights').value || 1)), cost: '', currency: st.currency || 'USD', rating: '', notes: '' });
      pending = null; return done(); }
    var pf = ev.target.closest('[data-sp-addslot]');
    if (pf) { ev.preventDefault(); var pt = tripOf(cur), pty = BY[pf.elements.namedItem('type').value]; if (!pt || !pty || !pending) return;
      addOption(pt, pf, false); return; }
    var vf = ev.target.closest('[data-sp-propose]');
    if (vf) { ev.preventDefault(); var vt = tripOf(cur), vty = BY[vf.elements.namedItem('type').value]; if (!vt || !vty) return;
      if (addSpot(vt, vty, { name: vf.elements.namedItem('name').value, place: vf.elements.namedItem('place').value, url: vf.elements.namedItem('url').value, voteAsk: true })) show(cur); return; }
    var f = ev.target.closest('[data-sp-add]'); if (!f) return; ev.preventDefault(); var t = tripOf(cur), ty = BY[f.dataset.spAdd]; if (!t || !ty) return;
    var g = function (n) { var el = f.elements.namedItem(n); return el ? (el.type === 'checkbox' ? el.checked : el.value) : ''; };
    if (addSpot(t, ty, { name: g('name'), place: g('place'), url: g('url'), voteAsk: g('voteAsk') })) { open[ty.id] = true; show(cur); } }
  // the day plan as text, to paste anywhere
  function text(t) { var x = X(), p = plan(t), out = [t.name + ': Daily Itinerary'];
    p.days.forEach(function (d, k) { out.push('', 'Day ' + (k + 1) + ', ' + x.fmtDate(d.date));
      var it = TA.plan && TA.plan.days ? TA.plan.days(t).filter(function (q) { return q.date === d.date; })[0] : null;
      if (it) it.events.filter(function (v) { return v.leg || v.kind === 'checkin' || v.kind === 'checkout' || (v.item && !typeOf(v.item)); }).forEach(function (v) { out.push('  ' + (v.time && v.kind !== 'checkin' && v.kind !== 'checkout' ? ampm(v.time) + '  ' : '') + TA.plan.evText(v)); });
      SLOTS.forEach(function (s) { d.slots[s[0]].forEach(function (i) { out.push('  ' + ampm(s[2]) + '  ' + i.name + (i.place ? ' (' + i.place + ')' : '') + (i.reserve === 'confirmed' ? ' [booked]' : i.reserve === 'needed' ? ' [book it]' : '')); }); }); });
    return out.join('\n'); }

  // ---- wiring: #plan/<id>, a "Plan the days" link on each open trip, Rova's answers ----------------------------------
  function fromHash() { var h = location.hash.match(/^#plan\/([^/?]+)/); if (h) { view = 'days'; pending = null; show(decodeURIComponent(h[1])); } }
  window.addEventListener('hashchange', fromHash);
  // the live Michelin guide arrived: the stars and the list on an open Daily Itinerary follow it
  window.addEventListener('ta:michelin', function () { var sec = document.getElementById('plan-days'); if (cur && sec && sec.classList.contains('active') && !pending) show(cur); });
  var det = document.getElementById('trip-detail');
  function addLink() { if (!det || det.hidden) return; var acts = det.querySelector('.detail-head .acts'), id = X().openTripId && X().openTripId();
    if (!acts || !id || acts.querySelector('.sp-open')) return; var a = document.createElement('a'); a.className = 'btn small sp-open'; a.href = '#plan/' + encodeURIComponent(id); a.textContent = 'Daily Itinerary';
    acts.insertBefore(a, acts.firstChild); }
  if (det && window.MutationObserver) new MutationObserver(addLink).observe(det, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  var prev = TA.onRender; TA.onRender = function () { if (prev) prev(); addLink(); if (cur && /^#plan\//.test(location.hash)) show(cur); };
  if (Array.isArray(TA.rovaHooks)) TA.rovaHooks.push(function (q) { var s = String(q || '').toLowerCase(), x = X();
    if (!/\b(plan my days?|day plan|what('?s| is) (on )?tomorrow|needs? (a )?book(ing)?|reservations?|what to book|spots?)\b/.test(s)) return null;
    var t = x.db.trips.filter(function (r) { return x.tripStatus(r) !== 'past'; }).sort(function (a, b) { return (a.start || '9') < (b.start || '9') ? -1 : 1; })[0];
    if (!t) return 'Add a trip with its dates, then open its Daily Itinerary and I will lay out each day.';
    var p = plan(t), bk = bookings(t).filter(function (b) { return b.open; });
    if (/book|reserv/.test(s)) return bk.length ? 'To book for ' + t.name + ': ' + bk.slice(0, 5).map(function (b) { return b.i.name + (b.by ? ' (by ' + x.fmtDate(b.by) + ')' : ''); }).join('; ') + '. I never book: use each spot\'s own link.' : 'Nothing on ' + t.name + ' needs booking yet.';
    var d = /tomorrow/.test(s) ? p.days.filter(function (q) { return q.date === addDays(x.today(), 1); })[0] : p.days.filter(function (q) { return q.date >= x.today(); })[0] || p.days[0];
    if (!d) return 'Give ' + t.name + ' its dates and I will lay out each day.';
    var lines = []; SLOTS.forEach(function (sl) { d.slots[sl[0]].forEach(function (i) { lines.push(ampm(sl[2]) + ' ' + i.name); }); });
    var gaps = p.flags.filter(function (f) { return f.date === d.date && f.kind === 'gap'; }).map(function (f) { return f.slot; });
    return x.fmtDate(d.date) + ' on ' + t.name + ': ' + (lines.length ? lines.join(', ') : 'nothing planned yet') + (gaps.length ? '. Still open: ' + gaps.join(', ') + '.' : '.') + ' Open the Daily Itinerary for the rest.'; });
  TA.spots = { TYPES: TYPES, SLOTS: SLOTS, ampm: ampm, hop: hop, typeOf: typeOf, plan: plan, arrange: arrange, bookings: bookings, suggest: suggest, suggestBooking: suggestBooking, add: addSpot, text: text, show: show };
  ensure(); fromHash();
  if (/^#plan\//.test(location.hash)) window.dispatchEvent(new HashChangeEvent('hashchange'));   // the page exists now: let the router show it
  // planner.js (TA.plan: journeys, stays, where each night is) loads after this file: draw again once every script has run,
  // so a reload or a pasted #plan/<trip> link shows the Stays row and the "in <city>" lines too
  window.addEventListener('ta:weather', function () { if (cur && /^#plan\//.test(location.hash) && view === 'days') show(cur); });
  function late() { if (cur && /^#plan\//.test(location.hash)) show(cur); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', late); else setTimeout(late, 0);
})();
