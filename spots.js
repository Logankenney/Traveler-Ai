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
  function plan(t) { var x = X(), ds = days(t), picked = spotsOf(t).filter(function (i) { return i.plan !== 'idea'; }), out = { days: [], loose: [], flags: [] };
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

  // ---- the page ----------------------------------------------------------------------------------------------------------
  var view = 'days', open = {}, cur = '', pending = null;
  function ensure() { if (wrap) return wrap; var main = document.querySelector('main') || document.body, sec = document.getElementById('plan-days');
    if (!sec) { sec = document.createElement('section'); sec.id = 'plan-days'; sec.className = 'page trip-page spots-page'; sec.setAttribute('aria-labelledby', 'sp-h');
      sec.innerHTML = '<div class="wrap-wide"><div id="spots-root"></div></div>'; var trip = document.getElementById('trip'); main.insertBefore(sec, trip ? trip.nextSibling : null); }
    wrap = sec.querySelector('#spots-root'); wrap.addEventListener('click', onClick); wrap.addEventListener('change', onChange); wrap.addEventListener('submit', onSubmit); return wrap; }
  function chip(i, t) { var x = X(), e = x.esc, ty = typeOf(i), n = votesOn(t, i);
    return '<span class="sp-chip' + (i.plan === 'idea' ? ' idea' : '') + '" data-sp="' + e(i.id) + '">' + ty.icon + ' ' + e(i.name) + (i.reserve === 'confirmed' ? ' <span class="sp-ok" title="Booked">✓</span>' : i.reserve === 'needed' ? ' <span class="sp-warn" title="Needs booking">!</span>' : '') + (n ? ' <span class="small">👍' + n.up + '</span>' : '') + '</span>'; }
  // Logan 2026-12-07 04:35Z: "By category" and the Arrange my days button removed; "default always show chronilogically": the page always opens on Day by day
  function head(t, p) { var x = X(), e = x.esc, all = spotsOf(t), ideas = all.filter(function (i) { return i.plan === 'idea'; }).length, bk = bookings(t).filter(function (b) { return b.open; }).length, nv = all.filter(function (i) { return i.voteAsk; }).length;
    var st = x.tripStatus(t), gaps = p.flags.filter(function (f) { return f.kind === 'gap'; }).length;
    return '<div class="tb-head"><div><h2 id="sp-h">' + e(t.name) + ': Daily Itinerary</h2><p class="small">' + e([x.tripRoute(t).join(' → '), t.start ? x.fmtDate(t.start) + (t.end ? ' to ' + x.fmtDate(t.end) : '') : 'dates not set'].filter(Boolean).join(' · ')) +
      (st === 'upcoming' && t.start ? ' · in ' + x.daysBetween(x.today(), t.start) + ' days' : '') + '</p></div><div class="tb-acts"><a class="btn small ghost" href="#trip/' + encodeURIComponent(t.id) + '">Trip breakdown</a><button class="btn small ghost" data-sp-copy>Copy day plan</button></div></div>' +
      '<div class="sp-stats"><div><b>' + (all.length - ideas) + '</b><span>picked</span></div><div><b>' + ideas + '</b><span>ideas</span></div><div><b>' + bk + '</b><span>to book</span></div><div><b>' + gaps + '</b><span>meals open</span></div></div>' +
      '<div class="sp-views" role="tablist">' + [['days', 'Day by day'], ['book', 'Bookings' + (bk ? ' (' + bk + ')' : '')]].concat(TA.group && TA.group.votable(t) ? [['votes', 'Votes' + (nv ? ' (' + nv + ')' : '')]] : []).map(function (v) {
        return '<button type="button" role="tab" class="btn small' + (view === v[0] ? '' : ' ghost') + '" aria-selected="' + (view === v[0]) + '" data-sp-view="' + v[0] + '">' + e(v[1]) + '</button>'; }).join('') + '</div>'; }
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
  function slotTypes(s) { return TYPES.filter(function (y) { return y.slots.indexOf(s) >= 0; }); }
  function addPanel(t, p) { var x = X(), e = x.esc; if (!pending) return '';
    var k = p.days.map(function (d) { return d.date; }).indexOf(pending.date); if (k < 0) { pending = null; return ''; }
    if (pending.slot === 'stay') { var left = Math.max(1, p.days.length - 1 - k);
      return '<form class="sp-pend" data-sp-addstay><b>Day ' + (k + 1) + ' · ' + e(x.fmtDate(pending.date)) + ' · Stay from this night</b>' +
        '<input name="name" placeholder="Hotel, rental or friend\'s place" maxlength="80" required aria-label="Stay name"><input name="place" placeholder="Place (optional)" maxlength="120" aria-label="Place">' +
        '<label class="small">Nights <select name="nights" aria-label="Nights">' + Array.apply(null, Array(Math.min(left, 30))).map(function (_, n) { return '<option value="' + (n + 1) + '"' + (n + 1 === left ? ' selected' : '') + '>' + (n + 1) + '</option>'; }).join('') + '</select></label>' +
        '<button class="btn small">Add stay</button><button type="button" class="btn small ghost" data-sp-pclose>Cancel</button></form>'; }
    var tys = slotTypes(pending.slot), ty = BY[pending.type] && tys.indexOf(BY[pending.type]) >= 0 ? BY[pending.type] : tys[0], sug = suggest(t, ty);
    return '<form class="sp-pend" data-sp-addslot><b>Day ' + (k + 1) + ' · ' + e(x.fmtDate(pending.date)) + ' · ' + e(SLOT[pending.slot].label) + ' (' + ampm(SLOT[pending.slot].time) + ')</b>' +
      '<select name="type" data-sp-ptype aria-label="Kind of spot">' + tys.map(function (y) { return '<option value="' + y.id + '"' + (y === ty ? ' selected' : '') + '>' + y.icon + ' ' + e(y.label) + '</option>'; }).join('') + '</select>' +
      '<input name="name" placeholder="Name" maxlength="80" required aria-label="Name"><input name="place" placeholder="Place (optional)" maxlength="120" aria-label="Place">' +
      '<button class="btn small">Add</button><button type="button" class="btn small ghost" data-sp-pclose>Cancel</button>' +
      (sug.length ? '<div class="sp-sug"><span class="small">Rova suggests:</span> ' + sug.map(function (g, n) { return '<button type="button" class="pill" data-sp-psug="' + n + '" title="' + e(g.why || '') + '">' + e(g.name) + '</button>'; }).join(' ') + '</div>' : '') + '</form>'; }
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
    var fl = {}; p.flags.forEach(function (f) { (fl[f.date] = fl[f.date] || []).push(f); });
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
      (p.loose.length ? '<p class="small">Not on a day yet: ' + p.loose.map(function (i) { return chip(i, t); }).join(' ') + '</p>' : '') + addPanel(t, p) +
      '<div class="sp-cal-wrap"><table class="sp-cal"><thead><tr><th scope="col" class="sp-cal-c">Part of the day<br><span class="small sp-tz">local time' + tzOf(t) + '</span></th>' + p.days.map(function (d, k) { var tr = d.travel;
        return '<th scope="col"><span class="sp-cal-d">Day ' + (k + 1) + '</span>' + wx(t, d.date, itin[d.date] && itin[d.date].where) + '<br>' + e(dayDate(d.date)) + (itin[d.date] && itin[d.date].where ? '<br><span class="small">in ' + e(itin[d.date].where) + '</span>' : '') + (tr.landAt ? '<br><span class="pill">lands ' + e(ampm(tr.landAt)) + '</span>' : '') + (tr.leaveAt ? '<br><span class="pill">leaves ' + e(ampm(tr.leaveAt)) + '</span>' : '') + '</th>'; }).join('') + '</tr></thead><tbody>' +
      // "Stays" (Logan 07:15Z: "Change the journeys and stays label to just stays and add the feature to open and add there as
      // well"): the day's check-ins, check-outs and journeys, and "Open" on a night with no stay yet (Logan 07:23Z: "change the open + add button to just open")
      '<tr class="sp-cal-it sp-cal-stay"><th scope="row" class="sp-cal-c"><span class="sp-l">Stays</span></th>' + p.days.map(function (d, k) { var it = itin[d.date], night = k < p.days.length - 1, on = pending && pending.date === d.date && pending.slot === 'stay';
        return '<td class="' + (night && !(it && it.stay) ? 'open' : '') + (on ? ' on' : '') + '">' + (it && it.events.length ? it.events.map(function (v) { return '<div class="sp-ev">' + (v.time && v.kind !== 'checkin' && v.kind !== 'checkout' ? '<span class="sp-t">' + e(ampm(v.time)) + '</span> ' : '') + '<span aria-hidden="true">' + P.evIcon(v) + '</span> ' + e(P.evText(v)) + '</div>'; }).join('') : '') +
          (night && !(it && it.stay) ? '<button type="button" class="sp-plus" data-sp-slotadd="' + d.date + '|stay" aria-label="Add a stay, ' + e(x.fmtDate(d.date)) + '">Open</button>' : '') + '</td>'; }).join('') + '</tr>' +
      SLOTS.map(function (s, n) { return (n ? travelRow(t, p, n) : '') + '<tr><th scope="row" class="sp-cal-c"><span class="sp-l">' + s[1] + '</span> <span class="sp-t">' + ampm(s[2]) + '</span></th>' + p.days.map(function (d) {
          var list = d.slots[s[0]], ok = slotOpen(t, d.date, s[0]), on = pending && pending.date === d.date && pending.slot === s[0], room = ok && list.length < SLOT[s[0]].cap;
          return '<td class="' + (list.length ? 'full' : ok ? 'open' : 'shut') + (on ? ' on' : '') + '">' + list.map(function (i) { return chip(i, t); }).join(' ') +
            (room ? '<button type="button" class="sp-plus" data-sp-slotadd="' + d.date + '|' + s[0] + '" aria-label="Add to ' + e(s[1]) + ', ' + e(x.fmtDate(d.date)) + '">' + (list.length ? '+' : 'Open') + '</button>' : '') +
            (!ok && !list.length ? '<span class="small">' + (s[0] === 'late' && d.travel.earlyNext ? 'early start tomorrow' : 'travelling') + '</span>' : '') + '</td>'; }).join('') + '</tr>'; }).join('') +
      '<tr class="sp-cal-it"><th scope="row" class="sp-cal-c"><span class="sp-l">Night</span></th>' + p.days.map(function (d, k) { var it = itin[d.date];
        return '<td>' + (it && it.stay && k < p.days.length - 1 ? '🛏 ' + e(it.stay.name) : '') + '</td>'; }).join('') + '</tr>' +
      '</tbody></table></div>' + (TA.weather ? '<p class="small sp-wx-note">' + 'Times are local to each day\'s city. Weather: the forecast up to 15 days ahead, further out the usual weather for the date (the last 3 years), for each day\'s city. Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo.com</a>.' + '</p>' : '') +
      (p.flags.length ? '<ul class="sp-flags">' + p.days.map(function (d, k) { return (fl[d.date] || []).map(function (f) { return '<li class="' + f.kind + '">Day ' + (k + 1) + ': ' + e(f.text) + '</li>'; }).join(''); }).join('') + '</ul>' : ''); }
  // the travel row between two parts of the day: from the last spot before it to the first spot after it, that day
  function tzOf(t) { var W = TA.weather, pl = W && W.tz && X().place(t.destination), z = pl ? W.tz(pl[1], pl[2]) : ''; return z ? ' (' + X().esc(z) + ')' : ''; }
  function travelRow(t, p, n) { var e = X().esc;
    return '<tr class="sp-cal-go"><th scope="row" class="sp-cal-c"><span class="small">Travel</span></th>' + p.days.map(function (d) {
      var a = null, b = d.slots[SLOTS[n][0]][0]; for (var j = n - 1; j >= 0 && !a; j--) { var l = d.slots[SLOTS[j][0]]; if (l.length) a = l[l.length - 1]; }
      var h = a && b ? hop(a, b) : null;
      return '<td>' + (h ? '<span class="sp-go' + (h.guess ? ' guess' : '') + '" title="From ' + e(a.name) + ' to ' + e(b.name) + (h.guess ? ' (add a map pin to each for a better estimate)' : ' (an estimate)') + '"><span aria-hidden="true">' + h.icon + '</span> ' + e(h.text) + '</span>' : '<span class="sp-go-none" aria-hidden="true">↓</span>') + '</td>'; }).join('') + '</tr>'; }
  function bookView(t) { var x = X(), e = x.esc, b = bookings(t);
    var hint = spotsOf(t).filter(function (i) { var s = suggestBooking(i); return i.plan !== 'idea' && !i.reserve && s && s.reserve; });
    return '<p class="small">Rova never books, pays or sends anything: each spot\'s own link does the booking. Mark it booked here and the plan knows.</p>' +
      (b.length ? '<div class="list">' + b.map(function (o) { var i = o.i;
        return '<div class="row sp-book' + (o.late ? ' late' : '') + '" data-sp-row="' + e(i.id) + '"><span class="ico">' + typeOf(i).icon + '</span><div><span class="title">' + e(i.name) + '</span><br><span class="meta">' +
          e([i.date ? x.fmtDate(i.date) + (i.slot ? ', ' + SLOT[i.slot].label.toLowerCase() : '') : 'no day yet', o.by ? (o.open ? 'book by ' : 'booked; was due ') + x.fmtDate(o.by) : '', (suggestBooking(i) || {}).why].filter(Boolean).join(' · ')) + '</span></div>' +
          '<span class="acts"><select data-sp-reserve aria-label="Booking">' + RESERVE.map(function (r) { return '<option value="' + r[0] + '"' + ((i.reserve || '') === r[0] ? ' selected' : '') + '>' + r[1] + '</option>'; }).join('') + '</select>' +
          (i.url ? '<a class="btn small ghost" href="' + e(i.url) + '" target="_blank" rel="noopener noreferrer">Book on their site</a>' : '') +
          (o.open && o.by ? '<button type="button" class="btn small ghost" data-sp-remind>Remind me</button>' : '') + '</span></div>'; }).join('') + '</div>' : '<p class="empty">Nothing to book yet.</p>') +
      (hint.length ? '<h4>Worth booking</h4><div class="list">' + hint.map(function (i) { return '<div class="row" data-sp-row="' + e(i.id) + '"><span class="ico">' + typeOf(i).icon + '</span><div><span class="title">' + e(i.name) + '</span><br><span class="meta">' + e(suggestBooking(i).why) + '</span></div><span class="acts"><button type="button" class="btn small" data-sp-needs>Needs booking</button></span></div>'; }).join('') + '</div>' : ''); }
  function show(id) { var t = tripOf(id), r = ensure(); cur = id;
    if (!t) { r.innerHTML = '<div class="empty">Open a trip in <a href="#app">the app</a> and choose Daily Itinerary.</div>'; return; }
    var p = plan(t); r.innerHTML = head(t, p) + '<div class="sp-view">' + (view === 'book' ? bookView(t) : view === 'votes' && TA.group && TA.group.votable(t) ? votesView(t) : daysView(t, p)) + '</div>'; }

  // ---- events --------------------------------------------------------------------------------------------------------
  function item(el) { var r = el.closest('[data-sp-row]'); if (!r) return null; var id = r.getAttribute('data-sp-row'); return X().db.items.filter(function (i) { return i.id === id; })[0] || null; }
  function done() { var x = X(); x.save(); x.render(); show(cur); }
  function onClick(ev) { var b = ev.target.closest('button, [data-sp]'); if (!b) return; var t = tripOf(cur); if (!t) return; var i = item(b), x = X();
    if (b.dataset.spView) { view = b.dataset.spView; return show(cur); }
    if (b.dataset.spOpen) { open[b.dataset.spOpen] = !(b.getAttribute('aria-expanded') === 'true'); return show(cur); }
    if (b.dataset.spSug) { var k = b.dataset.spSug.split(':'), ty = BY[k[0]], s = suggest(t, ty)[+k[1]]; if (s) { addSpot(t, ty, s); open[ty.id] = true; } return show(cur); }
    if (b.hasAttribute('data-sp-arrange')) { var n = arrange(t); show(cur); x.say && x.say('rova', n ? 'I put ' + n + ' spot' + (n > 1 ? 's' : '') + ' on your days.' : 'Every picked spot already has a day, or no free slot suits it.'); return; }
    if (b.dataset.spSlotadd) { var q = b.dataset.spSlotadd.split('|'); pending = pending && pending.date === q[0] && pending.slot === q[1] ? null : { date: q[0], slot: q[1], type: '' }; show(cur);
      var f0 = wrap.querySelector('.sp-pend [name="name"]'); if (f0) f0.focus(); return; }
    if (b.hasAttribute('data-sp-pclose')) { pending = null; return show(cur); }
    if (b.dataset.spPsug != null && pending) { var f1 = b.closest('form'), ty1 = BY[f1.elements.namedItem('type').value], g1 = suggest(t, ty1)[+b.dataset.spPsug];
      if (g1) { var n1 = addSpot(t, ty1, Object.assign({}, g1, { pick: true })); if (n1) { n1.date = pending.date; n1.slot = pending.slot; pending = null; done(); } } return; }
    if (b.hasAttribute('data-sp-copy')) { var txt = text(t); if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(function () {}); return; }
    if (!i) return;
    if (b.hasAttribute('data-sp-pick')) { delete i.plan; return done(); }
    if (b.hasAttribute('data-sp-unpick')) { i.plan = 'idea'; return done(); }
    if (b.hasAttribute('data-sp-ask') && mine(i) && TA.group && TA.group.votable(t)) { i.voteAsk = true; return done(); }
    if (b.dataset.spVote != null && TA.group) { TA.group.vote(t.id, i.id, me(), +b.dataset.spVote); return show(cur); }
    if (b.hasAttribute('data-sp-archive')) { i.archived = true; return done(); }
    if (b.hasAttribute('data-sp-needs')) { i.reserve = 'needed'; return done(); }
    if (b.hasAttribute('data-sp-remind')) { var bk = bookings(t).filter(function (o) { return o.i.id === i.id; })[0]; if (bk && remind(t, i, bk.by)) done(); b.textContent = 'Reminder set'; b.disabled = true; } }
  function onChange(ev) { var el = ev.target; if (el.hasAttribute('data-sp-ptype') && pending) { pending.type = el.value; return show(cur); } var i = item(el); if (!i) return;
    if (el.hasAttribute('data-sp-day')) i.date = el.value; else if (el.hasAttribute('data-sp-slot')) i.slot = el.value;
    else if (el.hasAttribute('data-sp-reserve')) { i.reserve = el.value; if (el.value === 'needed' && !i.reserveBy && i.date) i.reserveBy = addDays(i.date, -((suggestBooking(i) || {}).days || 3)); } else return;
    if (i.date && !i.slot) i.slot = typeOf(i).slots[0]; done(); }
  function onSubmit(ev) { var sf = ev.target.closest('[data-sp-addstay]');
    if (sf) { ev.preventDefault(); var st = tripOf(cur), x = X(), nm = String(sf.elements.namedItem('name').value || '').trim().slice(0, 80); if (!st || !pending || !nm) return;
      x.db.items.push({ id: x.uid(), tripId: st.id, category: 'hotel', name: nm, place: String(sf.elements.namedItem('place').value || '').slice(0, 120), date: pending.date,
        endDate: addDays(pending.date, Math.max(1, +sf.elements.namedItem('nights').value || 1)), cost: '', currency: st.currency || 'USD', rating: '', notes: '' });
      pending = null; return done(); }
    var pf = ev.target.closest('[data-sp-addslot]');
    if (pf) { ev.preventDefault(); var pt = tripOf(cur), pty = BY[pf.elements.namedItem('type').value]; if (!pt || !pty || !pending) return;
      var ni = addSpot(pt, pty, { name: pf.elements.namedItem('name').value, place: pf.elements.namedItem('place').value, pick: true }); if (ni) { ni.date = pending.date; ni.slot = pending.slot; pending = null; done(); } return; }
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
