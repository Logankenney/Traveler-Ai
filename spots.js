(function () {
  'use strict';
  var TA = window.TravelerAi, wrap = null;
  if (!TA || !TA.ext) return;
  function X() { return TA.ext(); }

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
  var BASE = SLOTS.map(function (s) { return s.slice(); }), ROW_MAX = 8, rowEdit = '', rowsFor = null;
  function rowsOf(t) { var r = X().db.settings.filter(function (q) { return q.id === 'rows:' + t.id; })[0], v = null; try { v = r ? JSON.parse(r.value) : null; } catch (e) { v = null; }
    var out = { n: {}, a: [] }; if (!v || typeof v !== 'object') return out;
    BASE.forEach(function (b) { var n = v.n && typeof v.n[b[0]] === 'string' ? v.n[b[0]].trim().slice(0, 24) : ''; if (n) out.n[b[0]] = n; });
    (Array.isArray(v.a) ? v.a : []).slice(0, 40).forEach(function (a) { if (Array.isArray(a) && /^r[a-z0-9]{1,12}$/.test(a[0]) && typeof a[1] === 'string' && a[1].trim() && /^([01]\d|2[0-3]):[0-5]\d$/.test(a[2])) out.a.push([a[0], a[1].trim().slice(0, 24), a[2], a[3] ? 1 : 0]); });
    return out; }
  function saveRows(t, v) { var x = X(), id = 'rows:' + t.id, r = x.db.settings.filter(function (q) { return q.id === id; })[0], val = JSON.stringify(v);
    if (r) r.value = val; else x.db.settings.push({ id: id, value: val }); rowsFor = null; x.save(); }
  function useRows(t) { var v = t ? rowsOf(t) : { n: {}, a: [] }, key = (t ? t.id : '') + JSON.stringify(v); if (key === rowsFor) return; rowsFor = key;
    var list = BASE.map(function (b) { return [b[0], v.n[b[0]] || b[1], b[2], b[3]]; }).concat(v.a.filter(function (a) { return !a[3]; }).map(function (a) { return [a[0], a[1], a[2], 2, 1]; }))
      .map(function (s, k) { return { s: s, k: k }; }).sort(function (a, b) { return a.s[2] < b.s[2] ? -1 : a.s[2] > b.s[2] ? 1 : a.k - b.k; }).map(function (q) { return q.s; });
    SLOTS.length = 0; list.forEach(function (s) { SLOTS.push(s); }); Object.keys(SLOT).forEach(function (k) { delete SLOT[k]; });
    SLOTS.forEach(function (s, k) { SLOT[s[0]] = { label: s[1], time: s[2], cap: s[3], rank: k, own: !!s[4] }; }); }
  var RESERVE = [['', 'No booking'], ['needed', 'Book it'], ['held', 'Held'], ['requested', 'Requested'], ['booked', 'Booked'], ['confirmed', 'Confirmed'], ['walkin', 'Walk in'], ['cancelled', 'Cancelled']], RDONE = { booked: 1, confirmed: 1 }, ROPEN = { needed: 1, held: 1, requested: 1 };
  var SELLS_OUT = /louvre|vatican|sistine|sagrada|alhambra|uffizi|anne frank|last supper|cenacolo|teamlab|ghibli|colosseum|acropolis|eiffel|burj khalifa|edge|top of the rock|neuschwanstein|borghese|hamilton|broadway|opera|ballet|kaiseki|omakase|tasting menu/;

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

  function votesOn(t, i) { var G = TA.group; if (!G || !i.voteAsk || !G.votable(t) || !G.votesOf) return null; var n = G.tally(G.votesOf(t.id, i.id)), c = (cvotes[t.id] || {}).rows || {}, r = c[i.id], m = G.votesOf(t.id, i.id)[me()];
    if (r) { ['up', 'maybe', 'down'].forEach(function (k, j) { var v = 1 - j; n[k] = Math.max(0, n[k] + (+r[k] || 0) - (r.mine === v ? 1 : 0) - (m === v && r.mine != null ? 1 : 0)); }); n.score = n.up - n.down; } return n; }
  var VBY = [[1, 'within a day'], [2, 'within 2 days'], [3, 'within 3 days'], [7, 'within a week']], cvotes = {};
  function voteNote(t, i) { return goers(t) ? 'Everyone on the trip is asked to vote by ' + byWhen(i.voteBy) + '.' : 'Added. Nobody has accepted the trip invite yet.'; }
  function goers(t) { return (t.invites || []).filter(function (q) { return q.status === 'joined' || q.status === 'accepted'; }).length; }
  function voteOpen(i) { return !i.voteBy || i.voteBy > new Date().toISOString(); }
  function askVote(i, days) { var now = new Date(); i.voteAsk = true; i.voteAt = now.toISOString(); i.voteBy = new Date(now.getTime() + (days || 2) * 864e5).toISOString(); i.updated = i.voteAt;
    setTimeout(function () { if (TA.cloud && TA.cloud.askPush) TA.cloud.askPush(i.tripId, i.id); }, 0); }
  function byWhen(iso) { var d = new Date(iso), p2 = function (v) { return (v < 10 ? '0' : '') + v; }; return shortDay(d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate())) + ', ' + ampm(p2(d.getHours()) + ':' + p2(d.getMinutes())); }
  function cloudVotes(t) { var C = TA.cloud, c = cvotes[t.id] = cvotes[t.id] || { at: 0, rows: null }; if (!C || !C.votes || !(TA.signedIn && TA.signedIn()) || Date.now() - c.at < 60000) return; c.at = Date.now();
    C.votes(t.id).then(function (rows) { var o = {}; (Array.isArray(rows) ? rows : []).forEach(function (r) { if (r && r.item_id) o[r.item_id] = r; }); var was = JSON.stringify(c.rows); c.rows = o; if (JSON.stringify(o) !== was && cur === t.id) show(cur); }, function () { }); }
  function voteFirst(b) { var sel = b.form && b.form.elements.namedItem('voteBy'); if (!sel || !sel.hidden) return false; if (b.form.reportValidity && !b.form.reportValidity()) return true;
    sel.hidden = false; b.textContent = 'Send for vote'; sel.focus(); return true; }
  function voteBySel() { return '<select name="voteBy" class="sp-voteby" aria-label="Vote by" hidden>' + VBY.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === 2 ? ' selected' : '') + '>' + q[1] + '</option>'; }).join('') + '</select>'; }
  function voteLine(t, i, e) { return (i.plan === 'idea' && i.voteBy ? '<br><span class="sp-tag">' + (voteOpen(i) ? 'Vote by ' + e(byWhen(i.voteBy)) : 'Voting closed') + '</span>' : '') +
    proposals(t, i).map(function (q, j) { return '<br><span class="small">' + e(q.who) + ' suggests ' + e(q.name) + '</span>' + (q.have ? '' : ' <button type="button" class="link small" data-sp-propose="' + j + '">Add as option</button>'); }).join(''); }
  function proposals(t, i) { var r = ((cvotes[t.id] || {}).rows || {})[i.id], have = X().db.items.filter(function (q) { return q.tripId === t.id && q.category === i.category && !q.archived; }).map(function (q) { return String(q.name || '').toLowerCase(); });
    return (r && Array.isArray(r.voters) ? r.voters : []).map(function (v) { var m = /^Instead: (.{1,80})$/.exec(String(v.note || '')); return m ? { who: String(v.who || 'A traveller'), name: m[1].trim(), have: have.indexOf(m[1].trim().toLowerCase()) >= 0 } : null; }).filter(Boolean); }
  function score(t, i) { var n = votesOn(t, i); return n ? n.up * 2 + n.maybe - n.down * 2 : 0; }

  function addDays(d, n) { var t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() + n); return t.toISOString().slice(0, 10); }
  function days(t) { var x = X(), list = [];
    var dates = spotsOf(t).map(function (i) { return i.date; }).concat(x.db.legs.filter(function (l) { return l.tripId === t.id; }).map(function (l) { return l.depart; })).filter(Boolean).sort();
    var a = t.start || dates[0], b = t.end || dates[dates.length - 1] || a; if (!a) return list;
    for (var d = a, k = 0; d <= b && k < 60; d = addDays(d, 1), k++) list.push(d); return list; }
  function travelOn(t, d) { var out = { leaveAt: '', landAt: '', earlyNext: false };
    X().db.legs.filter(function (l) { return l.tripId === t.id; }).forEach(function (l) {
      if (l.depart === d && l.departTime && (!out.leaveAt || l.departTime > out.leaveAt)) out.leaveAt = l.departTime;
      if ((l.arrive || l.depart) === d && l.arriveTime) out.landAt = out.landAt > l.arriveTime ? out.landAt : l.arriveTime;
      if (l.depart === addDays(d, 1) && l.departTime && l.departTime < '10:00') out.earlyNext = true; });
    if (out.leaveAt && out.landAt && out.leaveAt < out.landAt) out.leaveAt = '';
    return out; }
  function slotOpen(t, d, s) { var tr = travelOn(t, d), tm = SLOT[s].time;
    if (tr.leaveAt && tm > minus(tr.leaveAt, 180)) return false; if (tr.landAt && tm < plus(tr.landAt, 90)) return false;
    if (s === 'late' && tr.earlyNext) return false; return true; }
  function plus(hm, m) { var p = hm.split(':'), v = +p[0] * 60 + +p[1] + m; v = Math.max(0, Math.min(v, 1439)); return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'); }
  function minus(hm, m) { return plus(hm, -m); }
  function ampm(hm) { var m = /^(\d{1,2}):(\d{2})/.exec(hm || ''); if (!m) return hm || ''; var h = +m[1]; return (h % 12 || 12) + ':' + m[2] + ' ' + (h < 12 ? 'AM' : 'PM'); }
  function hop(a, b) { var x = X(), pa = a.lat != null && a.lat !== '' && a.lon != null && a.lon !== '' ? where(a) : null, pb = b.lat != null && b.lat !== '' && b.lon != null && b.lon !== '' ? where(b) : null;
    if (!pa || !pb) { var ca = a.place && x.place(a.place), cb = b.place && x.place(b.place);
      if (ca && cb && x.haversine(ca, cb) > 15) { pa = ca; pb = cb; }
      else return { icon: '🚶', text: a.place && b.place && a.place.trim().toLowerCase() === b.place.trim().toLowerCase() ? 'same place' : 'allow ~20 min', guess: true }; }
    var km = x.haversine(pa, pb) * 1.33, mi = km * 0.621371, walk = mi <= 1.2, min = Math.max(1, Math.round(walk ? mi / 3 * 60 : mi > 15 ? mi / 45 * 60 + 20 : mi / 12 * 60 + 10));
    var d = x.unit && x.unit() === 'km' ? km : mi, ds = (d < 10 ? Math.round(d * 10) / 10 : Math.round(d)) + ' ' + (x.unit && x.unit() === 'km' ? 'km' : 'mi');
    return { icon: walk ? '🚶' : '🚕', text: (min >= 60 ? Math.floor(min / 60) + ' h ' + (min % 60 ? min % 60 + ' min' : '') : min + ' min') + ' ' + (walk ? 'walk' : 'ride') + ' · ' + ds, guess: false }; }
  function where(i) { if (i.lat != null && i.lon != null && i.lat !== '' && i.lon !== '') return ['', +i.lat, +i.lon]; var p = i.place && X().place(i.place); return p || null; }
  function plan(t) { useRows(t); var x = X(), ds = days(t), picked = spotsOf(t).filter(function (i) { return i.plan !== 'idea'; }), out = { days: [], loose: [], flags: [] };
    ds.forEach(function (d) { var day = { date: d, slots: {}, count: 0, travel: travelOn(t, d) }; SLOTS.forEach(function (s) { day.slots[s[0]] = []; }); out.days.push(day); });
    var at = {}; out.days.forEach(function (d) { at[d.date] = d; });
    picked.forEach(function (i) { var d = at[i.date], s = i.slot && SLOT[i.slot] ? i.slot : typeOf(i).slots[0]; if (d) { d.slots[s].push(i); d.count++; } else out.loose.push(i); });
    out.days.forEach(function (d) { SLOTS.forEach(function (s) { var list = d.slots[s[0]]; if (list.length > 1) d.slots[s[0]] = route(list); }); });
    out.days.forEach(function (d, k) { var tr = d.travel;
      [['breakfast', 'breakfast'], ['lunch', 'lunch'], ['dinner', 'dinner']].forEach(function (m) {
        if (!d.slots[m[0]].length && slotOpen(t, d.date, m[0])) out.flags.push({ kind: 'gap', date: d.date, slot: m[0], text: 'No ' + m[1] + ' planned' });
        if (d.slots[m[0]].length > 1) out.flags.push({ kind: 'clash', date: d.date, slot: m[0], text: d.slots[m[0]].length + ' places for ' + m[1] + ': keep one' }); });
      if (d.count > 6) out.flags.push({ kind: 'full', date: d.date, text: d.count + ' spots: a full day, move one' });
      if (d.slots.late.length && tr.earlyNext) out.flags.push({ kind: 'clash', date: d.date, slot: 'late', text: 'A late night before an early journey' });
      SLOTS.forEach(function (s) { d.slots[s[0]].forEach(function (i) { if (!slotOpen(t, d.date, s[0])) out.flags.push({ kind: 'clash', date: d.date, slot: s[0], text: i.name + ' is close to a journey that day' }); }); }); });
    bookings(t).forEach(function (b) { if (b.late) out.flags.push({ kind: 'book', date: b.i.date || '', text: 'Book ' + b.i.name + (b.by ? ' (by ' + x.fmtDate(b.by) + ')' : '') }); });
    return out; }
  function route(list) { var left = list.slice(), out = [left.shift()];
    while (left.length) { var last = where(out[out.length - 1]), best = 0, bd = Infinity;
      left.forEach(function (i, k) { var p = where(i), d = last && p ? X().haversine(last, p) : 0; if (d < bd) { bd = d; best = k; } }); out.push(left.splice(best, 1)[0]); }
    return out; }
  function arrange(t) { var p = plan(t), moved = 0, x = X();
    p.loose.sort(function (a, b) { return (typeOf(a).meal ? 0 : 1) - (typeOf(b).meal ? 0 : 1) || score(t, b) - score(t, a); }).forEach(function (i) {
      var ty = typeOf(i), best = null;
      ty.slots.forEach(function (s) { p.days.forEach(function (d) { if (d.slots[s].length >= SLOT[s].cap || !slotOpen(t, d.date, s)) return;
        var load = d.count + (s === ty.slots[0] ? 0 : 0.5); if (!best || load < best.load) best = { d: d, s: s, load: load }; }); });
      if (best) { i.date = best.d.date; i.slot = best.s; best.d.slots[best.s].push(i); best.d.count++; moved++; } });
    if (moved) { x.save(); x.render(); } return moved; }

  function suggestBooking(i) { var n = (i.name + ' ' + (i.notes || '')).toLowerCase(), stars = (n.match(/★/g) || []).length;
    if (/michelin/.test(n) || stars) return { reserve: 'needed', days: stars >= 2 ? 30 : 14, why: stars ? stars + ' Michelin star' + (stars > 1 ? 's' : '') + ': tables go weeks ahead' : 'Michelin: book ahead' };
    if (SELLS_OUT.test(n)) return { reserve: 'needed', days: 30, why: 'Sells out: timed tickets' };
    var ty = typeOf(i); if (ty && ty.id === 'dinner') return { reserve: 'needed', days: 3, why: 'Dinner: a table is safer booked' };
    if (ty && ty.id === 'clubs') return { reserve: '', days: 2, why: 'Guest list or tickets on busy nights' };
    return null; }
  function bookings(t) { var x = X(), today = x.today();
    return spotsOf(t).filter(function (i) { return i.plan !== 'idea' && (ROPEN[i.reserve] || RDONE[i.reserve] || i.reserve === 'cancelled'); }).map(function (i) {
      var by = i.reserveBy || (i.date ? addDays(i.date, -((suggestBooking(i) || {}).days || 3)) : '');
      return { i: i, by: by, late: i.reserve === 'needed' && by && by <= today, open: !!ROPEN[i.reserve] }; })
      .sort(function (a, b) { return (a.open ? 0 : 1) - (b.open ? 0 : 1) || ((a.by || '9') < (b.by || '9') ? -1 : 1); }); }
  function remind(t, i, by) { var x = X(); if (!by) return false;
    if (x.db.reminders.some(function (r) { return r.spotId === i.id && !r.done; })) return false;
    x.db.reminders.push({ id: x.uid(), kind: 'booking', title: 'Book: ' + i.name, date: by, tripId: t.id, spotId: i.id, notes: i.url || '', done: false }); return true; }

  TA.spotSources = TA.spotSources || [];
  function suggest(t, ty) { var x = X(), have = {}, out = [];
    spotsOf(t, true).forEach(function (i) { have[i.name.toLowerCase()] = 1; });
    function add(s) { if (!s || !s.name || have[s.name.toLowerCase()] || out.length >= 3) return; have[s.name.toLowerCase()] = 1; out.push(s); }
    var legs = x.db.legs.filter(function (l) { return l.tripId === t.id; }).sort(function (a, b) { return (a.depart || '') < (b.depart || '') ? -1 : 1; }), home = legs[0] && x.place(legs[0].from), here = {};
    [t.destination].concat(legs.map(function (l) { return l.to; })).forEach(function (n) { var p = n && x.place(n); if (p && !(home && home[0] === p[0])) here[p[0]] = 1; });
    TA.spotSources.forEach(function (f) { try { (f(t, ty) || []).forEach(add); } catch (e) { } });
    if (TA.michelin && /^(lunch|dinner|restaurants)$/.test(ty.id)) { try { TA.michelin.near(t).filter(function (r) { return here[r.near]; }).forEach(function (r) {
      add({ name: r.name, place: [r.city, r.country].filter(Boolean).join(', '), lat: r.lat, lon: r.lon, why: '★'.repeat(r.stars) + ' Michelin' + (r.cuisine ? ' · ' + r.cuisine : ''), notes: '★'.repeat(r.stars) + ' Michelin', from: 'michelin' }); }); } catch (e) { } }
    var near = function (n) { var p = n && x.place(n); return p && here[p[0]]; };
    (x.db.wishes || []).forEach(function (w) { if ((w.kind === 'do' || w.kind === 'fav') && near(w.place) && guess(w.title) === ty.id) add({ name: w.title, place: w.place, why: w.kind === 'do' ? 'On your wish list' : 'One of your favourites', from: 'wish' }); });
    x.db.items.forEach(function (i) { if (i.tripId !== t.id && +i.rating >= 4 && near(i.place) && typeOf(i) && typeOf(i).id === ty.id) add({ name: i.name, place: i.place, why: 'You rated it ' + i.rating + ' of 5 before', from: 'favourite' }); });
    return out; }
  function guess(title) { var i = { name: String(title || ''), category: 'activity' }, n = i.name.toLowerCase();
    if (/breakfast|brunch|caf[eé]|bakery/.test(n)) return 'breakfast'; if (/lunch/.test(n)) return 'lunch'; if (/dinner|restaurant|tasting/.test(n)) return 'dinner';
    if (/club|disco|rave/.test(n)) return 'clubs'; if (/\bbar\b|pub|cocktail|wine/.test(n)) return 'bars'; if (/museum|gallery|museo/.test(n)) return 'museums';
    if (/tower|cathedral|castle|palace|bridge|temple|monument|square/.test(n)) return 'landmarks'; if (/tour|view|walk|cruise|boat/.test(n)) return 'sightseeing'; return typeOf(i) ? typeOf(i).id : 'activities'; }

  function addSpot(t, ty, f) { var x = X(), name = String(f.name || '').trim().slice(0, 80); if (!name) return null;
    var i = { id: x.uid(), tripId: t.id, category: ty.cat, name: name, place: String(f.place || '').slice(0, 120), date: '', endDate: '', cost: '', currency: t.currency || 'USD', rating: '',
      notes: String(f.notes || '').slice(0, 300), spot: ty.id, plan: f.pick ? '' : 'idea', slot: '', reserve: '', reserveBy: '', url: /^https:\/\//.test(f.url || '') ? String(f.url).slice(0, 300) : '' };
    if (ty.sub) i.sub = ty.sub; if (f.voteAsk && TA.group && TA.group.votable(t)) i.voteAsk = true; if (f.mapId) i.mapId = String(f.mapId).slice(0, 40); if (+f.price >= 1 && +f.price <= 5) i.price = +f.price; var tg = feats(f); if (tg.length) i.tags = tg.slice(0, 10); var ab = aboutOf(f, ty); if (ab && f.why) i.about = ab.slice(0, 200); if (/^https:\/\//.test(f.menu || '')) i.menu = String(f.menu).slice(0, 300); if (f.hours) i.hours = String(f.hours).slice(0, 80);
    if (f.lat != null && f.lon != null) { i.lat = Math.round(+f.lat * 1e5) / 1e5; i.lon = Math.round(+f.lon * 1e5) / 1e5; }
    var sb = suggestBooking(i); if (sb && sb.reserve) i.reserve = sb.reserve;
    x.db.items.push(i); x.save(); x.render(); return i; }

  // ---- Michelin stars ----------------------------------------------------------------------------------------------------
  var mich = { on: false, min: 1, green: false }, MEAL = /^(lunch|dinner|restaurants)$/;
  function michOf(i) { var M = TA.michelin; return M && M.find && i && (!i.category || i.category === 'restaurant' || i.category === 'food') ? M.find(i.name) : null; }
  function michOk(r) { return !!r && r.stars >= mich.min && (!mich.green || r.green); }
  function michWord(r) { return r.stars + ' Michelin star' + (r.stars > 1 ? 's' : '') + (r.green ? ', green star' : ''); }
  function michBadge(i) { var r = michOf(i); return r ? ' <span class="sp-mich" title="' + michWord(r) + '" aria-label="' + michWord(r) + '">' + '★'.repeat(r.stars) + '</span>' : ''; }
  function michSug(r) { return { name: r.name, place: [r.city, r.country].filter(Boolean).join(', '), lat: r.lat, lon: r.lon, why: '★'.repeat(r.stars) + ' Michelin' + (r.green ? ' · green star' : '') + (r.cuisine ? ' · ' + r.cuisine : ''),
    notes: '★'.repeat(r.stars) + ' Michelin' + (r.green ? ', green star' : '') + (r.cuisine ? ' · ' + r.cuisine : ''), from: 'michelin' }; }
  function michBtns() { if (!TA.michelin || !TA.michelin.find) return '';
    var b = function (attr, label, on, title) { return '<button type="button" class="btn small' + (on ? '' : ' ghost') + '" ' + attr + ' aria-pressed="' + !!on + '"' + (title ? ' title="' + title + '"' : '') + '>' + label + '</button>'; };
    return b('data-sp-mich', 'Michelin stars', mich.on, 'Show only Michelin-starred places to eat') +
      (mich.on ? '<span class="sp-filters-s" role="group" aria-label="Stars">' + [1, 2, 3].map(function (n) { return b('data-sp-michmin="' + n + '"', '★'.repeat(n) + (n < 3 ? ' and up' : ''), mich.min === n); }).join('') + b('data-sp-michgreen', 'Green star', mich.green, 'Only restaurants with a green star') + '</span>' : ''); }
  var FILTERS = [{ fits: function (ty) { return MEAL.test(ty.id); }, html: michBtns }];
  function filterBar(ty) { var h = FILTERS.map(function (f) { return f.fits(ty) ? f.html() : ''; }).join('');
    return h ? '<div class="sp-filters" role="group" aria-label="Filters"><span class="small">Filters</span>' + h + '</div>' : ''; }
  function openType() { if (view !== 'days' || !pending || !SLOT[pending.slot]) return null; var tys = slotTypes(pending.slot); return BY[pending.type] && tys.indexOf(BY[pending.type]) >= 0 ? BY[pending.type] : tys[0]; }
  function michLive() { var ty = mich.on ? openType() : null; return !!ty && MEAL.test(ty.id); }
  function michSlots(t, p, r) { var P = TA.plan && TA.plan.days ? TA.plan.days(t) : [], where = {}, out = []; P.forEach(function (d) { where[d.date] = d.where; });
    p.days.forEach(function (d, k) { ['lunch', 'dinner'].forEach(function (s) { if (slotOpen(t, d.date, s) && d.slots[s].length < SLOT[s].cap) out.push({ v: d.date + '|' + s, label: 'Day ' + (k + 1) + ' · ' + SLOT[s].label, here: where[d.date] === r.near, dinner: s === 'dinner' }); }); });
    return out; }
  function michList(t) { var M = TA.michelin; try { return M.near(t, mich.min).filter(michOk); } catch (e) { return []; } }
  function michPanel(t, p) { if (!michLive() || !TA.michelin) return ''; var x = X(), e = x.esc, M = TA.michelin, list = michList(t), have = {}, MAX = 6;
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
  var view = 'days', open = {}, cur = '', pending = null, todoOpen = false;
  function ensure() { if (wrap) return wrap; var main = document.querySelector('main') || document.body, sec = document.getElementById('plan-days');
    if (!sec) { sec = document.createElement('section'); sec.id = 'plan-days'; sec.className = 'page trip-page spots-page'; sec.setAttribute('aria-labelledby', 'sp-h');
      sec.innerHTML = '<div class="wrap-wide"><div id="spots-root"></div></div>'; var trip = document.getElementById('trip'); main.insertBefore(sec, trip ? trip.nextSibling : null); }
    wrap = sec.querySelector('#spots-root'); wrap.addEventListener('click', onClick); wrap.addEventListener('change', onChange); wrap.addEventListener('input', function (ev) { if (ev.target.hasAttribute && ev.target.hasAttribute('data-sp-find')) return findInput(ev.target); if (ev.target.closest && ev.target.closest('[data-sp-addstay]')) staySumDraw(); });
    wrap.addEventListener('keydown', function (ev) { var el = ev.target; if (!el.hasAttribute || !(el.hasAttribute('data-sp-find') || el.hasAttribute('data-sp-findpick') || el.hasAttribute('data-sp-gmaps'))) return; var ul = wrap.querySelector('#sp-find-list'); if (!ul || ul.hidden) return;
      var bs = [].slice.call(ul.querySelectorAll('button, a')), at = bs.indexOf(el);
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); var to = bs[Math.max(0, Math.min(bs.length - 1, at + (ev.key === 'ArrowDown' ? 1 : -1)))]; if (to) to.focus(); }
      else if (ev.key === 'Escape') { ul.hidden = true; var fi = wrap.querySelector('[data-sp-find]'); if (fi) { fi.setAttribute('aria-expanded', 'false'); fi.focus(); } } }); wrap.addEventListener('submit', onSubmit); return wrap; }
  function chip(i, t) { var x = X(), e = x.esc, ty = typeOf(i), n = votesOn(t, i);
    return '<span class="sp-chip' + (i.plan === 'idea' ? ' idea' : '') + (michLive() && !michOk(michOf(i)) ? ' dim' : '') + '" data-sp="' + e(i.id) + '">' + ty.icon + ' ' + e(i.name) + michBadge(i) + (i.reserve === 'confirmed' ? ' <span class="sp-ok" title="Booked">✓</span>' : i.reserve === 'needed' ? ' <span class="sp-warn" title="Needs booking">!</span>' : '') + (n ? ' <span class="small">👍' + n.up + '</span>' : '') + '</span>'; }
  function nightsOpen(t, p) { var P = TA.plan && TA.plan.days ? TA.plan.days(t) : null, has = {}; if (P) P.forEach(function (d) { has[d.date] = !!d.stay; });
    return p.days.filter(function (d, k) { return k < p.days.length - 1 && !(P ? has[d.date] : stayOn(t, d.date)); }); }
  function staysOpen(t, p) { return nightsOpen(t, p).length; }
  function todo(t, p) { var over = X().tripStatus(t) === 'past', n = {}, meals = {}, out = { meals: [], stays: over ? [] : nightsOpen(t, p), book: [], fix: [] };
    p.days.forEach(function (d, k) { n[d.date] = k + 1; });
    p.flags.forEach(function (f) { if (f.kind === 'gap') { if (!over) (meals[f.date] = meals[f.date] || []).push(f.slot); } else if (f.kind === 'book') { if (!over) out.book.push(f); } else out.fix.push(f); });
    out.meals = p.days.filter(function (d) { return meals[d.date]; }).map(function (d) { return { date: d.date, slots: meals[d.date] }; });
    out.n = n; out.count = out.meals.reduce(function (s, m) { return s + m.slots.length; }, 0) + out.stays.length + out.book.length + out.fix.length; return out; }
  function todoPanel(t, p, o) { var x = X(), e = x.esc, day = function (date) { return o.n[date] ? 'Day ' + o.n[date] : date ? x.fmtDate(date) : 'No date'; };
    function go(date, slot, label) { return '<button type="button" class="sp-todo-go" data-sp-slotadd="' + e(date) + '|' + slot + '">' + e(label) + '</button>'; }
    function group(title, rows) { return rows.length ? '<div class="sp-todo-g"><h3>' + e(title) + '</h3><ul>' + rows.join('') + '</ul></div>' : ''; }
    return '<div class="sp-todo-list" id="sp-todo-list">' +
      group('Meals to plan', o.meals.map(function (m) { return '<li><span class="sp-todo-d">' + e(day(m.date)) + '</span>' + m.slots.map(function (s) { return go(m.date, s, SLOT[s] ? SLOT[s].label || s : s); }).join('') + '</li>'; })) +
      group('Stays to book', o.stays.map(function (d) { return '<li><span class="sp-todo-d">' + e(day(d.date)) + '</span>' + go(d.date, 'stay', 'Night of ' + dayDate(d.date)) + '</li>'; })) +
      group('To book', o.book.map(function (f) { return '<li><span class="sp-todo-d">' + e(day(f.date)) + '</span><span>' + e(f.text) + '</span></li>'; })) +
      group('To fix', o.fix.map(function (f) { return '<li><span class="sp-todo-d">' + e(day(f.date)) + '</span>' + (f.slot && SLOT[f.slot] ? go(f.date, f.slot, f.text) : '<span>' + e(f.text) + '</span>') + '</li>'; })) +
      (o.count ? '' : '<p class="small">Nothing open.</p>') + '</div>'; }
  function head(t, p) { var x = X(), e = x.esc, all = spotsOf(t), ideas = all.filter(function (i) { return i.plan === 'idea'; }).length, bk = TA.bookdesk ? TA.bookdesk.open(t) : bookings(t).filter(function (b) { return b.open; }).length, nv = all.filter(function (i) { return i.voteAsk; }).length + stayItems(t).filter(function (i) { return i.plan === 'idea' && i.voteAsk; }).length;
    var st = x.tripStatus(t), gaps = p.flags.filter(function (f) { return f.kind === 'gap'; }).length, td = todo(t, p);
    return '<div class="tb-head"><div><h2 id="sp-h">' + e(t.name) + ': Daily Itinerary</h2><p class="small">' + e([x.tripRoute(t).join(' → '), t.start ? x.fmtDate(t.start) + (t.end ? ' to ' + x.fmtDate(t.end) : '') : 'dates not set'].filter(Boolean).join(' · ')) +
      (st === 'upcoming' && t.start ? ' · in ' + x.daysBetween(x.today(), t.start) + ' days' : '') + '</p></div><div class="tb-acts"><a class="btn small ghost" href="#trip/' + encodeURIComponent(t.id) + '">Trip breakdown</a><button class="btn small ghost" data-sp-copy>Copy day plan</button></div></div>' +
      '<div class="sp-stats"><div><b>' + (all.length - ideas) + '</b><span>picked</span></div><button type="button" class="sp-todo" data-sp-todo aria-expanded="' + todoOpen + '" aria-controls="sp-todo-list"><b>' + td.count + '</b><span>To-Do</span></button><div><b>' + ideas + '</b><span>ideas</span></div><div><b>' + staysOpen(t, p) + '</b><span>' + (staysOpen(t, p) === 1 ? 'stay to book' : 'stays to book') + '</span></div><div><b>' + gaps + '</b><span>meals open</span></div></div>' + (todoOpen ? todoPanel(t, p, td) : '') +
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
  function votesView(t) { var x = X(), e = x.esc, all = spotsOf(t);
    var asked = all.filter(function (i) { return i.voteAsk; }).sort(function (a, b) { return score(t, b) - score(t, a); }), quiet = all.filter(function (i) { return !i.voteAsk && i.plan === 'idea' && mine(i); });
    return '<form class="sp-add sp-vote-add" data-sp-propose><select name="type" aria-label="Kind of spot">' + TYPES.map(function (y) { return '<option value="' + y.id + '">' + y.icon + ' ' + e(y.label) + '</option>'; }).join('') + '</select>' +
      '<input name="name" maxlength="80" placeholder="Name" required aria-label="Name"><input name="place" maxlength="120" placeholder="Where (optional)" aria-label="Where"><input name="url" maxlength="300" placeholder="Link (optional)" aria-label="Link"><button class="btn small">Put to a vote</button></form>' +
      '<h4>Being voted on</h4>' + (asked.length ? '<div class="sp-body">' + asked.map(function (i) { return row(t, i, true); }).join('') + '</div>' : '<p class="empty">Nothing is up for a vote yet.</p>') +
      (quiet.length ? '<h4>Your ideas</h4><div class="sp-body">' + quiet.map(function (i) { return row(t, i, true); }).join('') + '</div>' : '') +
      (function (sv) { return sv.length ? '<h4>Stays being voted on</h4><div class="sp-body">' + sv.map(function (i) { var n = votesOn(t, i) || { up: 0, maybe: 0, down: 0 };
        return '<div class="sp-row idea" data-sp-row="' + e(i.id) + '"><div class="sp-main"><span class="title">🏨 ' + e(i.name) + '</span> <span class="pill">Idea</span><br><span class="meta">' + e([i.place, 'from ' + dayDate(i.date), stayNights(i) + ' night' + (stayNights(i) === 1 ? '' : 's')].filter(Boolean).join(' · ')) + '</span>' +
          '<div class="sp-votes" role="group" aria-label="Votes">' + [[1, '👍', n.up], [0, '🤔', n.maybe], [-1, '👎', n.down]].map(function (v) { return '<button type="button" class="pill" data-sp-vote="' + v[0] + '">' + v[1] + ' ' + v[2] + '</button>'; }).join('') + '</div></div>' +
          '<div class="sp-ctl"><button type="button" class="btn small ghost" data-sp-stayopen="' + e(i.date) + '">Open the stay</button></div></div>'; }).join('') + '</div>' : ''; })(stayItems(t).filter(function (i) { return i.plan === 'idea' && i.voteAsk; }).sort(function (a, b) { return score(t, b) - score(t, a); })); }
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
  function slotTypes(s) { return SLOT[s] && SLOT[s].own ? TYPES.slice() : TYPES.filter(function (y) { return y.slots.indexOf(s) >= 0; }); }
  function addPanel(t, p) { var x = X(), e = x.esc; if (!pending) return '';
    var k = p.days.map(function (d) { return d.date; }).indexOf(pending.date); if (k < 0) { pending = null; return ''; }
    if (pending.slot === 'stay') return stayPanel(t, p, k);
    return fillPanel(t, p, k); }
  var STAY = { id: 'stay', icon: '🏨', label: 'Stay' };
  function stayItems(t) { return X().db.items.filter(function (i) { return i.tripId === t.id && i.category === 'hotel' && !i.archived && i.date; }); }
  function stayOpts(t, d) { return stayItems(t).filter(function (i) { return i.plan === 'idea' && i.date === d; }).sort(function (a, b) { return score(t, b) - score(t, a); }); }
  function staySug(t, d) { var have = {}; stayItems(t).forEach(function (i) { have[String(i.name).toLowerCase()] = 1; });
    return nearby(STAY, fillCenter(t, d)).filter(function (g) { return !have[g.name.toLowerCase()]; }).slice(0, 6); }
  function stayPrice(i) { if (+i.price >= 1 && +i.price <= 5) return { n: +i.price, est: false }; var r = String(i.currency || 'USD').toUpperCase() === 'USD' && i.category === 'hotel' ? stayNightly(i) : 0; if (r) return { n: r < 75 ? 1 : r < 150 ? 2 : r < 275 ? 3 : r < 450 ? 4 : 5, est: true }; var n = (i.name + ' ' + (i.notes || '') + ' ' + (i.why || '')).toLowerCase();
    return { n: /hostel|capsule|backpack/.test(n) ? 1 : /motel|guest ?house|inn\b|b&b|pension|minshuku/.test(n) ? 2 : /park hyatt|ritz|four seasons|mandarin|aman\b|st\.? regis|peninsula|waldorf|rosewood|bulgari/.test(n) ? 5 : /hyatt|hilton|marriott|westin|intercontinental|conrad|sheraton|sofitel|w hotel/.test(n) ? 4 : 3, est: true }; }
  var SKIND = [['hotel', '🏨', 'Hotel'], ['rental', '🏠', 'Rental'], ['hostel', '🛏', 'Hostel'], ['friends', '👋', 'Friends or family', 'more']];
  function kindChip(kd) { return function (q) { return '<label class="sp-kind"><input type="radio" name="kind" value="' + q[0] + '"' + (q[0] === kd ? ' checked' : '') + '><span>' + q[1] + ' ' + q[2] + '</span></label>'; }; }
  function stayKind(i) { var k = i.stayKind, n = String(i.name || '').toLowerCase(); if (!SKIND.some(function (q) { return q[0] === k; })) k = /hostel|capsule|backpack/.test(n) ? 'hostel' : /airbnb|vrbo|apartment|rental|villa|cabin/.test(n) ? 'rental' : 'hotel';
    return SKIND.filter(function (q) { return q[0] === k; })[0]; }
  function stayRate(v) { v = Math.round(parseFloat(String(v == null ? '' : v).replace(/[^0-9.]/g, '')) * 100) / 100; return v > 0 && v < 1e6 ? v : 0; }
  function stayNightly(i) { return i.stayKind === 'friends' ? 0 : stayRate(i.nightly) || Math.round(stayRate(i.cost) / stayNights(i) * 100) / 100 || 0; }
  function stayCost(i) { i.cost = i.stayKind !== 'friends' && i.nightly ? String(Math.round(i.nightly * stayNights(i) * 100) / 100) : ''; }
  function shortDay(d) { return dayDate(d).replace(/, '\d\d$/, ''); }
  function nightsWord(n) { return n + ' night' + (n === 1 ? '' : 's'); }
  function staySum(t, d, f) { var n = Math.max(1, +f.nights || 1), r = stayRate(f.nightly), c3 = (t.currency || 'USD').toUpperCase();
    return 'Check in ' + shortDay(d) + ' from 3 PM · check out ' + shortDay(addDays(d, n)) + ' by 11 AM · ' + nightsWord(n) + (f.kind === 'friends' ? ' · free' : r ? ' · ' + X().money(Math.round(r * n * 100) / 100, c3) + ' in all' : ''); }
  function stayVals(f) { var g = function (n) { return (f.elements.namedItem(n) || {}).value; };
    return { name: g('name'), place: g('place'), url: g('url'), kind: g('kind'), nightly: g('nightly'), notes: g('notes'), nights: g('nights'), lat: pending.pin ? pending.pin[0] : null, lon: pending.pin ? pending.pin[1] : null }; }
  function staySumDraw() { var f = wrap && wrap.querySelector('.sp-fill [data-sp-addstay]'), o = f && f.querySelector('[data-sp-staysum]'), t = tripOf(cur); if (!o || !t || !pending) return;
    var v = stayVals(f), pr = f.elements.namedItem('nightly'); o.textContent = staySum(t, pending.date, v); if (pr) pr.disabled = v.kind === 'friends'; }
  function stayNights(i) { return i.endDate && i.endDate > i.date ? Math.round((new Date(i.endDate + 'T12:00:00') - new Date(i.date + 'T12:00:00')) / 864e5) : 1; }
  function stayTips(t, d, i, km, fh) { var out = [], tr = travelOn(t, d), dow = new Date(d + 'T12:00:00').getDay(), x = X(), ahead = x.daysBetween ? x.daysBetween(x.today(), d) : null;
    if (i.stayKind === 'friends') return [(tr.landAt ? 'You land at ' + ampm(tr.landAt) + ': tell' : 'Tell') + ' your host when to expect you.'];
    if (tr.landAt) out.push('You land at ' + ampm(tr.landAt) + (tr.landAt < '15:00' ? '; check-in is usually from 3 PM: ask about an early check-in or leaving your bags.' : ': tell the stay if you will arrive late.'));
    else out.push('Check-in is usually from 3 PM and check-out by 11 AM.');
    if (dow === 5 || dow === 6) out.push('Friday and Saturday nights fill first.');
    if (ahead != null && ahead >= 0) out.push(ahead > 60 ? 'A free-cancellation rate now keeps the choice open; prices often rise in the last month.' : ahead <= 14 ? 'Close to the date: book soon.' : 'Book about 3 weeks ahead for the best choice of rooms.');
    if (fh != null && km != null && km > 3) out.push(fmtDist(km) + ' from the centre: allow about ' + fmtMin(fh) + ' each way.');
    return out; }
  function addStay(t, f, nights, choose) { var x = X(), nm = String(f.name || '').trim().slice(0, 80), su = String(f.url || '').trim().slice(0, 300); if (!nm || !pending) return null;
    var ni = { id: x.uid(), tripId: t.id, category: 'hotel', name: nm, place: String(f.place || '').slice(0, 120), date: pending.date, endDate: addDays(pending.date, Math.max(1, +nights || 1)), cost: '', currency: t.currency || 'USD', rating: '', notes: '' };
    if (f.lat != null && f.lon != null) { ni.lat = Math.round(+f.lat * 1e5) / 1e5; ni.lon = Math.round(+f.lon * 1e5) / 1e5; } if (/^https:\/\//.test(su)) ni.url = su;
    if (SKIND.some(function (q) { return q[0] === f.kind; })) ni.stayKind = f.kind; ni.notes = String(f.notes || '').trim().slice(0, 200); if (stayRate(f.nightly) && ni.stayKind !== 'friends') ni.nightly = stayRate(f.nightly); stayCost(ni);
    if (choose) stayChoose(t, null, pending.date); else ni.plan = 'idea'; x.db.items.push(ni); return ni; }
  function stayChoose(t, i, d) { stayItems(t).forEach(function (q) { if (q !== i && q.plan !== 'idea' && q.date === d) q.plan = 'idea'; }); if (i) delete i.plan; }
  function stayPanel(t, p, k) { cloudVotes(t); var x = X(), e = x.esc, d = pending.date, left = Math.max(1, p.days.length - 1 - k), dr = pending.draft || {}, sug = staySug(t, d), c = fillCenter(t, d),
      nights = Math.min(Math.max(1, +dr.nights || left), Math.min(left, 30)), busy = !sug.length && nearState(STAY, c) === 'busy',
      chosen = stayOn(t, d), opts = (chosen ? [chosen] : []).concat(stayOpts(t, d)), up = TA.group && TA.group.votable(t), cp = x.place(t.destination) || c, c3 = (t.currency || 'USD').toUpperCase(),
      kmOf = function (i, isSug) { return cp && (isSug || pinned(i)) && i.lat != null ? x.haversine(cp, ['', +i.lat, +i.lon]) * 1.3 : null; },
      priced = opts.filter(function (i) { return stayNightly(i) > 0; }), far = opts.filter(function (i) { return kmOf(i) != null; }),
      low = priced.length > 1 ? priced.slice().sort(function (q, r) { return stayNightly(q) - stayNightly(r); })[0] : null, close = far.length > 1 ? far.slice().sort(function (q, r) { return kmOf(q) - kmOf(r); })[0] : null,
      kd = SKIND.some(function (q) { return q[0] === dr.kind; }) ? dr.kind : 'hotel', asked = opts.filter(function (i) { return i.plan === 'idea' && i.voteAsk; }).length, open = staysOpen(t, p), no = opts.length - (chosen ? 1 : 0);
    var row = function (i, isSug, n) { var km = kmOf(i, isSug), wy = ways(km), fh = wy.length ? wy[0][2] : null, pr = stayPrice(i), v = isSug ? null : votesOn(t, i), idea = i.plan === 'idea', kq = stayKind(i), nn = isSug ? nights : stayNights(i), free = !isSug && i.stayKind === 'friends', rate = isSug ? 0 : stayNightly(i);
      return '<tr' + (isSug ? ' class="sug"' : ' data-sp-row="' + e(i.id) + '"' + (idea ? '' : ' class="on"')) + '><td><span class="sp-dot' + (isSug ? ' sug' : '') + '"' + (isSug ? '' : ' style="--c:' + colorOf(t, i.by) + '"') + ' aria-hidden="true"></span> <b>' + e(i.name) + '</b>' +
        (isSug || idea ? '' : ' <span class="sp-tag on">✓ Chosen</span>') + (i === low ? ' <span class="sp-tag">Lowest price</span>' : '') + (i === close ? ' <span class="sp-tag">Closest</span>' : '') +
        (isSug ? '<br><span class="small">Rova suggests' + (i.why ? ': ' + e(i.why) : '') + '</span>'
          : '<br><span class="small">' + kq[1] + ' ' + kq[2] + ' · ' + e(whoName(t, i.by)) + ' · ' + e(shortDay(i.date)) + ' to ' + e(shortDay(i.endDate || addDays(i.date, 1))) + ' · ' + nightsWord(nn) + (v && (v.up || v.down || v.maybe) ? ' · 👍 ' + v.up + ' 👎 ' + v.down : '') + (pinned(i) ? '' : ' · no map pin') + '</span>' +
            voteLine(t, i, e) +
            (i.notes ? '<br><span class="small">' + e(i.notes) + '</span>' : '') +
            (idea && up ? (i.voteAsk ? (!voteOpen(i) ? '' : '<div class="sp-votes" role="group" aria-label="Votes">' + [[1, '👍'], [0, '🤔'], [-1, '👎']].map(function (q) { return '<button type="button" class="pill" data-sp-vote="' + q[0] + '">' + q[1] + '</button>'; }).join('') + '</div>') : mine(i) ? '<br><button type="button" class="link small" data-sp-ask>Ask the group to vote</button>' : '') : '')) + '</td>' +
        '<td>' + (km != null ? fmtDist(km) : isSug ? '<span class="small">–</span>' : pending.pinFor === i.id ? '<span class="small">📍 Now tap the map where it is</span>' : '<button type="button" class="link small" data-sp-pinrow>Pin it on the map</button>') + '</td>' +
        '<td>' + (wy.length ? wy.map(function (w) { return '<span class="sp-way" title="' + w[1] + ', an estimated one-way fare">' + w[0] + ' ' + fmtMin(w[2]) + ' <span class="small">(' + w[3] + ')</span></span>'; }).join(' ') : '<span class="small">–</span>') + '</td>' +
        '<td class="sp-cost">' + (isSug ? '<span title="An estimate">' + dollars(pr.n) + '</span> <span class="small">est.</span>'
          : free ? 'Free<span class="small sp-total">with friends or family</span>'
          : '<label class="sp-rate"><input type="number" min="0" step="0.01" inputmode="decimal" data-sp-nightly value="' + (rate || '') + '" placeholder="Price" aria-label="Price a night in ' + e(i.currency || c3) + '"> <span class="small">' + e(i.currency || c3) + ' a night</span></label>' +
            (rate ? '<span class="small sp-total">' + e(x.money(Math.round(rate * nn * 100) / 100, i.currency || c3)) + ' for ' + nightsWord(nn) + '</span>' : '') +
            '<select data-sp-price aria-label="Cost">' + (pr.est ? '<option value="">' + dollars(pr.n) + ' est.</option>' : '') + [1, 2, 3, 4, 5].map(function (q) { return '<option value="' + q + '"' + (!pr.est && pr.n === q ? ' selected' : '') + '>' + dollars(q) + '</option>'; }).join('') + '</select>') + '</td>' +
        '<td>' + (free ? '<span class="small">–</span>' : revCell(t, i)) + (i.url ? '<br><a href="' + e(i.url) + '" target="_blank" rel="noopener noreferrer">' + (free ? 'Link' : 'Website') + '</a>' : '') + '</td>' +
        '<td><ul class="sp-tips">' + stayTips(t, d, i, km, fh).map(function (q) { return '<li>' + e(q) + '</li>'; }).join('') + '</ul></td>' +
        '<td>' + (isSug ? '<button type="button" class="btn small" data-sp-staysug="' + n + '" data-pick="1">Choose</button> <button type="button" class="btn small ghost" data-sp-staysug="' + n + '">Add as option</button>'
          : idea ? '<button type="button" class="btn small" data-sp-staychoose>Choose</button> <button type="button" class="link small" data-sp-archive title="Set aside (kept, never deleted)">Set aside</button>'
            : (RDONE[i.reserve] ? '<span class="pill">Booked</span>' : i.reserve === 'requested' ? '<span class="pill">Rova is booking</span>' : free ? '' : '<button type="button" class="btn small ghost" data-sp-rbook>Have Rova book</button>') +
              ' <button type="button" class="link small" data-sp-stayunpick>Back to options</button>') + '</td></tr>'; };
    var legend = members(t).map(function (m) { return '<span class="sp-key"><span class="sp-dot" style="--c:' + colorOf(t, m.who) + '"></span> ' + e(first(m)) + '</span>'; }).join(' ');
    setTimeout(function () { mapUpdate(t, d, 'stay', STAY, opts, sug, null, null); }, 0);
    return '<section class="sp-pend sp-fill sp-stay" data-sp-fill aria-label="Choose where to stay"><div class="sp-fill-h"><b>Day ' + (k + 1) + ' · ' + e(dayDate(d)) + ' · Where to stay</b>' +
      '<button type="button" class="btn small ghost" data-sp-pclose>Close</button></div>' +
      '<p class="sp-stay-top">' + (chosen ? '<span class="sp-tag on">✓ ' + e(chosen.name) + ' · ' + e(shortDay(chosen.date)) + ' to ' + e(shortDay(chosen.endDate || addDays(chosen.date, 1))) + '</span>' : '<span class="sp-tag warn">No stay chosen for this night</span>') +
        '<span class="sp-tag">' + no + ' option' + (no === 1 ? '' : 's') + ' to compare</span>' + (asked ? '<span class="sp-tag">' + asked + ' out for a vote</span>' : '') +
        '<span class="sp-tag">' + (open ? nightsWord(open) + ' of the trip still open' : 'Every night of the trip has a stay') + '</span></p>' +
      '<div class="sp-fill-b"><div class="sp-fill-map"><div id="sp-map-slot" class="sp-map"></div>' +
      '<p class="small sp-map-key"><span class="sp-key"><span class="sp-dot sug"></span> Rova\'s suggestions</span> ' + legend + '</p></div>' +
      '<form class="sp-fill-f sp-stay-f" data-sp-addstay><b class="sp-f-h">Add a stay to compare</b>' +
      '<div class="sp-kinds" role="radiogroup" aria-label="Kind of stay">' + SKIND.filter(function (q) { return !q[3]; }).map(kindChip(kd)).join('') +
        '<details class="sp-kind-more"' + (SKIND.some(function (q) { return q[3] && q[0] === kd; }) ? ' open' : '') + '><summary>More</summary>' + SKIND.filter(function (q) { return q[3]; }).map(kindChip(kd)).join('') + '</details></div>' +
      '<label class="sp-f">Name<input name="name" placeholder="Hotel, rental or whose place" maxlength="80" required value="' + e(dr.name || '') + '"></label>' +
      '<label class="sp-f">Area or address (optional)<input name="place" placeholder="Shinjuku, or a street address" maxlength="120" value="' + e(dr.place || '') + '"></label>' +
      '<div class="sp-f2"><label class="sp-f">Nights from ' + e(shortDay(d)) + '<select name="nights">' + Array.apply(null, Array(Math.min(left, 30))).map(function (_, n) { return '<option value="' + (n + 1) + '"' + (n + 1 === nights ? ' selected' : '') + '>' + (n + 1) + '</option>'; }).join('') + '</select></label>' +
        '<label class="sp-f">Price a night (' + e(c3) + ')<input name="nightly" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" value="' + e(dr.nightly || '') + '"' + (kd === 'friends' ? ' disabled' : '') + '></label></div>' +
      '<label class="sp-f">Note (optional)<input name="notes" placeholder="Breakfast included, free cancellation until…" maxlength="200" value="' + e(dr.notes || '') + '"></label>' +
      '<p class="small sp-stay-sum" data-sp-staysum aria-live="polite">' + e(staySum(t, d, { nights: nights, nightly: dr.nightly, kind: kd })) + '</p>' +
      '<span class="small" data-sp-pinnote>' + (pending.pin ? PINNED : (pending.note ? e(pending.note) : 'Tap the map to pin it')) + '</span>' +
      '<span class="sp-fill-btns"><button class="btn small">Add option</button><button type="button" class="btn small ghost" data-sp-stayvote>Add and vote</button>' + voteBySel() + '</span></form></div>' +
      '<div class="sp-opts-wrap"><table class="sp-opts"><thead><tr><th scope="col">Stay</th><th scope="col">From the centre</th><th scope="col">Ways there</th><th scope="col">Cost</th><th scope="col">Reviews</th><th scope="col">Timing tips</th><th scope="col">Booking</th></tr></thead><tbody>' +
      opts.map(function (i) { return row(i, false); }).join('') + sug.map(function (g, n) { return row(g, true, n); }).join('') +
      (busy ? '<tr><td colspan="7" class="small">Looking for stays nearby…</td></tr>' : !opts.length && !sug.length ? '<tr><td colspan="7" class="small">No options yet.</td></tr>' : '') + '</tbody></table></div></section>'; }
  var PAL = ['#7c3aed', '#0b7a75', '#d9480f', '#1971c2', '#c2255c', '#5c940d', '#e67700', '#495057'];
  function members(t) { var G = TA.group; return G && G.travellers ? G.travellers(t) : [{ who: me(), name: 'You', me: true }]; }
  function colorOf(t, who) { who = who || me(); var k = -1; members(t).forEach(function (q, n) { if (q.who === who) k = n; });
    if (k < 0) { k = 0; String(who).split('').forEach(function (c) { k = (k * 31 + c.charCodeAt(0)) % 997; }); } return PAL[k % PAL.length]; }
  function firstOf(n) { n = String(n || '').replace(/^@/, '').trim().split(/[\s._-]+/)[0] || ''; return n ? n.charAt(0).toUpperCase() + n.slice(1) : ''; }
  function first(m) { var T = TA.traveler, f = '';
    if (m.me) f = firstOf(T && T.me ? T.me().name : '') || (m.name !== 'You' ? firstOf(m.name) : '');
    else f = (m.who.charAt(0) === '@' && T && T.friendName ? firstOf(T.friendName(m.who.slice(1))) : '') || firstOf(m.name);
    return f || (m.me ? 'You' : m.name); }
  function whoName(t, who) { who = who || me(); var q = members(t).filter(function (m) { return m.who === who; })[0]; return q ? first(q) : firstOf(who) || String(who); }
  function pinned(i) { return !!i && i.lat != null && i.lat !== '' && i.lon != null && i.lon !== ''; }
  function stayOn(t, d) { var its = stayItems(t).filter(function (i) { return i.plan !== 'idea'; });
    return its.filter(function (i) { return i.date <= d && (i.endDate ? d < i.endDate : d === i.date); })[0] || its.filter(function (i) { return i.endDate === d; })[0] || null; }
  function optionsOf(t, d, s) { return spotsOf(t).filter(function (i) { return i.date === d && i.slot === s; }).sort(function (a, b) { return (a.plan === 'idea') - (b.plan === 'idea') || score(t, b) - score(t, a); }); }
  function gap(a, b) { var x = X(), pa = pinned(a) ? ['', +a.lat, +a.lon] : null, pb = pinned(b) ? ['', +b.lat, +b.lon] : null;
    if (!pa || !pb) { var ca = a && a.place && x.place(a.place), cb = b && b.place && x.place(b.place); if (ca && cb && x.haversine(ca, cb) > 15) { pa = ca; pb = cb; } else return null; }
    return x.haversine(pa, pb) * 1.33; }
  function mins(km, how) { var mi = km * 0.621371; return Math.max(1, Math.round(how === 'walk' ? mi / 3 * 60 : how === 'transit' ? (mi > 15 ? mi / 30 * 60 + 15 : mi / 12 * 60 + 8) : mi > 15 ? mi / 45 * 60 + 15 : mi / 15 * 60 + 5)); }
  function fmtMin(m) { return m >= 60 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '') : m + ' min'; }
  function fmtDist(km) { var u = X().unit && X().unit() === 'km', d = u ? km : km * 0.621371; return (d < 10 ? Math.round(d * 10) / 10 : Math.round(d)) + (u ? ' km' : ' mi'); }
  function ways(km) { if (km == null) return []; var mi = km * 0.621371, out = [];
    if (mi <= 5) out.push(['🚶', 'Walk', mins(km, 'walk'), 'free']); if (mi >= 0.25) out.push(['🚇', 'Transit', mins(km, 'transit'), '~$3']);
    out.push(['🚕', 'Taxi or car', mins(km, 'car'), '~$' + Math.max(8, Math.round(4 + 2.5 * mi))]);
    return out.sort(function (a, b) { return a[2] - b[2]; }); }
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
  var PRICE_BY = { breakfast: 1, landmarks: 1, lunch: 2, drinks: 2, bars: 2, museums: 2, sightseeing: 2, activities: 2, misc: 2, dinner: 3, restaurants: 3, clubs: 3 };
  function price(i, ty) { if (+i.price >= 1 && +i.price <= 5) return { n: +i.price, est: false };
    var n = (i.name + ' ' + (i.notes || '') + ' ' + (i.why || '')).toLowerCase(), st = (n.match(/★/g) || []).length;
    if (st >= 2) return { n: 5, est: true }; if (st === 1) return { n: 4, est: true }; if (/bib gourmand/.test(n)) return { n: 2, est: true };
    var c = +i.cost; if (c > 0 && (!i.currency || i.currency === 'USD')) return { n: c < 15 ? 1 : c < 30 ? 2 : c < 60 ? 3 : c < 120 ? 4 : 5, est: true };
    var k = (typeOf(i) || ty || {}).id; return PRICE_BY[k] ? { n: PRICE_BY[k], est: true } : null; }
  function dollars(n) { return '$$$$$'.slice(0, n); }
  function otUrl(t, i, d, s, c) { var at = pinned(i) ? [+i.lat, +i.lon] : c ? [c[1], c[2]] : null, tm = SLOT[s] && /^\d\d:\d\d$/.test(SLOT[s].time) ? SLOT[s].time : '19:00';
    return 'https://www.opentable.com/s?term=' + encodeURIComponent(i.name) + '&covers=' + Math.max(1, Math.min(20, 1 + goers(t))) + (d ? '&dateTime=' + encodeURIComponent(d + 'T' + tm) : '') + (at ? '&latitude=' + (+at[0]).toFixed(4) + '&longitude=' + (+at[1]).toFixed(4) : ''); }
  // Reviews (Logan 2026-12-09 03:48Z and 03:52Z, "1 and 2"): stars out of 5 from the ratings given in Traveler Ai, the
  // count in ( ) as a link that opens a pop-out with the top Google reviews (Places UI Kit, counted and stopped at the
  // free amount by the google-gate function) above the Traveler Ai reviews.
  // Description, Menu and Hours (Logan 2026-12-09 03:58Z): what the place is, a Menu link that opens the menu or pictures
  // in a pop-out, and the opening hours alone in a narrow column.
  function aboutOf(i, ty) { if (i.about) return i.about; var w = String(i.why || '').replace(/^For you( · )?/, '').replace(/^Nearby(: )?/, '').replace(/ · OpenStreetMap$/, '').split(' · ').filter(function (q) { return q && !/^\$+$/.test(q); }).join(', ');
    if (!w && i.tags && i.tags.length) w = i.tags.filter(function (q) { return q.charAt(0) !== '$'; }).slice(0, 3).join(', ');
    w = w || (ty && ty.label) || ''; return w ? w.charAt(0).toUpperCase() + w.slice(1) : ''; }
  // Logan 2026-12-09 06:18Z "show the hours as am and pm": 07:00-22:00 reads 7 AM–10 PM, 07:30 reads 7:30 AM, 24:00 midnight.
  function hrs12(q) { return String(q).replace(/\b(\d{1,2}):(\d{2})\b/g, function (all, h, m) { h = +h % 24; return (h % 12 || 12) + (m === '00' ? '' : ':' + m) + ' ' + (h < 12 ? 'AM' : 'PM'); })
      .replace(/(AM|PM)\s*-\s*(?=\d)/g, '$1–'); }
  function hoursCell(i, e) { var h = String(i.hours || '').trim(); return h ? h.split(/\s*;\s*/).filter(Boolean).map(function (q) { return '<span class="sp-hr">' + e(hrs12(q)) + '</span>'; }).join('') : '<span class="small">–</span>'; }
  function menuCell(t, i) { var e = X().esc; return '<button type="button" class="link sp-menu" data-sp-menu="' + e(i.name) + '" data-place="' + e(i.place || t.destination || '') + '"' + (i.lat != null ? ' data-lat="' + e(i.lat) + '" data-lon="' + e(i.lon) + '"' : '') +
      (i.menu ? ' data-menu="' + e(i.menu) + '"' : '') + (i.url ? ' data-web="' + e(i.url) + '"' : '') + '>Menu</button>'; }
  function menuOpen(t, b) { var e = X().esc, q = { name: b.dataset.spMenu, place: b.dataset.place || '', lat: b.dataset.lat, lon: b.dataset.lon }, m = b.dataset.menu, w = b.dataset.web;
    var dlg = popDlg(); dlg.innerHTML = '<div class="sp-revdlg-in"><div class="sp-revdlg-h"><b>Menu · ' + e(q.name) + '</b><button type="button" class="btn small ghost" data-sp-revclose>Close</button></div>' +
      (m || w ? '<p>' + (m ? '<a href="' + e(m) + '" target="_blank" rel="noopener noreferrer">Open the menu</a>' : '') + (m && w ? ' · ' : '') + (w ? '<a href="' + e(w) + '" target="_blank" rel="noopener noreferrer">Their website</a>' : '') + '</p>' : '') +
      '<h3>Pictures of the menu and the place</h3><div class="sp-revg"></div></div>';
    if (dlg.showModal) { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    googleBox(dlg.querySelector('.sp-revg'), t, q, 'media'); }
  function popDlg() { var dlg = document.getElementById('sp-revdlg'); if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'sp-revdlg'; dlg.className = 'sp-revdlg'; document.body.appendChild(dlg);
      dlg.addEventListener('click', function (ev) { if (ev.target === dlg || ev.target.closest('[data-sp-revclose]')) dlg.close(); }); } return dlg; }
  function revKey(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9À-￿]+/g, ' ').trim(); }
  function revsOf(name) { var k = revKey(name), x = X(); return k ? (x.db.items || []).filter(function (j) { return /^[1-5]$/.test(String(j.rating || '')) && revKey(j.name) === k; }) : []; }
  // Tabelog (Logan 2026-12-21 00:34Z, "add ... tablelog for japan reviews"): Tabelog has no public API and its terms bar
  // copying or storing its content, so a place in Japan gets a link to its Tabelog page (found through a Google search of
  // tabelog.com) and the traveller may type the Tabelog score they saw; nothing is read from Tabelog by the site.
  function inJapan(q) { var la = +q.lat, lo = +q.lon; return /\bjapan\b|日本/i.test(String(q.place || '')) || (q.lat != null && q.lat !== '' && la >= 24 && la <= 46 && lo <= 154 && (la < 30.5 ? lo >= 122.9 && lo <= 132 : la <= 41.3 ? lo >= 129.2 : lo >= 139.3)); }   // Nansei islands, then Kyushu to Honshu (not Busan), then Hokkaido (not Vladivostok)
  function tabelogUrl(q) { return 'https://www.google.com/search?q=' + encodeURIComponent('site:tabelog.com ' + q.name + ' ' + String(q.place || '').split(',')[0]); }
  function tblScore(v) { var n = Math.round(+String(v == null ? '' : v).replace(',', '.') * 100) / 100; return n >= 1 && n <= 5 ? n.toFixed(2) : ''; }
  function tblOf(name) { var k = revKey(name), x = X(), best = null; if (k) (x.db.items || []).forEach(function (j) { if (tblScore(j.tabelog) && revKey(j.name) === k && (!best || String(j.tabelogAt || '') > String(best.tabelogAt || ''))) best = j; }); return best ? tblScore(best.tabelog) : ''; }
  function starRow(avg) { var r = Math.round(avg), out = ''; for (var q = 1; q <= 5; q++) out += q <= r ? '★' : '☆'; return out; }
  function revCell(t, i) { var x = X(), e = x.esc, rs = revsOf(i.name), avg = rs.length ? rs.reduce(function (a, j) { return a + +j.rating; }, 0) / rs.length : 0;
    return '<span class="sp-rev"><span class="sp-stars" role="img" aria-label="' + (rs.length ? (Math.round(avg * 10) / 10) + ' of 5 stars' : 'No ratings yet') + '">' + starRow(avg) + '</span> ' +
      '<button type="button" class="link sp-revn" data-sp-reviews="' + e(i.name) + '" data-place="' + e(i.place || t.destination || '') + '"' + (i.lat != null ? ' data-lat="' + e(i.lat) + '" data-lon="' + e(i.lon) + '"' : '') +
      ' aria-label="' + rs.length + ' review' + (rs.length === 1 ? '' : 's') + ', open the reviews">(' + rs.length + ')</button>' + (function (tb) { return tb ? ' <span class="sp-tbl" title="The Tabelog score you typed">Tabelog ' + tb + '</span>' : ''; })(tblOf(i.name)) + '</span>'; }
  var gm = { load: null, ids: {} };
  function gmLoad(key) { if (gm.load) return gm.load; gm.load = new Promise(function (ok, no) { var s = document.createElement('script');
      s.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(key) + '&v=weekly&libraries=places&loading=async&callback=__taGm';
      window.__taGm = function () { ok(window.google); }; s.onerror = function () { gm.load = null; no(new Error('Google did not load')); }; s.async = true; document.head.appendChild(s); });
    return gm.load; }
  function googleBox(box, t, q, mode) { var A = TA.account, link = '<p class="small"><a href="' + X().esc(mode === 'media' ? googleUrl(t, { name: q.name + ' menu', place: q.place }) : googleUrl(t, q)) + '" target="_blank" rel="noopener noreferrer">' + (mode === 'media' ? 'See the menu pictures on Google Maps' : 'Open the Google reviews') + '</a></p>';
    if (!A || !A.call) { box.innerHTML = link; return; }
    box.innerHTML = '<p class="small">Loading from Google…</p>';
    // Google look-ups are for signed-in travellers (each account has a daily share); signed out, the Google link shows instead
    (A.fresh ? A.fresh() : Promise.resolve(null)).then(function (s) { if (!s) { box.innerHTML = link + '<p class="small">Sign in to see Google reviews and pictures here.</p>'; return Promise.reject(null); }
      return A.call('/functions/v1/google-gate', { method: 'POST', body: { sku: 'places_query' } }, s.token); }).then(function (r) { var d = r && (r.data || r); if (!d || !d.on || !d.key) throw new Error(d && d.why || 'off');
      return gmLoad(d.key).then(function (g) { return g.maps.importLibrary('places'); }).then(function (P) { var k = revKey(q.name + '|' + q.place);
        if (gm.ids[k]) return gm.ids[k];
        var req = { textQuery: q.name + ', ' + q.place, fields: ['id'], maxResultCount: 1 }; if (q.lat != null) req.locationBias = { lat: +q.lat, lng: +q.lon };
        return P.Place.searchByText(req).then(function (res) { var p = res.places && res.places[0]; if (!p) throw new Error('none'); return (gm.ids[k] = p.id); }); }); })
      .then(function (id) { box.innerHTML = '<gmp-place-details><gmp-place-details-place-request place="' + X().esc(id) + '"></gmp-place-details-place-request>' + (mode === 'media' ? '<gmp-place-media lightbox-preferred></gmp-place-media>' : '<gmp-place-rating></gmp-place-rating><gmp-place-reviews></gmp-place-reviews>') + '<gmp-place-attribution light-scheme-color="gray" dark-scheme-color="white"></gmp-place-attribution></gmp-place-details>' + link; })
      .catch(function (err) { if (err !== null) box.innerHTML = link; }); }
  function reviewsOpen(t, b) { var x = X(), e = x.esc, q = { name: b.dataset.spReviews, place: b.dataset.place || '', lat: b.dataset.lat, lon: b.dataset.lon }, jp = inJapan(q), rs = revsOf(q.name).slice().sort(function (a, c) { return +c.rating - +a.rating; });
    var dlg = popDlg(); dlg.innerHTML = '<div class="sp-revdlg-in"><div class="sp-revdlg-h"><b>' + e(q.name) + '</b><button type="button" class="btn small ghost" data-sp-revclose>Close</button></div>' +
      '<h3>Google reviews</h3><div class="sp-revg"></div>' + (jp ? '<h3>Tabelog</h3><p class="small"><a href="' + e(tabelogUrl(q)) + '" target="_blank" rel="noopener noreferrer">Find it on Tabelog</a>, Japan\'s own restaurant reviews. Scores run from 3.0 to about 4.5; 3.5 and up is very good.' + (tblOf(q.name) ? ' Score you typed: <b>' + e(tblOf(q.name)) + '</b>.' : '') + '</p>' : '') + '<h3>Traveler Ai reviews</h3>' +
      (rs.length ? '<ul class="sp-revlist">' + rs.map(function (j) { return '<li><span class="sp-stars">' + starRow(+j.rating) + '</span> <span class="small">' + e(whoName(t, j.by)) + ((j.reviewed || j.date) ? ' · ' + e(x.fmtDate(String(j.reviewed || j.date).slice(0, 10))) : '') + '</span>' + ((j.review || j.notes) ? '<br>' + e(j.review || j.notes) : '') + '</li>'; }).join('') + '</ul>'
        : '<p class="small">No ratings in Traveler Ai yet. Rate it after your visit and it shows here.</p>') + '</div>';
    var ri = item(b), own = ri && mine(ri) ? ri : revsOf(q.name).filter(function (j) { return mine(j) && j.tripId === t.id; })[0] || null, ty = ri ? typeOf(ri) : openType() || BY[pending && pending.type];
    dlg.querySelector('.sp-revdlg-in').insertAdjacentHTML('beforeend', '<form class="sp-myrev" data-sp-myrev><h3>Your review</h3><div class="sp-rate5" role="radiogroup" aria-label="Your stars">' +
      [1, 2, 3, 4, 5].map(function (n) { return '<label><input type="radio" name="stars" value="' + n + '"' + (own && +own.rating === n ? ' checked' : '') + (jp ? '' : ' required') + '><span aria-hidden="true">★</span><span class="sr">' + n + ' of 5</span></label>'; }).join('') + '</div>' +
      '<textarea name="text" maxlength="500" rows="3" placeholder="What was it like?" aria-label="Your review">' + e(own && own.review || '') + '</textarea>' + (jp ? '<label class="small sp-tblin">Tabelog score <input name="tabelog" inputmode="decimal" maxlength="4" pattern="[1-5]([.,][0-9]{1,2})?" placeholder="3.58" value="' + e(own && tblScore(own.tabelog) || '') + '"></label>' : '') + '<p><button type="submit" class="btn small">Save review</button> <span class="small" data-sp-myrevok></span></p></form>');
    dlg.querySelector('[data-sp-myrev]').addEventListener('submit', function (ev) { ev.preventDefault(); var f = ev.target, n = +(f.elements.namedItem('stars').value || 0), tf = f.elements.namedItem('tabelog'); if ((n < 1 || n > 5) && !(tf && tblScore(tf.value))) return;
      var tgt = own; if (!tgt) { if (!ty) return; tgt = addSpot(t, ty, { name: q.name, place: q.place, lat: q.lat, lon: q.lon }); if (!tgt) return; tgt.archived = true; tgt.reviewOnly = true; }
      if (n >= 1 && n <= 5) tgt.rating = String(n); tgt.review = String(f.elements.namedItem('text').value || '').trim().slice(0, 500); if (tf) { var tb = tblScore(tf.value); if (tb !== tblScore(tgt.tabelog)) { tgt.tabelog = tb; tgt.tabelogAt = tb ? new Date().toISOString() : ''; } } tgt.reviewed = new Date().toISOString(); tgt.by = tgt.by || me();
      x.save(); x.render(); show(cur); reviewsOpen(t, b.isConnected ? b : wrap.querySelector('[data-sp-reviews="' + (window.CSS && CSS.escape ? CSS.escape(q.name) : q.name) + '"]') || b);
      var ok = document.querySelector('#sp-revdlg [data-sp-myrevok]'); if (ok) ok.textContent = 'Saved.'; });
    if (dlg.showModal) { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    googleBox(dlg.querySelector('.sp-revg'), t, q); }
  function googleUrl(t, i) { return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(i.name + ', ' + (i.place || t.destination || '')); }
  var OSMS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'], osmAt = 0, NEAR_R = 1500, NEAR_WIDE = 4000, near = {}, nearBusy = {}, nearFail = {};
  var NEAR_Q = { breakfast: [['amenity', 'cafe'], ['shop', 'bakery']], lunch: [['amenity', 'restaurant|fast_food|food_court']], dinner: [['amenity', 'restaurant']], restaurants: [['amenity', 'restaurant']],
    drinks: [['amenity', 'bar|pub|cafe']], bars: [['amenity', 'bar|pub|biergarten']], clubs: [['amenity', 'nightclub']], museums: [['tourism', 'museum|gallery']],
    landmarks: [['historic', 'monument|castle|memorial|ruins|archaeological_site'], ['tourism', 'attraction']], sightseeing: [['tourism', 'viewpoint|attraction']],
    activities: [['leisure', 'park|garden|water_park'], ['tourism', 'zoo|aquarium|theme_park']], misc: [['tourism', 'attraction']], stay: [['tourism', 'hotel|hostel|guest_house|apartment|motel']] };
  function osmAsk(q, n) { var at = (osmAt + n) % OSMS.length, ac = window.AbortController ? new AbortController() : null; if (ac) setTimeout(function () { ac.abort(); }, 10000);
    return fetch(OSMS[at], { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, credentials: 'omit', referrerPolicy: 'no-referrer', signal: ac ? ac.signal : undefined })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      .then(function (j) { if (j && Array.isArray(j.elements)) { osmAt = at; return j; } return n + 1 < OSMS.length ? osmAsk(q, n + 1) : null; }); }
  var WIKI = 'https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*&generator=geosearch&ggsradius=10000&ggslimit=200&prop=coordinates|description|info&colimit=200&ggscoord=';
  var LANDMARK = 'temple|shrine|castle|palace|monument|memorial|cathedral|church|mosque|basilica|historic|landmark|crossing|bridge|gate|statue|ruins|observation|tower';
  var WIKI_FIT = { museums: new RegExp('museum|gallery', 'i'), landmarks: new RegExp(LANDMARK, 'i'),
    sightseeing: new RegExp(LANDMARK + '|garden|park\\b|viewpoint|street|market|district|skyscraper|square|museum', 'i'),
    activities: /park\b|garden|zoo|aquarium|amusement|theme park|stadium|arena|theatre|theater|onsen|beach|market|museum/i, misc: new RegExp(LANDMARK + '|garden|park\\b|museum|market|zoo|aquarium|theatre', 'i') };
  var WIKI_NOT = /station|school|universit|college|company|hospital|embassy|\bline\b|railway|road|bank|office|agency|corporation|incident|bombing|olympic|championship|festival|\barea\b|demolished|former|defunct|\bward\b|hotel|apartment|residential|headquarters|cemetery|prison|court\b|consulate|ministry/i;
  var wiki = {}, wikiBusy = {};
  function wikiNear(ty, c) { if (!ty || !c || !WIKI_FIT[ty.id] || window.TA_DEMO || !window.fetch) return []; var k = (+c[1]).toFixed(2) + ',' + (+c[2]).toFixed(2), x = X();
    if (!wiki[k]) { if (!wikiBusy[k]) { wikiBusy[k] = 1; var ac = window.AbortController ? new AbortController() : null; if (ac) setTimeout(function () { ac.abort(); }, 10000);
        fetch(WIKI + (+c[1]).toFixed(4) + '|' + (+c[2]).toFixed(4), { credentials: 'omit', referrerPolicy: 'no-referrer', signal: ac ? ac.signal : undefined }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
          .then(function (j) { var pages = j && j.query && Array.isArray(j.query.pages) ? j.query.pages : null; delete wikiBusy[k]; if (!pages) { wiki[k] = []; setTimeout(function () { if (wiki[k] && !wiki[k].length) delete wiki[k]; }, 60000); }
            else wiki[k] = pages.map(function (p) { var co = p.coordinates && p.coordinates[0], d = String(p.description || ''); if (!co || !p.title || !d || WIKI_NOT.test(d)) return null;
              return { name: String(p.title).replace(/ \([^)]*\)$/, '').slice(0, 80), d: d.slice(0, 120), lat: Math.round(co.lat * 1e5) / 1e5, lon: Math.round(co.lon * 1e5) / 1e5, w: +p.length || 0,
                url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(String(p.title).replace(/ /g, '_')) }; }).filter(Boolean);
            if (pending && pending.slot !== 'stay' && cur && /^#plan\//.test(location.hash)) { keepDraft(); show(cur); } }); }
      return []; }
    return wiki[k].filter(function (p) { return WIKI_FIT[ty.id].test(p.d); }).map(function (p) { var km = x.haversine(c, ['', p.lat, p.lon]); return { p: p, s: p.w / (1 + km / 3) }; })
      .sort(function (a, b) { return b.s - a.s; }).slice(0, 6).map(function (q) { var p = q.p;
        return { name: p.name, place: c[0] || '', lat: p.lat, lon: p.lon, url: p.url, why: p.d.charAt(0).toUpperCase() + p.d.slice(1), from: 'wiki' }; }); }
  function wikiState(ty, c) { return ty && c && WIKI_FIT[ty.id] && wikiBusy[(+c[1]).toFixed(2) + ',' + (+c[2]).toFixed(2)] ? 'busy' : ''; }
  function nearby(ty, c) { if (!ty || !c || !NEAR_Q[ty.id] || window.TA_DEMO || !window.fetch) return [];
    var k = ty.id + '|' + (+c[1]).toFixed(2) + ',' + (+c[2]).toFixed(2); if (near[k]) return near[k]; if (nearBusy[k] || nearFail[k] >= 2) return []; nearBusy[k] = 1; nearGet(ty, c, k, NEAR_R, []); return []; }
  function nearGet(ty, c, k, rad, prev) {
    var lat = (+c[1]).toFixed(4), lon = (+c[2]).toFixed(4), q = '[out:json][timeout:20];(' + NEAR_Q[ty.id].map(function (f) { return 'nwr(around:' + rad + ',' + lat + ',' + lon + ')[name][' + f[0] + '~"^(' + f[1] + ')$"];'; }).join('') + ');out center 60;';
    osmAsk(q, 0).then(function (j) {
        var again = function () { if (pending && (pending.slot === 'stay') === (ty.id === 'stay') && cur && /^#plan\//.test(location.hash)) { keepDraft(); show(cur); } };
        if ((!j || !Array.isArray(j.elements)) && prev.length) { near[k] = prev; delete nearBusy[k]; return again(); }
        if (!j || !Array.isArray(j.elements)) { nearFail[k] = (nearFail[k] || 0) + 1; if (nearFail[k] >= 2) { delete nearBusy[k]; setTimeout(function () { delete nearFail[k]; }, 60000); return again(); } return void setTimeout(function () { delete nearBusy[k]; again(); }, 2000); }
        var x = X(), seen = {}, list = ((j && j.elements) || []).map(function (el) { var g = el.tags || {}, la = el.lat != null ? el.lat : el.center && el.center.lat, lo = el.lon != null ? el.lon : el.center && el.center.lon;
          var nm = g['name:en'] || g.name; if (!nm || la == null || seen[nm.toLowerCase()]) return null; seen[nm.toLowerCase()] = 1;
          var web = g.website || g['contact:website'] || '', kind = (g.cuisine || g.tourism || g.historic || g.leisure || g.amenity || '').split(';')[0].replace(/_/g, ' ');
          return { name: String(nm).slice(0, 80), place: [g['addr:street'] ? (g['addr:housenumber'] ? g['addr:housenumber'] + ' ' : '') + g['addr:street'] : '', c[0]].filter(Boolean).join(', ').slice(0, 120),
            lat: Math.round(la * 1e5) / 1e5, lon: Math.round(lo * 1e5) / 1e5, url: /^https:\/\//.test(web) ? web.slice(0, 300) : '', hours: String(g.opening_hours || '').slice(0, 80), menu: /^https:\/\//.test(g['website:menu'] || g['menu:url'] || '') ? String(g['website:menu'] || g['menu:url']).slice(0, 300) : '',
            why: 'Nearby' + (kind ? ': ' + kind : '') + ' · OpenStreetMap', from: 'osm', d: x.haversine(c, ['', la, lo]) + (web ? 0 : 0.3) + (g.opening_hours ? 0 : 0.2) + (g.wikidata ? -0.3 : 0) }; }).filter(Boolean);
        var had = {}; prev.forEach(function (g) { had[g.name.toLowerCase()] = 1; }); list = prev.concat(list.filter(function (g) { return !had[g.name.toLowerCase()]; }));
        if (list.length < 3 && rad === NEAR_R) return nearGet(ty, c, k, NEAR_WIDE, list);
        near[k] = list.sort(function (a, b) { return a.d - b.d; }).slice(0, 5); delete nearBusy[k];
        again(); }); }
  var PINNED = '📍 Pinned on the map <button type="button" class="link small" data-sp-unpin>Remove pin</button>';
  var EATS = /^(breakfast|lunch|dinner|restaurants|drinks|bars)$/, EAT_MEAL = { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner', drinks: 'drinks', bars: 'drinks' }, EAT_R = 3, EAT_FAR = 15;
  var eat = { cuisine: '', price: '', stars: '', bib: false, green: false }, mai = {}, maiBusy = {};
  function maiKey(c) { return (+c[1]).toFixed(2) + ',' + (+c[2]).toFixed(2); }
  function mapAi(ty, c) { if (!ty || !c || !EATS.test(ty.id) || !TA.eats || window.TA_DEMO || !window.fetch) return null; var k = maiKey(c);
    if (k in mai) return mai[k]; if (!maiBusy[k]) { maiBusy[k] = 1; TA.eats.cityAt(+c[1], +c[2]).then(function (j) { mai[k] = j && Array.isArray(j.places) && j.places.length ? j : null; }, function () { mai[k] = null; })
      .then(function () { delete maiBusy[k]; if (pending && pending.slot !== 'stay' && cur && /^#plan\//.test(location.hash)) { keepDraft(); show(cur); } }); }
    return null; }
  function cuisines(p) { return String(p.cuisine || '').split(/[,;]/).map(function (q) { return q.trim().toLowerCase(); }).filter(Boolean); }
  function eatOk(p, ty) { var m = EAT_MEAL[ty.id];
    return (!m || !Array.isArray(p.meals) || p.meals.indexOf(m) >= 0) && (ty.id !== 'bars' || p.kind === 'bar') && (!eat.cuisine || cuisines(p).indexOf(eat.cuisine.toLowerCase()) >= 0) &&
      (!eat.price || String(p.price || '') === eat.price) && (!eat.stars || +p.stars >= +eat.stars) && (!eat.bib || p.bib) && (!eat.green || p.green); }
  function eatWord(s) { s = String(s || '').replace(/_/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); }
  function eatSug(j, ty, c) { var x = X();
    var all = j.places.filter(function (p) { return p && p.name && isFinite(+p.lat) && isFinite(+p.lon) && eatOk(p, ty); }).map(function (p) { var km = x.haversine(c, ['', +p.lat, +p.lon]); return { p: p, km: km, s: km - 2 * (+p.rank || 0) }; })
      .filter(function (q) { return q.km <= EAT_FAR; }); var close = all.filter(function (q) { return q.km <= EAT_R; });
    return (close.length >= 3 ? close : all).sort(function (a, b) { return a.s - b.s; }).map(function (q) { var p = q.p, marks = [p.stars ? '★'.repeat(Math.min(3, +p.stars)) + ' Michelin' : '', p.bib ? 'Bib Gourmand' : '', p.green ? 'green star' : ''].filter(Boolean);
        return { name: String(p.name).slice(0, 80), place: [j.city, j.country].filter(Boolean).join(', ').slice(0, 120), lat: Math.round(+p.lat * 1e5) / 1e5, lon: Math.round(+p.lon * 1e5) / 1e5,
          url: /^https:\/\//.test(p.url || '') ? String(p.url).slice(0, 300) : '', hours: String(p.hours || '').slice(0, 80), menu: /^https:\/\//.test(p.menu || '') ? String(p.menu).slice(0, 300) : '', mapId: String(p.id || '').slice(0, 40), price: +p.price >= 1 && +p.price <= 4 ? +p.price : '',
          why: marks.concat(cuisines(p).slice(0, 2).map(eatWord), p.price ? ['$'.repeat(Math.max(1, Math.min(4, +p.price)))] : []).join(' · '), notes: marks.join(', '), from: 'mapai' }; }); }
  function eatBar(j) { var e = X().esc, f = j.filters || {}, has = function (o) { return o && typeof o === 'object' && Object.keys(o).length; };
    var sel = function (k, any, o, word) { return has(o) ? '<select data-sp-eat="' + k + '" aria-label="' + any + '"><option value="">' + any + '</option>' + Object.keys(o).map(function (v) { return '<option value="' + e(v) + '"' + (eat[k] === v ? ' selected' : '') + '>' + e(word(v)) + '</option>'; }).join('') + '</select>' : ''; };
    var tog = function (k, label, n) { return n ? '<button type="button" class="btn small' + (eat[k] ? '' : ' ghost') + '" data-sp-eatt="' + k + '" aria-pressed="' + !!eat[k] + '">' + label + '</button>' : ''; };
    return '<div class="sp-filters sp-eatf" role="group" aria-label="Restaurant filter">' + sel('cuisine', 'Any cuisine', f.cuisine, eatWord) + sel('price', 'Any price', f.price, function (v) { return '$'.repeat(Math.max(1, Math.min(4, +v || 1))); }) +
      sel('stars', 'Any stars', f.stars, function (v) { return '★'.repeat(Math.max(1, Math.min(3, +v || 1))) + (+v < 3 ? ' and up' : ''); }) + tog('bib', 'Bib Gourmand', f.bib) + tog('green', 'Green star', f.green) + '</div>'; }
  var IDEAS = { breakfast: ['Cafés', 'Bakeries'], lunch: ['Lunch spots', 'Food markets'], dinner: ['Restaurants', 'Local food'], restaurants: ['Restaurants', 'Cafés'], drinks: ['Cafés', 'Bars'],
    bars: ['Cocktail bars', 'Pubs'], clubs: ['Night clubs'], museums: ['Museums', 'Galleries'], landmarks: ['Landmarks', 'Historic sites'], sightseeing: ['Viewpoints', 'Things to do'],
    activities: ['Parks and gardens', 'Things to do'], misc: ['Things to do'] };
  function ideas(t, ty, hotel) { var where = hotel ? hotel.name : t.destination || '', out = [];
    if (ty.id === 'breakfast' && hotel) out.push({ name: 'Breakfast at ' + hotel.name, place: hotel.place || '', lat: pinned(hotel) ? +hotel.lat : null, lon: pinned(hotel) ? +hotel.lon : null, why: 'Check whether your booking includes it', from: 'idea' });
    return where ? out.concat((IDEAS[ty.id] || []).map(function (n) { return { name: n + ' near ' + where, place: '', why: 'Search nearby on Google Maps', from: 'idea' }; })) : out; }
  var find = { list: [], seq: 0, timer: 0, remote: {} };
  function findWhere(t, d) { var h = stayOn(t, d); return h ? h.name : t.destination || 'this place'; }
  function fold(s) { return String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function findPool(t, d) { var c = fillCenter(t, d), out = [], seen = {}; if (!c) return { c: null, list: out }; var a = (+c[1]).toFixed(2) + ',' + (+c[2]).toFixed(2);
    function add(name, place, lat, lon, url, why, mapId) { var k = fold(name); if (!name || seen[k] || !isFinite(+lat) || !isFinite(+lon)) return; seen[k] = 1;
      out.push({ name: String(name).slice(0, 80), place: String(place || '').slice(0, 120), lat: Math.round(+lat * 1e5) / 1e5, lon: Math.round(+lon * 1e5) / 1e5, url: /^https:\/\//.test(url || '') ? String(url).slice(0, 300) : '', why: why || '', mapId: mapId || '' }); }
    var j = mai[maiKey(c)]; if (j) j.places.forEach(function (p) { add(p.name, [j.city, j.country].filter(Boolean).join(', '), p.lat, p.lon, p.url, [p.kind, String(p.cuisine || '').split(/[,;]/)[0]].filter(Boolean).map(eatWord).join(' · '), p.id); });
    (wiki[a] || []).forEach(function (p) { add(p.name, c[0], p.lat, p.lon, p.url, p.d); });
    Object.keys(near).forEach(function (k) { if (k.split('|')[1] === a) near[k].forEach(function (g) { add(g.name, g.place, g.lat, g.lon, g.url, (g.why || '').replace(/ · OpenStreetMap$/, '')); }); });
    if (TA.michelin && TA.michelin.around) try { TA.michelin.around(c, 1).forEach(function (r) { add(r.name, [r.city, r.country].filter(Boolean).join(', '), r.lat, r.lon, '', '★'.repeat(r.stars) + ' Michelin'); }); } catch (e) { }
    return { c: c, list: out }; }
  function findMatch(t, d, q) { var pool = findPool(t, d), x = X(), f = fold(q).trim(); if (f.length < 2 || !pool.c) return [];
    var r = find.remote[(+pool.c[1]).toFixed(2) + ',' + (+pool.c[2]).toFixed(2) + '|' + f] || [], seen = {};
    return pool.list.concat(r).filter(function (g) { var n = fold(g.name); if (seen[n] || n.indexOf(f) < 0) return false; seen[n] = 1; return true; })
      .map(function (g) { var n = fold(g.name); return { g: g, s: (n.indexOf(f) === 0 ? 0 : n.indexOf(' ' + f) >= 0 ? 1 : 2) * 100 + x.haversine(pool.c, ['', g.lat, g.lon]) }; })
      .sort(function (a, b) { return a.s - b.s; }).slice(0, 8).map(function (q2) { return q2.g; }); }
  function findDraw(el, t, d) { var ul = wrap.querySelector('#sp-find-list'), e = X().esc; if (!ul) return; find.list = findMatch(t, d, el.value);
    var q = el.value.trim(), gm = q.length >= 2 ? '<li class="sp-find-g"><a href="' + e(gmapsFind(t, d, q)) + '" target="_blank" rel="noopener noreferrer" data-sp-gmaps>Look up “' + e(q.slice(0, 60)) + '” on Google Maps</a></li>' : '';
    ul.innerHTML = find.list.map(function (g, n) { return '<li role="option"><button type="button" data-sp-findpick="' + n + '"><b>' + e(g.name) + '</b>' + (g.why || g.place ? ' <span class="small">' + e([g.why, g.place].filter(Boolean).join(' · ')) + '</span>' : '') + '</button></li>'; }).join('') + gm;
    ul.hidden = !gm; el.setAttribute('aria-expanded', String(!!gm)); }
  function gmapsFind(t, d, q) { var h = stayOn(t, d), w = h && (h.place || h.name) || t.destination || ''; return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q.slice(0, 80) + (w ? ' near ' + w : '')); }
  function findAsk(t, d, q) { var c = fillCenter(t, d), f = fold(q).trim(); if (!c || f.length < 3 || window.TA_DEMO || !window.fetch) return; var k = (+c[1]).toFixed(2) + ',' + (+c[2]).toFixed(2) + '|' + f; if (find.remote[k]) return;
    var safe = String(q).trim().replace(/[^\p{L}\p{N} '&-]/gu, '').slice(0, 40); if (safe.length < 3) return; find.remote[k] = [];
    var ql = '[out:json][timeout:10];nwr(around:5000,' + (+c[1]).toFixed(4) + ',' + (+c[2]).toFixed(4) + ')[name~"' + safe.replace(/"/g, '') + '",i][~"^(amenity|tourism|shop|leisure|historic)$"~"."];out center 12;';
    osmAsk(ql, 0).then(function (j) { if (!j) { delete find.remote[k]; return; } find.remote[k] = j.elements.map(function (el) { var g = el.tags || {}, la = el.lat != null ? el.lat : el.center && el.center.lat, lo = el.lon != null ? el.lon : el.center && el.center.lon;
        var kind = (g.cuisine || g.tourism || g.historic || g.leisure || g.amenity || g.shop || '').split(';')[0].replace(/_/g, ' ');
        return (g['name:en'] || g.name) && la != null ? { name: String(g['name:en'] || g.name).slice(0, 80), place: [g['addr:street'] || '', c[0]].filter(Boolean).join(', ').slice(0, 120), lat: Math.round(la * 1e5) / 1e5, lon: Math.round(lo * 1e5) / 1e5,
          url: /^https:\/\//.test(g.website || '') ? String(g.website).slice(0, 300) : '', why: kind ? eatWord(kind) : '' } : null; }).filter(Boolean);
      var el2 = wrap && wrap.querySelector('[data-sp-find]'); if (el2 && document.activeElement === el2 && fold(el2.value).trim() === f) findDraw(el2, t, d); }); }
  function findInput(el) { var t = tripOf(cur); if (!t || !pending) return; var d = pending.date, f = el.form;
    if (f && f.elements.namedItem('name').value !== el.value.trim()) { f.elements.namedItem('name').value = ''; el.removeAttribute('data-map-id'); }
    findDraw(el, t, d); clearTimeout(find.timer); var q = el.value; find.timer = setTimeout(function () { findAsk(t, d, q); }, 450); }
  function findPick(n) { var g = find.list[n], el = wrap.querySelector('[data-sp-find]'), f = el && el.form; if (!g || !f) return;
    el.value = g.name; f.elements.namedItem('name').value = g.name; f.elements.namedItem('place').value = g.place; f.elements.namedItem('url').value = g.url;
    if (g.mapId) el.setAttribute('data-map-id', g.mapId); else el.removeAttribute('data-map-id');
    pending.pin = [g.lat, g.lon]; var ul = wrap.querySelector('#sp-find-list'); if (ul) { ul.hidden = true; el.setAttribute('aria-expanded', 'false'); }
    var nt = wrap.querySelector('[data-sp-pinnote]'); if (nt) nt.innerHTML = PINNED; mapUpdate(); el.focus(); }
  function nearState(ty, c) { if (!ty || !c || !NEAR_Q[ty.id] || window.TA_DEMO) return ''; var k = ty.id + '|' + (+c[1]).toFixed(2) + ',' + (+c[2]).toFixed(2); return !near[k] && nearBusy[k] ? 'busy' : ''; }
  function keepDraft() { var f = wrap && wrap.querySelector('[data-sp-addslot], .sp-fill [data-sp-addstay]'); if (!f || !pending) return; pending.draft = {};
    ['name', 'place', 'url', 'nights', 'nightly', 'notes', 'kind', 'find'].forEach(function (n) { var el = f.elements.namedItem(n); if (el) pending.draft[n] = el.value; }); }
  function fillCenter(t, d) { var x = X(), h = stayOn(t, d); return h && pinned(h) ? [h.place || h.name, +h.lat, +h.lon] : (h && h.place && x.place(h.place)) || x.place(t.destination) || null; }
  var TASTE = ['sushi', 'ramen', 'soba', 'udon', 'tempura', 'yakitori', 'izakaya', 'kaiseki', 'japanese', 'french', 'italian', 'pizza', 'pasta', 'chinese', 'dim sum', 'korean', 'thai',
    'vietnamese', 'indian', 'mexican', 'spanish', 'tapas', 'greek', 'turkish', 'lebanese', 'vegan', 'vegetarian', 'seafood', 'steak', 'burger', 'bbq', 'noodle', 'coffee', 'cafe', 'bakery', 'brunch',
    'dessert', 'ice cream', 'wine', 'cocktail', 'beer', 'pub', 'bar', 'rooftop', 'market', 'museum', 'gallery', 'art', 'history', 'temple', 'shrine', 'church', 'castle', 'palace', 'garden', 'park',
    'view', 'tower', 'zoo', 'aquarium', 'theatre', 'music', 'shopping', 'district', 'street', 'hike', 'beach'];
  function feats(g) { var w = ' ' + fold([g.name, g.why, g.notes, (g.tags || []).join(' ')].join(' ')).replace(/[^a-z0-9$]+/g, ' ') + ' ', out = [];
    TASTE.forEach(function (k) { if (w.indexOf(' ' + k + ' ') >= 0 || w.indexOf(' ' + k + 's ') >= 0) out.push(k); }); var p = +g.price; if (p >= 1 && p <= 5) out.push('$' + p);
    if (/★|michelin/i.test(String(g.why || '') + String(g.notes || '') + (g.tags || []).join(' '))) out.push('michelin'); if (w.indexOf(' bib gourmand ') >= 0) out.push('bib gourmand'); return out; }
  var taste = { at: '', w: null };
  function tasteOf() { var x = X(), items = x.db.items || [], key = items.length + '|' + (items.length ? items[items.length - 1].id : ''); if (taste.at === key && taste.w) return taste.w;
    var sum = {}, n = {}; items.forEach(function (i) { var r = +i.rating, sig = (i.plan === 'idea' ? 0.25 : 1) + (r >= 4 ? 2 : r && r <= 2 ? -2 : 0);
      feats(i).forEach(function (f) { sum[f] = (sum[f] || 0) + sig; n[f] = (n[f] || 0) + 1; }); });
    var w = {}; Object.keys(sum).forEach(function (f) { w[f] = sum[f] / (n[f] + 1); }); taste.at = key; taste.w = w; return w; }
  function forYou(list) { var w = tasteOf(); if (!Object.keys(w).length) return list;
    var sc = list.map(function (g, k) { var s = 0; feats(g).forEach(function (f) { s += w[f] || 0; }); return { g: g, s: s, k: k }; });
    sc.sort(function (a, b) { return b.s - a.s || a.k - b.k; });
    return sc.map(function (q, k) { return k === 0 && q.s >= 1 && String(q.g.why || '').indexOf('For you') !== 0 ? Object.assign({}, q.g, { why: 'For you' + (q.g.why ? ' · ' + q.g.why : '') }) : q.g; }); }
  function fillSug(t, ty, d) { var taken0 = {};
    if (mich.on && MEAL.test(ty.id) && TA.michelin && TA.michelin.around) { spotsOf(t, true).forEach(function (i) { taken0[i.name.toLowerCase()] = 1; });
      return TA.michelin.around(fillCenter(t, d), mich.min).filter(function (r) { return michOk(r) && !taken0[r.name.toLowerCase()]; }).slice(0, 6).map(michSug); }
    var own = suggest(t, ty), have = {}; own.forEach(function (g) { have[g.name.toLowerCase()] = 1; });
    var taken = {}; spotsOf(t, true).forEach(function (i) { if (!i.reviewOnly) taken[i.name.toLowerCase()] = 1; });
    var c = fillCenter(t, d), j = mapAi(ty, c), more = j ? eatSug(j, ty, c) : mai[c ? maiKey(c) : ''] === null || !TA.eats || !EATS.test(ty.id) ? nearby(ty, c).concat(wikiNear(ty, c)) : [];
    var on = j && (eat.cuisine || eat.price || eat.stars || eat.bib || eat.green), got = forYou((!j ? own : on ? [] : own.slice(0, 2)).concat(more.filter(function (g) { return !have[g.name.toLowerCase()] && !taken[g.name.toLowerCase()]; }))).slice(0, 6);
    if (got.length < 3 && !on) ideas(t, ty, stayOn(t, d)).forEach(function (g) { var n = g.name.toLowerCase(); if (got.length < 3 && !taken[n] && !got.some(function (q) { return q.name.toLowerCase() === n; })) got.push(g); });
    return got; }
  function fillPanel(t, p, k) { cloudVotes(t); var x = X(), e = x.esc, d = pending.date, s = pending.slot, tys = slotTypes(s), ty = openType();
    var sug = fillSug(t, ty, d), opts = optionsOf(t, d, s), hotel = stayOn(t, d), dr = pending.draft || {}, eatC = fillCenter(t, d), eatJ = !(mich.on && MEAL.test(ty.id)) && eatC && mai[maiKey(eatC)] && EATS.test(ty.id) ? mai[maiKey(eatC)] : null;
    var hp = hotel ? (pinned(hotel) ? ['', +hotel.lat, +hotel.lon] : hotel.place && x.place(hotel.place) || x.place(t.destination)) : null;
    var row = function (i, isSug, n) { var km = hotel ? gap(hotel, i) : null, wy = ways(km), fh = wy.length ? wy[0][2] : null, c = isSug ? '' : colorOf(t, i.by), v = isSug ? null : votesOn(t, i);
      return '<tr' + (isSug ? ' class="sug"' : ' data-sp-row="' + e(i.id) + '"') + '><td><span class="sp-dot' + (isSug ? ' sug' : '') + '"' + (c ? ' style="--c:' + c + '"' : '') + ' aria-hidden="true"></span> <b>' + e(i.name) + '</b>' + (isSug ? '' : michBadge(i)) +
        (isSug ? '<br><span class="small">Rova suggests' + (/^For you\b/.test(i.why || '') ? ' · For you' : '') + '</span>' : '<br><span class="small">' + e(whoName(t, i.by)) + (i.plan === 'idea' ? '' : ' · <b>Chosen</b>') + (v && (v.up || v.down || v.maybe) ? ' · 👍 ' + v.up + ' 👎 ' + v.down : '') + (pinned(i) ? '' : ' · no map pin') + '</span>' + voteLine(t, i, e) +
          (i.plan === 'idea' && i.voteAsk && voteOpen(i) && TA.group && TA.group.votable(t) ? '<div class="sp-votes" role="group" aria-label="Votes">' + [[1, '👍'], [0, '🤔'], [-1, '👎']].map(function (q) { return '<button type="button" class="pill" data-sp-vote="' + q[0] + '">' + q[1] + '</button>'; }).join('') + '</div>' : '')) + '</td>' +
        '<td>' + (EATS.test(ty.id) ? menuCell(t, i) : '<span class="small">–</span>') + '</td>' +
        '<td class="sp-desc">' + e(aboutOf(i, ty)) + '</td>' +
        '<td>' + (!hotel ? '<span class="small">Add a stay to see this</span>' : fh != null ? fmtMin(fh) + ' · ' + fmtDist(km) : '<span class="small">Pin both on the map</span>') + '</td>' +
        '<td>' + (wy.length ? wy.map(function (w) { return '<span class="sp-way" title="' + w[1] + ', an estimated one-way fare">' + w[0] + ' ' + fmtMin(w[2]) + ' <span class="small">(' + w[3] + ')</span></span>'; }).join(' ') : '<span class="small">–</span>') + '</td>' +
        (function () { var pr = price(i, ty); return '<td class="sp-cost">' + (isSug ? (pr ? '<span title="' + (pr.est ? 'An estimate' : '') + '">' + dollars(pr.n) + '</span>' + (pr.est ? ' <span class="small">est.</span>' : '') : '–')
          : '<select data-sp-price aria-label="Cost">' + (pr && pr.est ? '<option value="">' + dollars(pr.n) + ' est.</option>' : !pr ? '<option value="">–</option>' : '') + [1, 2, 3, 4, 5].map(function (v) { return '<option value="' + v + '"' + (pr && !pr.est && pr.n === v ? ' selected' : '') + '>' + dollars(v) + '</option>'; }).join('') + '</select>') + '</td>'; })() +
        '<td>' + revCell(t, i) + '</td>' +
        '<td class="sp-hrs">' + hoursCell(i, e) + '</td>' +
        '<td><div class="sp-bk">' + (isSug ? '<button type="button" class="btn small ghost" data-sp-psug="' + n + '">Add to Trip</button>'
          : (mine(i) ? '<button type="button" class="btn small sp-added" data-sp-unadd aria-pressed="true" title="Press again to take it off the options (kept, never deleted)">Added to Trip</button>' : '<span class="btn small sp-added" role="status">Added to Trip</span>') + (i.plan === 'idea' ? '<button type="button" class="btn small ghost" data-sp-choose>Choose</button>' : '') +
            (RDONE[i.reserve] ? '<span class="pill">Booked</span>' : i.reserve === 'requested' ? '<span class="pill">Rova is booking</span>' : i.plan !== 'idea' ? '<button type="button" class="btn small ghost" data-sp-rbook>Have Rova book</button>' : '')) + (EATS.test(ty.id) ? '<a class="small sp-ot" href="' + e(otUrl(t, i, d, s, hp)) + '" target="_blank" rel="noopener noreferrer">OpenTable</a>' : '') + '</div></td></tr>'; };
    var mem = members(t), legend = mem.map(function (m) { return '<span class="sp-key"><span class="sp-dot" style="--c:' + colorOf(t, m.who) + '"></span> ' + e(first(m)) + '</span>'; }).join(' ');
    setTimeout(function () { mapUpdate(t, d, s, ty, opts, sug, hotel, hp); }, 0);
    return '<section class="sp-pend sp-fill" data-sp-fill aria-label="Fill this part of the day"><div class="sp-fill-h"><b>Day ' + (k + 1) + ' · ' + e(dayDate(d)) + ' · ' + e(SLOT[s].label) + ' (' + ampm(SLOT[s].time) + ')</b>' +
      '<button type="button" class="btn small ghost" data-sp-pclose>Close</button></div>' + (eatJ ? '' : filterBar(ty)) + '<div class="sp-fill-b"><div class="sp-fill-map"><div id="sp-map-slot" class="sp-map"></div>' +
      '<p class="small sp-map-key"><span class="sp-key"><span class="sp-dot sug"></span> Rova\'s suggestions</span> ' + legend + ' <span class="sp-key">🏨 ' + (hotel ? e(hotel.name) + (pinned(hotel) ? '' : ' (no pin: shown at the city centre)') : 'no stay that night') + '</span>' + (mich.on && MEAL.test(ty.id) ? ' <span class="sp-key small">Michelin stars filter on: only starred places are suggested' + (sug.length ? '' : ', and none is within ' + fmtDist((TA.michelin && TA.michelin.km) || 40) + ' of this day') + '</span>' : '') + '</p></div>' +
      '<form class="sp-fill-f" data-sp-addslot><select name="type" data-sp-ptype aria-label="Kind of spot">' + tys.map(function (y) { return '<option value="' + y.id + '"' + (y === ty ? ' selected' : '') + '>' + y.icon + ' ' + e(y.label) + '</option>'; }).join('') + '</select>' +
      '<span class="sp-findw"><input name="find" data-sp-find placeholder="' + e('Search places near ' + findWhere(t, d)) + '" maxlength="80" required autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="sp-find-list" aria-label="Search places" value="' + e(dr.find || dr.name || '') + '">' +
      '<ul class="sp-find" id="sp-find-list" role="listbox" aria-label="Places" hidden></ul></span>' +
      '<input type="hidden" name="name" value="' + e(dr.name || '') + '"><input type="hidden" name="place" value="' + e(dr.place || '') + '"><input type="hidden" name="url" value="' + e(dr.url || '') + '">' +
      '<span class="small" data-sp-pinnote>' + (pending.pin ? PINNED : (pending.note ? e(pending.note) : 'Tap the map to pin it')) + '</span>' +
      '<span class="sp-fill-btns"><button class="btn small">Add option</button><button type="button" class="btn small ghost" data-sp-addvote>Add and vote</button>' + voteBySel() + '</span></form></div>' +
      goStrip(t, p, k, s) + (eatJ ? eatBar(eatJ) : '') + '<div class="sp-opts-wrap"><table class="sp-opts"><thead><tr><th scope="col">Option</th><th scope="col">Menu</th><th scope="col">Description</th><th scope="col">From the hotel</th><th scope="col">Ways there</th><th scope="col">Cost</th><th scope="col">Reviews</th><th scope="col" class="sp-hrs">Hours</th><th scope="col">Booking</th></tr></thead><tbody>' +
      opts.map(function (i) { return row(i, false); }).join('') + sug.map(function (g, n) { return row(g, true, n); }).join('') +
      (!opts.length && !sug.length ? '<tr><td colspan="7" class="small">No options yet.</td></tr>' : '') +
      (function (ns) { return ns === 'busy' ? '<tr><td colspan="7" class="small">Looking for places nearby…</td></tr>' : ''; })(mich.on && MEAL.test(ty.id) ? '' : eatC && maiBusy[maiKey(eatC)] && EATS.test(ty.id) ? 'busy' : wikiState(ty, eatC) || nearState(ty, eatC)) + '</tbody></table></div></section>'; }
  var fm = { ml: null, map: null, el: null, marks: [], failed: '', loading: false, want: null, at: 0 };
  function glOk() { try { var c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } }
  function flat() { return fm.flat || (fm.flat = new Promise(function (ok, no) { if (TA.flatmap) return ok(TA.flatmap); var s = document.createElement('script'); s.src = 'flatmap.js'; s.onload = function () { if (TA.flatmap) ok(TA.flatmap); else no(); }; s.onerror = no; document.head.appendChild(s); })
    .catch(function (e) { fm.flat = null; throw e; })); }
  function toFlat() { if (!fm.map || fm.ml === TA.flatmap || glOk()) return; try { fm.map.remove(); } catch (e) { } fm.ml = fm.map = fm.el = null; fm.marks = []; mapUpdate(); }
  function mapOff(why) { fm.failed = why; fm.loading = false; fm.at = Date.now(); fm.map = fm.el = null; fm.marks = []; mapUpdate(); }
  function mapUpdate() { var a = fm.want = arguments.length ? [].slice.call(arguments) : fm.want, slot = wrap && wrap.querySelector('#sp-map-slot'); if (!slot || !a) return;
    if (fm.failed && arguments.length && Date.now() - fm.at > 20000) fm.failed = '';
    if (fm.failed) { slot.innerHTML = '<p class="small sp-map-off">' + 'The map did not load. <button type="button" class="link small" data-sp-mapagain>Try again</button></p>'; return; }
    if (!fm.ml) { if (!fm.loading) { fm.loading = true;
        (glOk() ? TA.maplibre() : flat()).then(function (m) { fm.ml = m; fm.loading = false; mapUpdate(); }, function () { mapOff('load'); }); } return; }
    var t = a[0], opts = a[4], sug = a[5], hotel = a[6], hp = a[7], x = X(), ty = a[3], pts = [];
    if (hp) pts.push({ kind: 'hotel', lat: hp[1], lon: hp[2], icon: '🏨', title: hotel.name });
    opts.forEach(function (i) { if (pinned(i)) pts.push({ kind: 'opt', lat: +i.lat, lon: +i.lon, icon: (typeOf(i) || ty || {}).icon || '', color: colorOf(t, i.by), title: i.name + ' · ' + whoName(t, i.by) }); });
    sug.forEach(function (g) { if (g.lat != null && g.lon != null) pts.push({ kind: 'sug', lat: +g.lat, lon: +g.lon, icon: (ty || {}).icon || '', title: g.name + ' · Rova suggests' }); });
    if (pending && pending.pin) pts.push({ kind: 'pin', lat: pending.pin[0], lon: pending.pin[1], icon: '📍', title: 'The option you are adding' });
    var c = hp || fillCenter(t, a[1]) || ['', 0, 0];
    if (!fm.el) { fm.el = document.createElement('div'); fm.el.className = 'sp-map-c'; }
    if (fm.el.parentNode !== slot) { slot.textContent = ''; slot.appendChild(fm.el); }
    if (!fm.map) { try { fm.map = new fm.ml.Map({ container: fm.el, style: 'https://tiles.openfreemap.org/styles/positron', center: [c[2], c[1]], zoom: 13, attributionControl: { compact: true } });
        // Logan 2026-12-10 02:54Z "remove red box": the map credit folds to its i button; OpenStreetMap's licence needs it one tap away
        fm.map.once('load', function () { var at = fm.el.querySelector('.maplibregl-ctrl-attrib'); if (at) at.classList.remove('maplibregl-compact-show'); });
        fm.map.on('click', function (ev) { if (!pending) return; var ll = [Math.round(ev.lngLat.lat * 1e5) / 1e5, Math.round(ev.lngLat.lng * 1e5) / 1e5];
          if (pending.pinFor) { var pi = X().db.items.filter(function (q) { return q.id === pending.pinFor; })[0]; pending.pinFor = ''; if (pi) { pi.lat = ll[0]; pi.lon = ll[1]; keepDraft(); return done(); } }
          pending.pin = ll;
          var nt = wrap.querySelector('[data-sp-pinnote]'); if (nt) nt.innerHTML = PINNED; mapUpdate(); });
        if (fm.map.getCanvas) fm.map.getCanvas().addEventListener('webglcontextlost', function () { setTimeout(toFlat, 1500); });
      } catch (err) { if (fm.ml === TA.flatmap || glOk()) return mapOff('load'); fm.ml = fm.map = fm.el = null; return mapUpdate(); } } else fm.map.resize();
    fm.marks.forEach(function (m) { m.remove(); }); fm.marks = [];
    pts.forEach(function (q) { var el = document.createElement('div'); el.className = 'sp-mk ' + q.kind; if (q.color) el.style.setProperty('--c', q.color); el.title = q.title; el.textContent = q.icon;
      fm.marks.push(new fm.ml.Marker({ element: el }).setLngLat([q.lon, q.lat]).addTo(fm.map)); });
    var geo = pts.filter(function (q) { return q.kind !== 'pin'; });
    if (geo.length > 1) { var b = new fm.ml.LngLatBounds(); geo.forEach(function (q) { b.extend([q.lon, q.lat]); }); fm.map.fitBounds(b, { padding: 48, maxZoom: 15, duration: 0 }); }
    else if (!(pending && pending.pin)) fm.map.jumpTo({ center: geo.length ? [geo[0].lon, geo[0].lat] : [c[2], c[1]], zoom: 14 }); }
  TA.bookers = TA.bookers || [];
  function rovaBook(t, i) { useRows(t); var x = X(), s = SLOT[i.slot] || null, req = { trip: t.id, item: i.id, name: i.name, place: i.place || t.destination || '', date: i.date, time: s ? s.time : '', party: members(t).length, url: i.url || '' };
    var say = function (m) { if (x.say) x.say('rova', m); };
    var fallback = function () { if (i.reserve !== 'confirmed') i.reserve = 'needed'; if (!i.reserveBy && i.date) i.reserveBy = addDays(i.date, -((suggestBooking(i) || {}).days || 3)); remind(t, i, i.reserveBy);
      try { window.open(i.url || googleUrl(t, i), '_blank', 'noopener'); } catch (e) { }
      say('No booking partner is connected yet, so I opened ' + i.name + '\'s page: ask for ' + dayDate(i.date) + (s ? ' at ' + ampm(s.time) : '') + ' for ' + req.party + '. I marked it to book and set a reminder.'); done(); };
    var bk = TA.bookers.filter(function (f) { return typeof f === 'function'; });
    if (!bk.length) return fallback();
    i.reserve = 'requested'; done(); say('Booking ' + i.name + ' for ' + dayDate(i.date) + (s ? ' at ' + ampm(s.time) : '') + ', party of ' + req.party + '…');
    (function next(n) { if (n >= bk.length) { i.reserve = 'needed'; return fallback(); }
      Promise.resolve().then(function () { return bk[n](req); }).then(function (r) { if (r && r.ok) { i.reserve = 'confirmed'; if (r.ref) i.notes = (i.notes ? i.notes + ' · ' : '') + 'Booking ' + String(r.ref).slice(0, 40); done(); say('Booked: ' + i.name + '.'); } else next(n + 1); }, function () { next(n + 1); }); })(0); }
  function wx(t, d, where) { var W = TA.weather, x = X(), pl = x.place(where || t.destination); if (!W || !pl) return '';
    var w = W.day(pl[1], pl[2], d); if (!w) return W.allowed() ? ' <span class="sp-wx small">weather…</span>' : '';
    return ' <span class="sp-wx" title="' + x.esc((w.typical ? 'Typical for ' + pl[0] + ' on this date (average of the last 3 years)' : 'Forecast for ' + pl[0]) + '. Times are local to each day\'s city. Weather data by Open-Meteo.com') + '">' + w.icon + ' ' + w.hi + '°/' + w.lo + w.unit +
      '<span class="small"> ' + x.esc(w.word.toLowerCase()) + (w.rain != null ? ', rain ' + w.rain + '%' : w.wet >= 50 && !/rain|drizzle|shower|storm|snow/i.test(w.word) ? ', rain likely' : '') + '</span></span>'; }
  var WD = ['Sun', 'Mon', 'Tues', 'Wed', 'Thurs', 'Fri', 'Sat'], MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dayDate(d) { var t = new Date(d + 'T12:00:00'); return WD[t.getDay()] + ' ' + MO[t.getMonth()] + ' ' + t.getDate() + ", '" + String(t.getFullYear()).slice(2); }
  function daysView(t, p) { var x = X(), e = x.esc;
    if (!p.days.length) return '<p class="empty">Give the trip its dates and the days show here, each with its breakfast, sights, lunch, dinner and night.</p>';
    var P = TA.plan && TA.plan.days && TA.plan.evIcon ? TA.plan : null, itin = {};
    if (P) P.days(t).forEach(function (d) { itin[d.date] = { where: d.where, stay: d.stay, events: d.events.filter(function (v) { return v.leg || v.kind === 'checkin' || v.kind === 'checkout' || (v.item && !typeOf(v.item)); }) }; });
    else P = { evIcon: function () { return ''; }, evText: function () { return ''; } };
    var legs0 = X().db.legs.filter(function (l) { return l.tripId === t.id; }).sort(function (a, b) { return (a.depart || '') < (b.depart || '') ? -1 : 1; }), home0 = legs0[0] && legs0[0].from, prevW = '';
    p.days.forEach(function (d) { var it = itin[d.date]; if (!it) return; if (it.where && home0 && it.where === home0 && d.travel.leaveAt && prevW) it.where = prevW; prevW = it.where || prevW; });
    return (p.loose.length ? '<p class="small">Not on a day yet: ' + p.loose.map(function (i) { return chip(i, t); }).join(' ') + '</p>' : '') + addPanel(t, p) + michPanel(t, p) + (goEdit && !pending ? goPanel(t, p) : '') +
      '<div class="sp-cal-wrap"><table class="sp-cal"><thead><tr><th scope="col" class="sp-cal-c">Part of the day<br><span class="small sp-tz">local time' + tzOf(t) + '</span></th>' + p.days.map(function (d, k) { var tr = d.travel;
        return '<th scope="col"><span class="sp-cal-d">Day ' + (k + 1) + '</span>' + wx(t, d.date, itin[d.date] && itin[d.date].where) + '<br>' + e(dayDate(d.date)) + (itin[d.date] && itin[d.date].where ? '<br><span class="small">in ' + e(itin[d.date].where) + '</span>' : '') + (tr.landAt ? '<br><span class="pill">lands ' + e(ampm(tr.landAt)) + '</span>' : '') + (tr.leaveAt ? '<br><span class="pill">leaves ' + e(ampm(tr.leaveAt)) + '</span>' : '') + '</th>'; }).join('') + '</tr></thead><tbody>' +
      '<tr class="sp-cal-it sp-cal-stay"><th scope="row" class="sp-cal-c"><span class="sp-l">Stays</span></th>' + p.days.map(function (d, k) { var it = itin[d.date], night = k < p.days.length - 1, on = pending && pending.date === d.date && pending.slot === 'stay';
        return '<td class="' + (night && !(it && it.stay) ? 'open' : '') + (on ? ' on' : '') + '">' + (it && it.events.length ? it.events.map(function (v) { var ci = v.kind === 'checkin' && v.item && v.item.date; return (ci ? '<button type="button" class="sp-ev sp-ev-b" data-sp-stayopen="' + e(v.item.date) + '" title="Open this stay: options, cost, booking">' : '<div class="sp-ev">') + (v.time && v.kind !== 'checkin' && v.kind !== 'checkout' ? '<span class="sp-t">' + e(ampm(v.time)) + '</span> ' : '') + '<span aria-hidden="true">' + P.evIcon(v) + '</span> ' + e(P.evText(v)) + (ci ? '</button>' : '</div>'); }).join('') : '') +
          (night && !(it && it.stay) ? '<button type="button" class="sp-plus" data-sp-slotadd="' + d.date + '|stay" aria-label="Add a stay, ' + e(x.fmtDate(d.date)) + '">Open' + (function (n) { return n ? ' · ' + n + ' option' + (n === 1 ? '' : 's') : ''; })(stayOpts(t, d.date).length) + '</button>' : '') + '</td>'; }).join('') + '</tr>' +
      SLOTS.map(function (s, n) { return (n ? travelRow(t, p, n) : '') + '<tr' + (s[4] ? ' class="sp-cal-own"' : '') + '><th scope="row" class="sp-cal-c">' + (rowEdit === s[0] ? rowForm(t, s) : '<span class="sp-l">' + e(s[1]) + '</span> <span class="sp-t">' + ampm(s[2]) + '</span> <button type="button" class="sp-row-e" data-sp-rowedit="' + s[0] + '" aria-label="Rename the ' + e(s[1]) + ' row" title="Rename this row">✎</button>') + '</th>' + p.days.map(function (d) {
          var list = d.slots[s[0]], nopt = optionsOf(t, d.date, s[0]).length - list.length, ok = slotOpen(t, d.date, s[0]), on = pending && pending.date === d.date && pending.slot === s[0], room = ok && list.length < SLOT[s[0]].cap;
          return '<td class="' + (list.length ? 'full' : ok ? 'open' : 'shut') + (on ? ' on' : '') + '">' + list.map(function (i) { return chip(i, t); }).join(' ') +
            (room ? '<button type="button" class="sp-plus" data-sp-slotadd="' + d.date + '|' + s[0] + '" aria-label="Add to ' + e(s[1]) + ', ' + e(x.fmtDate(d.date)) + '">' + (list.length ? '+' + (nopt ? ' ' + nopt + ' more' : '') : nopt ? nopt + ' option' + (nopt === 1 ? '' : 's') : 'Open') + '</button>' : '') +
            (!ok && !list.length ? '<span class="small">' + (s[0] === 'late' && d.travel.earlyNext ? 'early start tomorrow' : 'travelling') + '</span>' : '') + '</td>'; }).join('') + '</tr>'; }).join('') +
      '<tr class="sp-cal-new"><th scope="row" class="sp-cal-c">' + (rowEdit === 'new' ? rowForm(t, null) : '<button type="button" class="sp-row-add" data-sp-rowedit="new">Add a row</button>') + '</th><td colspan="' + p.days.length + '"><span class="small">' + (rowEdit === 'new' ? 'Name the row and give it a time: it goes where its time puts it, on every day of this trip.' : '') + '</span></td></tr>' +
      '<tr class="sp-cal-it"><th scope="row" class="sp-cal-c"><span class="sp-l">Night</span></th>' + p.days.map(function (d, k) { var it = itin[d.date];
        return '<td>' + (it && it.stay && k < p.days.length - 1 ? '🛏 ' + e(it.stay.name) : '') + '</td>'; }).join('') + '</tr>' +
      '</tbody></table></div>'; }
  function rowForm(t, s) { var e = X().esc, own = !s || s[4], used = s && spotsOf(t, true).some(function (i) { return i.slot === s[0]; });
    return '<form class="sp-row-f" data-sp-rowform="' + (s ? s[0] : 'new') + '"><input name="label" maxlength="24" required placeholder="' + (s ? 'Row name' : 'New row, e.g. Spa') + '" aria-label="Row name" value="' + (s ? e(s[1]) : '') + '">' +
      (own ? '<input name="time" type="time" required aria-label="Time" value="' + (s ? s[2] : '16:30') + '">' : '') +
      '<span class="sp-row-b"><button class="btn small">' + (s ? 'Save' : 'Add row') + '</button><button type="button" class="btn small ghost" data-sp-rowedit="">Cancel</button>' +
      (s && !own && rowsOf(t).n[s[0]] ? '<button type="button" class="btn small ghost" data-sp-rowreset="' + s[0] + '">Use the usual name</button>' : '') +
      (s && own ? '<button type="button" class="btn small ghost" data-sp-rowhide="' + s[0] + '"' + (used ? ' disabled title="Move or set aside what is on this row first"' : '') + '>Hide row</button>' : '') + '</span></form>'; }
  function tzOf(t) { var W = TA.weather, pl = W && W.tz && X().place(t.destination), z = pl ? W.tz(pl[1], pl[2]) : ''; return z ? ' (' + X().esc(z) + ')' : ''; }
  // ---- travel between two parts of the day, chosen by the traveller ----------------------------------------------------
  var goEdit = '', WAYS = [['walk', '🚶', 'Walk'], ['transit', '🚇', 'Transit'], ['taxi', '🚕', 'Taxi or car'], ['bike', '🚲', 'Bike'], ['drive', '🚗', 'Own car'], ['train', '🚆', 'Train'], ['boat', '⛴', 'Boat'], ['flight', '✈', 'Flight'], ['other', '🧭', 'Other']],
      LEGWAY = { walk: 'walk', bicycle: 'bike', car: 'drive', train: 'train', boat: 'boat', flight: 'flight' };
  function goAll(t) { var r = X().db.settings.filter(function (q) { return q.id === 'travel:' + t.id; })[0], v = null, out = {}; try { v = r ? JSON.parse(r.value) : null; } catch (e) { v = null; }
    if (v && typeof v === 'object') Object.keys(v).slice(0, 400).forEach(function (k) { var c = v[k]; if (!/^\d{4}-\d\d-\d\d\|[a-z0-9]{1,16}$/.test(k) || !Array.isArray(c)) return;
      var w = WAYS.some(function (q) { return q[0] === c[0]; }) ? c[0] : '', m = Math.max(0, Math.min(1440, Math.round(+c[1] || 0))), nt = String(c[2] || '').slice(0, 80); if (w || m || nt) out[k] = [w, m, nt]; });
    return out; }
  function goSave(t, key, c) { var x = X(), id = 'travel:' + t.id, r = x.db.settings.filter(function (q) { return q.id === id; })[0], v = goAll(t);
    if (!c || (!c[0] && !c[1] && !c[2])) delete v[key]; else v[key] = c;
    var val = JSON.stringify(v); if (r) r.value = val; else x.db.settings.push({ id: id, value: val }); x.save(); }
  function goEnds(d, n) { var a = null, b = d.slots[SLOTS[n][0]][0]; for (var j = n - 1; j >= 0 && !a; j--) { var l = d.slots[SLOTS[j][0]]; if (l.length) a = l[l.length - 1]; } return { a: a, b: b }; }
  function goWays(a, b) { var km = a && b ? gap(a, b) : null, est = {}, mi = km == null ? 0 : km * 0.621371;
    ways(km).forEach(function (w) { est[w[1] === 'Walk' ? 'walk' : w[1] === 'Transit' ? 'transit' : 'taxi'] = w; });
    return WAYS.map(function (w) { var q = est[w[0]], m = q ? q[2] : km == null ? 0 : w[0] === 'bike' ? Math.max(1, Math.round(mi / 9 * 60)) : w[0] === 'drive' ? mins(km, 'car') : w[0] === 'walk' ? mins(km, 'walk') : w[0] === 'transit' ? mins(km, 'transit') : w[0] === 'train' ? Math.round(mi / 50 * 60 + 20) : w[0] === 'boat' ? Math.round(mi / 15 * 60 + 15) : w[0] === 'flight' ? Math.round(mi / 450 * 60 + 120) : 0;
      return { id: w[0], icon: w[1], label: w[2], min: m, fare: q ? q[3] : w[0] === 'walk' || w[0] === 'bike' ? 'free' : '' }; }); }
  function goFit(t, d, a, b, keep) { var km = a && b ? gap(a, b) : null, mi = km == null ? null : km * 0.621371, on = {}, car = false;
    X().db.legs.forEach(function (l) { if (l.tripId !== t.id) return; if (l.mode === 'car') car = true; if (LEGWAY[l.mode] && (l.depart === d.date || l.arrive === d.date)) on[LEGWAY[l.mode]] = 1; });
    return goWays(a, b).filter(function (w) { var id = w.id; if (on[id]) w.booked = true;
      return id === 'other' || id === keep || on[id] || (mi == null ? id === 'walk' || id === 'transit' || id === 'taxi' || (id === 'drive' && car)
        : id === 'walk' ? mi <= 2.5 : id === 'bike' ? mi >= 0.3 && mi <= 8 : id === 'transit' ? mi >= 0.4 && mi <= 40 : id === 'taxi' ? mi >= 0.3 && mi <= 100 : id === 'drive' ? car && mi >= 0.5 : id === 'train' ? mi >= 15 : id === 'flight' ? mi >= 150 : false); }); }
  function goOpt(w, on, text) { return '<option value="' + w.id + '"' + (on ? ' selected' : '') + '>' + w.icon + ' ' + X().esc(text) + (w.booked ? ' · in your travel' : '') + '</option>'; }
  function goPick(t, d, n) { var e = X().esc, en = goEnds(d, n), c = goChosen(t, d, n), h = en.a && en.b ? hop(en.a, en.b) : null, own = c && !c.way.id;
    return '<select class="sp-go sp-go-s' + (c ? ' chosen' : h ? (h.guess ? ' guess' : '') : ' none') + '" data-sp-gocell="' + d.date + '|' + SLOTS[n][0] + '" title="' + (en.a && en.b ? 'From ' + e(en.a.name) + ' to ' + e(en.b.name) + (c ? ': your choice' : h && h.guess ? ' (add a map pin to each for a better estimate)' : ' (an estimate)') : 'Travel before ' + e(SLOTS[n][1])) +
      '" aria-label="Travel type before ' + e(SLOTS[n][1]) + ', ' + e(X().fmtDate(d.date)) + '"><option value="">' + (own ? c.way.icon + ' ' + e(c.text + (c.note ? ' · ' + c.note : '')) : h ? h.icon + ' ' + e(h.text) : '↓ Travel type') + '</option>' +
      goFit(t, d, en.a, en.b, c ? c.way.id : '').map(function (w) { var on = !!c && c.way.id === w.id; return goOpt(w, on, on ? c.text + (c.note ? ' · ' + c.note : '') : w.label + (w.min ? ' ' + fmtMin(w.min) : '') + (w.fare ? ' (' + w.fare + ')' : '')); }).join('') + '</select>'; }
  function goChosen(t, d, n) { var c = goAll(t)[d.date + '|' + SLOTS[n][0]]; if (!c) return null; var en = goEnds(d, n), w = goWays(en.a, en.b).filter(function (q) { return q.id === c[0]; })[0] || { id: '', icon: '🧭', label: 'Travel', min: 0, fare: '' };
    var m = c[1] || w.min; return { way: w, min: m, own: !!c[1], note: c[2], text: [w.label + (m ? ' ' + fmtMin(m) : ''), !c[1] && w.fare ? '(' + w.fare + ')' : ''].filter(Boolean).join(' ') }; }
  function goSelect(t, d, n) { var en = goEnds(d, n), c = goAll(t)[d.date + '|' + SLOTS[n][0]] || ['', 0, ''], est = en.a && en.b ? hop(en.a, en.b) : null;
    return '<select data-sp-goway="' + d.date + '|' + SLOTS[n][0] + '" aria-label="How you get from ' + X().esc(en.a ? en.a.name : 'the part of the day above') + ' to ' + X().esc(en.b ? en.b.name : 'the part of the day below') + '"><option value="">' + (est ? 'Rova\'s estimate: ' + X().esc(est.text) : 'Not chosen') + '</option>' +
      goFit(t, d, en.a, en.b, c[0]).map(function (w) { return goOpt(w, c[0] === w.id, w.label + (w.min ? ' · ' + fmtMin(w.min) : '') + (w.fare ? ' (' + w.fare + ')' : '')); }).join('') + '</select>'; }
  function goPanel(t, p) { var x = X(), e = x.esc, n = -1; SLOTS.forEach(function (s, k) { if (s[0] === goEdit) n = k; }); if (n < 1) { goEdit = ''; return ''; }
    var all = goAll(t);
    return '<section class="sp-pend sp-fill sp-gop" data-sp-gopanel aria-label="Edit travel"><div class="sp-fill-h"><b>Travel before ' + e(SLOTS[n][1]) + ' (' + ampm(SLOTS[n][2]) + ')</b><button type="button" class="btn small ghost" data-sp-goedit="">Close</button></div>' +
      '<p class="small">Times and fares are estimates.</p>' +
      '<div class="sp-opts-wrap"><table class="sp-opts sp-got"><thead><tr><th scope="col">Day</th><th scope="col">From (above)</th><th scope="col">To (below)</th><th scope="col">Way</th><th scope="col">Minutes</th><th scope="col">Note</th></tr></thead><tbody>' +
      p.days.map(function (d, k) { var en = goEnds(d, n), key = d.date + '|' + SLOTS[n][0], c = all[key] || ['', 0, ''], up = '';
        for (var j = n - 1; j >= 0 && !up; j--) if (slotOpen(t, d.date, SLOTS[j][0])) up = SLOTS[j][0];
        var open = function (sid, label) { return sid && slotOpen(t, d.date, sid) ? '<button type="button" class="sp-plus" data-sp-slotadd="' + d.date + '|' + sid + '" aria-label="Open ' + e(label) + ', ' + e(x.fmtDate(d.date)) + '">Open</button> <span class="small">' + e(label) + '</span>' : '<span class="small">–</span>'; };
        return '<tr><td><b>Day ' + (k + 1) + '</b><br><span class="small">' + e(dayDate(d.date)) + '</span></td>' +
          '<td>' + (en.a ? typeOf(en.a).icon + ' ' + e(en.a.name) : open(up, up ? SLOT[up].label : '')) + '</td><td>' + (en.b ? typeOf(en.b).icon + ' ' + e(en.b.name) : open(SLOTS[n][0], SLOTS[n][1])) + '</td>' +
          '<td>' + goSelect(t, d, n) + '</td><td><input type="number" min="0" max="1440" step="1" inputmode="numeric" data-sp-gomin="' + key + '" value="' + (c[1] || '') + '" placeholder="est." aria-label="Your own minutes, day ' + (k + 1) + '"></td>' +
          '<td><input data-sp-gonote="' + key + '" maxlength="80" value="' + e(c[2]) + '" placeholder="Line, ticket, where to meet" aria-label="Note, day ' + (k + 1) + '"></td></tr>'; }).join('') + '</tbody></table></div></section>'; }
  function travelRow(t, p, n) { var e = X().esc, on = goEdit === SLOTS[n][0];
    return '<tr class="sp-cal-go' + (on ? ' on' : '') + '"><th scope="row" class="sp-cal-c"><span class="small">Travel</span> <button type="button" class="sp-go-e" data-sp-goedit="' + (on ? '' : SLOTS[n][0]) + '" aria-expanded="' + on + '" aria-label="Edit travel before ' + e(SLOTS[n][1]) + '">' + (on ? 'Close' : 'Edit') + '</button></th>' + p.days.map(function (d) {
      return '<td>' + goPick(t, d, n) + '</td>'; }).join('') + '</tr>'; }
  function goStrip(t, p, k, s) { var d = p.days[k], e = X().esc, n = -1, m = -1; SLOTS.forEach(function (q, j) { if (q[0] === s) n = j; }); if (n < 0 || !d) return '';
    if (!d.slots[s].length) return '';
    for (var j = n + 1; j < SLOTS.length && m < 0; j++) if (d.slots[SLOTS[j][0]].length) m = j;
    var here = n > 0 && goEnds(d, n).a ? goEnds(d, n) : null, on = m > 0 ? goEnds(d, m) : null;
    if (!here && !on) return '';
    return '<div class="sp-gos" data-sp-gostrip><b class="small">Travel</b>' + (here ? '<label class="small">Getting here from ' + e(here.a.name) + ' ' + goSelect(t, d, n) + '</label>' : '') + (on ? '<label class="small">Going on to ' + e(on.b.name) + ' ' + goSelect(t, d, m) + '</label>' : '') + '</div>'; }
  function bookView(t) { if (TA.bookdesk) return TA.bookdesk.view(t); var x = X(), e = x.esc, b = bookings(t);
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

  function item(el) { var r = el.closest('[data-sp-row]'); if (!r) return null; var id = r.getAttribute('data-sp-row'); return X().db.items.filter(function (i) { return i.id === id; })[0] || null; }
  function done() { var x = X(); x.save(); x.render(); show(cur); }
  function onClick(ev) { var b = ev.target.closest('button, [data-sp]'); if (!b) return; var t = tripOf(cur); if (!t) return; var i = item(b), x = X();
    if (b.dataset.spView) { view = b.dataset.spView; return show(cur); }
    if (b.dataset.spReviews != null) return reviewsOpen(t, b);
    if (b.dataset.spMenu != null) return menuOpen(t, b);
    if (b.hasAttribute('data-sp-todo')) { todoOpen = !todoOpen; return show(cur); }
    if (b.dataset.spGoedit != null) { goEdit = b.dataset.spGoedit; pending = null; return show(cur); }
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
    if (pending && pending.slot === 'stay') { var sfm = wrap.querySelector('.sp-fill [data-sp-addstay]'), nts = sfm ? +sfm.elements.namedItem('nights').value || 1 : 1, si = item(b);
      if (b.dataset.spStaysug != null) { var sg = staySug(t, pending.date)[+b.dataset.spStaysug]; if (!sg) return; var pk = !!b.dataset.pick; keepDraft(); addStay(t, sg, nts, pk); if (pk) pending = null; return done(); }
      if (b.hasAttribute('data-sp-stayvote')) { if (voteFirst(b)) return; if (!sfm || !sfm.reportValidity()) return; var vi = addStay(t, stayVals(sfm), nts, false); if (!vi) return; askVote(vi, +sfm.elements.namedItem('voteBy').value || 2);
        var vv = stayVals(sfm); pending.pin = null; pending.draft = { nights: vv.nights, kind: vv.kind }; pending.note = voteNote(t, vi); return done(); }
      if (si && si.category === 'hotel' && b.dataset.spPropose != null) { var pq = proposals(t, si)[+b.dataset.spPropose]; if (!pq || pq.have) return; var po = pending; pending = { date: si.date, slot: 'stay', type: '' };
        var pn = addStay(t, { name: pq.name, kind: 'hotel' }, stayNights(si), false); pending = po; if (pn) { pn.notes = ('Suggested by ' + pq.who).slice(0, 200); if (goers(t)) askVote(pn, 2); } return done(); }
      if (si && si.category === 'hotel' && b.hasAttribute('data-sp-pinrow')) { keepDraft(); pending.pinFor = si.id; show(cur); var mp = wrap.querySelector('#sp-map-slot'); if (mp && mp.scrollIntoView) mp.scrollIntoView({ block: 'nearest' }); return; }
      if (si && si.category === 'hotel' && b.hasAttribute('data-sp-staychoose')) { stayChoose(t, si, si.date); return done(); }
      if (si && si.category === 'hotel' && b.hasAttribute('data-sp-stayunpick')) { si.plan = 'idea'; return done(); } }
    if (b.hasAttribute('data-sp-mapagain')) { fm.failed = ''; return mapUpdate(); }
    if (b.dataset.spStayopen) { pending = view === 'days' && pending && pending.date === b.dataset.spStayopen && pending.slot === 'stay' ? null : { date: b.dataset.spStayopen, slot: 'stay', type: '' }; view = 'days'; return show(cur); }
    if (b.dataset.spPsug != null && pending) { var f1 = wrap.querySelector('[data-sp-addslot]'), ty1 = f1 && BY[f1.elements.namedItem('type').value], g1 = ty1 && fillSug(t, ty1, pending.date)[+b.dataset.spPsug];
      if (g1) { var n1 = addSpot(t, ty1, Object.assign({}, g1, { pick: false })); if (n1) { n1.date = pending.date; n1.slot = pending.slot; if (g1.hours) n1.hours = g1.hours; if (n1.mapId && TA.mapUse) TA.mapUse('pick', n1); done(); } } return; }
    if (b.dataset.spFindpick != null) return findPick(+b.dataset.spFindpick);
    if (b.hasAttribute('data-sp-unpin') && pending) { pending.pin = null; var fu = wrap.querySelector('[data-sp-find]'); if (fu) fu.removeAttribute('data-map-id'); var un = wrap.querySelector('[data-sp-pinnote]'); if (un) un.textContent = 'Tap the map to pin it'; mapUpdate(); return; }
    if (b.dataset.spEatt && b.dataset.spEatt in eat) { keepDraft(); eat[b.dataset.spEatt] = !eat[b.dataset.spEatt]; return show(cur); }
    if (b.hasAttribute('data-sp-addvote')) { if (voteFirst(b)) return; var f2 = b.closest('form'); if (!f2 || !f2.reportValidity()) return; var av = addOption(t, f2, false, +f2.elements.namedItem('voteBy').value || 2); if (av) { pending.note = voteNote(t, av); done(); } return; }
    if (i && b.dataset.spPropose != null && typeOf(i)) { var pp = proposals(t, i)[+b.dataset.spPropose]; if (!pp || pp.have) return; var ns = addSpot(t, typeOf(i), { name: pp.name, notes: 'Suggested by ' + pp.who });
      if (ns) { ns.date = i.date; ns.slot = i.slot; if (goers(t)) askVote(ns, 2); } return done(); }
    if (b.hasAttribute('data-sp-copy')) { var txt = text(t); if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(function () {}); return; }
    if (!i) return;
    if (b.hasAttribute('data-sp-pick')) { delete i.plan; return done(); }
    if (b.hasAttribute('data-sp-choose')) { delete i.plan; return done(); }
    if (b.hasAttribute('data-sp-rbook') && i.plan !== 'idea') return rovaBook(t, i);
    if (b.hasAttribute('data-sp-unpick')) { i.plan = 'idea'; return done(); }
    if (b.hasAttribute('data-sp-ask') && mine(i) && TA.group && TA.group.votable(t)) { if (i.category === 'hotel') askVote(i, 2); else i.voteAsk = true; return done(); }
    if (b.dataset.spVote != null && TA.group) { TA.group.vote(t.id, i.id, me(), +b.dataset.spVote); return show(cur); }
    if (b.hasAttribute('data-sp-archive')) { i.archived = true; return done(); }
    if (b.hasAttribute('data-sp-unadd')) { if (!mine(i)) return; i.archived = true; i.unadded = new Date().toISOString(); return done(); }
    if (b.hasAttribute('data-sp-needs')) { i.reserve = 'needed'; return done(); }
    if (b.hasAttribute('data-sp-remind')) { var bk = bookings(t).filter(function (o) { return o.i.id === i.id; })[0]; if (bk && remind(t, i, bk.by)) done(); b.textContent = 'Reminder set'; b.disabled = true; } }
  function onChange(ev) { var el = ev.target; if (el.hasAttribute('data-sp-ptype') && pending) { pending.type = el.value; return show(cur); }
    var ek = el.getAttribute('data-sp-eat'); if (ek && ek in eat) { keepDraft(); eat[ek] = String(el.value || '').slice(0, 40); return show(cur); }
    var gk = el.getAttribute('data-sp-goway') || el.getAttribute('data-sp-gocell') || el.getAttribute('data-sp-gomin') || el.getAttribute('data-sp-gonote');
    if (gk) { var gt = tripOf(cur); if (!gt) return; var gc = goAll(gt)[gk] || ['', 0, ''];
      if (el.hasAttribute('data-sp-goway') || el.hasAttribute('data-sp-gocell')) gc[0] = el.value; else if (el.hasAttribute('data-sp-gomin')) gc[1] = Math.max(0, Math.min(1440, Math.round(+el.value || 0))); else gc[2] = String(el.value || '').trim().slice(0, 80);
      keepDraft(); goSave(gt, gk, gc); return show(cur); } var i = item(el); if (!i) return;
    if (el.hasAttribute('data-sp-nightly')) { if (stayRate(el.value)) i.nightly = stayRate(el.value); else delete i.nightly; stayCost(i); return done(); }
    if (el.hasAttribute('data-sp-price')) { if (el.value) i.price = +el.value; else delete i.price; return done(); }
    if (el.hasAttribute('data-sp-day')) i.date = el.value; else if (el.hasAttribute('data-sp-slot')) i.slot = el.value;
    else if (el.hasAttribute('data-sp-reserve')) { i.reserve = el.value; if (el.value === 'needed' && !i.reserveBy && i.date) i.reserveBy = addDays(i.date, -((suggestBooking(i) || {}).days || 3)); } else return;
    if (i.date && !i.slot) i.slot = typeOf(i).slots[0]; done(); }
  function addOption(t, f, choose, days) { var ty = BY[f.elements.namedItem('type').value]; if (!ty || !pending) return null;
    var fd = f.elements.namedItem('find'), typed = fd ? String(fd.value || '').trim() : '', own = !fd || f.elements.namedItem('name').value === typed;
    var ni = addSpot(t, ty, { name: own ? f.elements.namedItem('name').value : typed, place: own ? f.elements.namedItem('place').value : '', url: own ? (f.elements.namedItem('url') || {}).value : '', mapId: own && fd ? fd.getAttribute('data-map-id') || '' : '', pick: choose }); if (!ni) return null;
    if (ni.mapId && TA.mapUse) TA.mapUse('pick', ni);
    ni.date = pending.date; ni.slot = pending.slot; if (pending.pin) { ni.lat = pending.pin[0]; ni.lon = pending.pin[1]; } pending.pin = null; pending.draft = null; pending.note = '';
    if (days) { askVote(ni, days); return ni; } if (!choose && goers(t) && TA.group && TA.group.votable(t)) ni.voteAsk = true; if (choose) pending = null; done(); return ni; }
  function onSubmit(ev) { var rf = ev.target.closest('[data-sp-rowform]');
    if (rf) { ev.preventDefault(); var rt = tripOf(cur); if (!rt) return; var rid = rf.getAttribute('data-sp-rowform'), rl = String(rf.elements.namedItem('label').value || '').trim().slice(0, 24), re = rf.elements.namedItem('time'), rtm = re ? re.value : '', rv = rowsOf(rt);
      if (!rl || (re && !/^([01]\d|2[0-3]):[0-5]\d$/.test(rtm))) return;
      if (rid === 'new') { if (rv.a.filter(function (a) { return !a[3]; }).length >= ROW_MAX) return; rv.a.push(['r' + X().uid().replace(/[^a-z0-9]/gi, '').toLowerCase().slice(-8), rl, rtm, 0]); }
      else if (BASE.some(function (q) { return q[0] === rid; })) { var b0 = BASE.filter(function (q) { return q[0] === rid; })[0]; if (rl === b0[1]) delete rv.n[rid]; else rv.n[rid] = rl; }
      else rv.a.forEach(function (a) { if (a[0] === rid) { a[1] = rl; a[2] = rtm; } });
      saveRows(rt, rv); rowEdit = ''; return show(cur); }
    var sf = ev.target.closest('[data-sp-addstay]');
    if (sf) { ev.preventDefault(); var st = tripOf(cur), sv = st && pending ? stayVals(sf) : null, sa = sv && addStay(st, sv, sv.nights, false); if (!sa) return; if (goers(st) && TA.group && TA.group.votable(st)) sa.voteAsk = true;
      pending.pin = null; pending.note = ''; pending.draft = { nights: sv.nights, kind: sv.kind }; return done(); }
    var pf = ev.target.closest('[data-sp-addslot]');
    if (pf) { ev.preventDefault(); var pt = tripOf(cur), pty = BY[pf.elements.namedItem('type').value]; if (!pt || !pty || !pending) return;
      addOption(pt, pf, false); return; }
    var vf = ev.target.closest('[data-sp-propose]');
    if (vf) { ev.preventDefault(); var vt = tripOf(cur), vty = BY[vf.elements.namedItem('type').value]; if (!vt || !vty) return;
      if (addSpot(vt, vty, { name: vf.elements.namedItem('name').value, place: vf.elements.namedItem('place').value, url: vf.elements.namedItem('url').value, voteAsk: true })) show(cur); return; }
    var f = ev.target.closest('[data-sp-add]'); if (!f) return; ev.preventDefault(); var t = tripOf(cur), ty = BY[f.dataset.spAdd]; if (!t || !ty) return;
    var g = function (n) { var el = f.elements.namedItem(n); return el ? (el.type === 'checkbox' ? el.checked : el.value) : ''; };
    if (addSpot(t, ty, { name: g('name'), place: g('place'), url: g('url'), voteAsk: g('voteAsk') })) { open[ty.id] = true; show(cur); } }
  function text(t) { var x = X(), p = plan(t), out = [t.name + ': Daily Itinerary'];
    p.days.forEach(function (d, k) { out.push('', 'Day ' + (k + 1) + ', ' + x.fmtDate(d.date));
      var it = TA.plan && TA.plan.days ? TA.plan.days(t).filter(function (q) { return q.date === d.date; })[0] : null;
      if (it) it.events.filter(function (v) { return v.leg || v.kind === 'checkin' || v.kind === 'checkout' || (v.item && !typeOf(v.item)); }).forEach(function (v) { out.push('  ' + (v.time && v.kind !== 'checkin' && v.kind !== 'checkout' ? ampm(v.time) + '  ' : '') + TA.plan.evText(v)); });
      SLOTS.forEach(function (s) { d.slots[s[0]].forEach(function (i) { out.push('  ' + ampm(s[2]) + '  ' + i.name + (i.place ? ' (' + i.place + ')' : '') + (i.reserve === 'confirmed' ? ' [booked]' : i.reserve === 'needed' ? ' [book it]' : '')); }); }); });
    return out.join('\n'); }

  function fromHash() { var h = location.hash.match(/^#plan\/([^/?]+)/); if (h) { view = 'days'; pending = null; show(decodeURIComponent(h[1])); } }
  window.addEventListener('hashchange', fromHash);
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
  if (/^#plan\//.test(location.hash)) window.dispatchEvent(new HashChangeEvent('hashchange'));
  window.addEventListener('ta:weather', function () { if (cur && /^#plan\//.test(location.hash) && view === 'days') show(cur); });
  function late() { if (cur && /^#plan\//.test(location.hash)) show(cur); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', late); else setTimeout(late, 0);
})();
