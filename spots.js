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
  var view = 'cats', open = {}, cur = '';
  function ensure() { if (wrap) return wrap; var main = document.querySelector('main') || document.body, sec = document.getElementById('plan-days');
    if (!sec) { sec = document.createElement('section'); sec.id = 'plan-days'; sec.className = 'page trip-page spots-page'; sec.setAttribute('aria-labelledby', 'sp-h');
      sec.innerHTML = '<div class="wrap-wide"><div id="spots-root"></div></div>'; var trip = document.getElementById('trip'); main.insertBefore(sec, trip ? trip.nextSibling : null); }
    wrap = sec.querySelector('#spots-root'); wrap.addEventListener('click', onClick); wrap.addEventListener('change', onChange); wrap.addEventListener('submit', onSubmit); return wrap; }
  function chip(i, t) { var x = X(), e = x.esc, ty = typeOf(i), n = votesOn(t, i);
    return '<span class="sp-chip' + (i.plan === 'idea' ? ' idea' : '') + '" data-sp="' + e(i.id) + '">' + ty.icon + ' ' + e(i.name) + (i.reserve === 'confirmed' ? ' <span class="sp-ok" title="Booked">✓</span>' : i.reserve === 'needed' ? ' <span class="sp-warn" title="Needs booking">!</span>' : '') + (n ? ' <span class="small">👍' + n.up + '</span>' : '') + '</span>'; }
  function head(t, p) { var x = X(), e = x.esc, all = spotsOf(t), ideas = all.filter(function (i) { return i.plan === 'idea'; }).length, bk = bookings(t).filter(function (b) { return b.open; }).length;
    var st = x.tripStatus(t), gaps = p.flags.filter(function (f) { return f.kind === 'gap'; }).length;
    return '<div class="tb-head"><div><h2 id="sp-h">' + e(t.name) + ': plan the days</h2><p class="small">' + e([x.tripRoute(t).join(' → '), t.start ? x.fmtDate(t.start) + (t.end ? ' to ' + x.fmtDate(t.end) : '') : 'dates not set'].filter(Boolean).join(' · ')) +
      (st === 'upcoming' && t.start ? ' · in ' + x.daysBetween(x.today(), t.start) + ' days' : '') + '</p></div><div class="tb-acts"><a class="btn small ghost" href="#trip/' + encodeURIComponent(t.id) + '">Trip breakdown</a><button class="btn small ghost" data-sp-copy>Copy day plan</button></div></div>' +
      '<div class="sp-stats"><div><b>' + (all.length - ideas) + '</b><span>picked</span></div><div><b>' + ideas + '</b><span>ideas</span></div><div><b>' + bk + '</b><span>to book</span></div><div><b>' + gaps + '</b><span>meals open</span></div></div>' +
      '<div class="sp-views" role="tablist">' + [['cats', 'By category'], ['days', 'Day by day'], ['book', 'Bookings' + (bk ? ' (' + bk + ')' : '')]].map(function (v) {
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
  function daysView(t, p) { var x = X(), e = x.esc;
    if (!p.days.length) return '<p class="empty">Give the trip its dates and the days show here, each with its breakfast, sights, lunch, dinner and night.</p>';
    var fl = {}; p.flags.forEach(function (f) { (fl[f.date] = fl[f.date] || []).push(f); });
    return '<div class="sp-arr"><button type="button" class="btn" data-sp-arrange>Arrange my days</button><span class="small">Puts each picked spot with no day in a free slot that suits it, the lightest day first, nothing late before an early journey.</span></div>' +
      (p.loose.length ? '<p class="small">Not on a day yet: ' + p.loose.map(function (i) { return chip(i, t); }).join(' ') + '</p>' : '') +
      '<ol class="sp-days">' + p.days.map(function (d, k) { var tr = d.travel;
        return '<li class="sp-day"><h4>Day ' + (k + 1) + ' · ' + e(x.fmtDate(d.date)) + (tr.landAt ? ' <span class="pill">lands ' + e(tr.landAt) + '</span>' : '') + (tr.leaveAt ? ' <span class="pill">leaves ' + e(tr.leaveAt) + '</span>' : '') + '</h4>' +
          '<div class="sp-slots">' + SLOTS.map(function (s) { var list = d.slots[s[0]], openSlot = slotOpen(t, d.date, s[0]);
            return '<div class="sp-slot' + (list.length ? '' : ' none') + (openSlot ? '' : ' shut') + '"><span class="sp-t">' + s[2] + '</span><span class="sp-l">' + s[1] + '</span><span class="sp-s">' +
              (list.length ? list.map(function (i) { return chip(i, t); }).join(' ') : openSlot ? '' : '<span class="small">' + (s[0] === 'late' && d.travel.earlyNext ? 'early start tomorrow' : 'travelling') + '</span>') + '</span></div>'; }).join('') + '</div>' +
          ((fl[d.date] || []).length ? '<ul class="sp-flags">' + fl[d.date].map(function (f) { return '<li class="' + f.kind + '">' + e(f.text) + '</li>'; }).join('') + '</ul>' : '') + '</li>'; }).join('') + '</ol>'; }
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
    if (!t) { r.innerHTML = '<div class="empty">Open a trip in <a href="#app">the app</a> and choose Plan the days.</div>'; return; }
    var p = plan(t); r.innerHTML = head(t, p) + '<div class="sp-view">' + (view === 'days' ? daysView(t, p) : view === 'book' ? bookView(t) : cats(t, p)) + '</div>'; }

  // ---- events --------------------------------------------------------------------------------------------------------
  function item(el) { var r = el.closest('[data-sp-row]'); if (!r) return null; var id = r.getAttribute('data-sp-row'); return X().db.items.filter(function (i) { return i.id === id; })[0] || null; }
  function done() { var x = X(); x.save(); x.render(); show(cur); }
  function onClick(ev) { var b = ev.target.closest('button, [data-sp]'); if (!b) return; var t = tripOf(cur); if (!t) return; var i = item(b), x = X();
    if (b.dataset.spView) { view = b.dataset.spView; return show(cur); }
    if (b.dataset.spOpen) { open[b.dataset.spOpen] = !(b.getAttribute('aria-expanded') === 'true'); return show(cur); }
    if (b.dataset.spSug) { var k = b.dataset.spSug.split(':'), ty = BY[k[0]], s = suggest(t, ty)[+k[1]]; if (s) { addSpot(t, ty, s); open[ty.id] = true; } return show(cur); }
    if (b.hasAttribute('data-sp-arrange')) { var n = arrange(t); show(cur); x.say && x.say('rova', n ? 'I put ' + n + ' spot' + (n > 1 ? 's' : '') + ' on your days.' : 'Every picked spot already has a day, or no free slot suits it.'); return; }
    if (b.hasAttribute('data-sp-copy')) { var txt = text(t); if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(function () {}); return; }
    if (!i) return;
    if (b.hasAttribute('data-sp-pick')) { delete i.plan; return done(); }
    if (b.hasAttribute('data-sp-unpick')) { i.plan = 'idea'; return done(); }
    if (b.hasAttribute('data-sp-ask') && mine(i) && TA.group && TA.group.votable(t)) { i.voteAsk = true; return done(); }
    if (b.dataset.spVote != null && TA.group) { TA.group.vote(t.id, i.id, me(), +b.dataset.spVote); return show(cur); }
    if (b.hasAttribute('data-sp-archive')) { i.archived = true; return done(); }
    if (b.hasAttribute('data-sp-needs')) { i.reserve = 'needed'; return done(); }
    if (b.hasAttribute('data-sp-remind')) { var bk = bookings(t).filter(function (o) { return o.i.id === i.id; })[0]; if (bk && remind(t, i, bk.by)) done(); b.textContent = 'Reminder set'; b.disabled = true; } }
  function onChange(ev) { var el = ev.target, i = item(el); if (!i) return;
    if (el.hasAttribute('data-sp-day')) i.date = el.value; else if (el.hasAttribute('data-sp-slot')) i.slot = el.value;
    else if (el.hasAttribute('data-sp-reserve')) { i.reserve = el.value; if (el.value === 'needed' && !i.reserveBy && i.date) i.reserveBy = addDays(i.date, -((suggestBooking(i) || {}).days || 3)); } else return;
    if (i.date && !i.slot) i.slot = typeOf(i).slots[0]; done(); }
  function onSubmit(ev) { var f = ev.target.closest('[data-sp-add]'); if (!f) return; ev.preventDefault(); var t = tripOf(cur), ty = BY[f.dataset.spAdd]; if (!t || !ty) return;
    var g = function (n) { var el = f.elements.namedItem(n); return el ? (el.type === 'checkbox' ? el.checked : el.value) : ''; };
    if (addSpot(t, ty, { name: g('name'), place: g('place'), url: g('url'), voteAsk: g('voteAsk') })) { open[ty.id] = true; show(cur); } }
  // the day plan as text, to paste anywhere
  function text(t) { var x = X(), p = plan(t), out = [t.name + ': the days'];
    p.days.forEach(function (d, k) { out.push('', 'Day ' + (k + 1) + ', ' + x.fmtDate(d.date));
      SLOTS.forEach(function (s) { d.slots[s[0]].forEach(function (i) { out.push('  ' + s[2] + '  ' + i.name + (i.place ? ' (' + i.place + ')' : '') + (i.reserve === 'confirmed' ? ' [booked]' : i.reserve === 'needed' ? ' [book it]' : '')); }); }); });
    return out.join('\n'); }

  // ---- wiring: #plan/<id>, a "Plan the days" link on each open trip, Rova's answers ----------------------------------
  function fromHash() { var h = location.hash.match(/^#plan\/([^/?]+)/); if (h) show(decodeURIComponent(h[1])); }
  window.addEventListener('hashchange', fromHash);
  var det = document.getElementById('trip-detail');
  function addLink() { if (!det || det.hidden) return; var acts = det.querySelector('.detail-head .acts'), id = X().openTripId && X().openTripId();
    if (!acts || !id || acts.querySelector('.sp-open')) return; var a = document.createElement('a'); a.className = 'btn small sp-open'; a.href = '#plan/' + encodeURIComponent(id); a.textContent = 'Plan the days';
    acts.insertBefore(a, acts.firstChild); }
  if (det && window.MutationObserver) new MutationObserver(addLink).observe(det, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  var prev = TA.onRender; TA.onRender = function () { if (prev) prev(); addLink(); if (cur && /^#plan\//.test(location.hash)) show(cur); };
  if (Array.isArray(TA.rovaHooks)) TA.rovaHooks.push(function (q) { var s = String(q || '').toLowerCase(), x = X();
    if (!/\b(plan my days?|day plan|what('?s| is) (on )?tomorrow|needs? (a )?book(ing)?|reservations?|what to book|spots?)\b/.test(s)) return null;
    var t = x.db.trips.filter(function (r) { return x.tripStatus(r) !== 'past'; }).sort(function (a, b) { return (a.start || '9') < (b.start || '9') ? -1 : 1; })[0];
    if (!t) return 'Add a trip with its dates, then open Plan the days on it and I will lay out each day.';
    var p = plan(t), bk = bookings(t).filter(function (b) { return b.open; });
    if (/book|reserv/.test(s)) return bk.length ? 'To book for ' + t.name + ': ' + bk.slice(0, 5).map(function (b) { return b.i.name + (b.by ? ' (by ' + x.fmtDate(b.by) + ')' : ''); }).join('; ') + '. I never book: use each spot\'s own link.' : 'Nothing on ' + t.name + ' needs booking yet.';
    var d = /tomorrow/.test(s) ? p.days.filter(function (q) { return q.date === addDays(x.today(), 1); })[0] : p.days.filter(function (q) { return q.date >= x.today(); })[0] || p.days[0];
    if (!d) return 'Give ' + t.name + ' its dates and I will lay out each day.';
    var lines = []; SLOTS.forEach(function (sl) { d.slots[sl[0]].forEach(function (i) { lines.push(sl[2] + ' ' + i.name); }); });
    var gaps = p.flags.filter(function (f) { return f.date === d.date && f.kind === 'gap'; }).map(function (f) { return f.slot; });
    return x.fmtDate(d.date) + ' on ' + t.name + ': ' + (lines.length ? lines.join(', ') : 'nothing planned yet') + (gaps.length ? '. Still open: ' + gaps.join(', ') + '.' : '.') + ' Open Plan the days for the rest.'; });
  TA.spots = { TYPES: TYPES, SLOTS: SLOTS, typeOf: typeOf, plan: plan, arrange: arrange, bookings: bookings, suggest: suggest, suggestBooking: suggestBooking, add: addSpot, text: text, show: show };
  ensure(); fromHash();
  if (/^#plan\//.test(location.hash)) window.dispatchEvent(new HashChangeEvent('hashchange'));   // the page exists now: let the router show it
})();
