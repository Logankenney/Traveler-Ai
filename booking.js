(function () {
  'use strict';
  // Booking desk: the Daily Itinerary's Bookings view. Every journey, night and spot that needs booking in one list, each
  // with its status, confirmation, price (with the exchange rate on the day it was booked), deadlines, price checks and
  // who is booking it. Traveler Ai never books or pays: the links open each site with the trip's details filled in.
  var TA = window.TravelerAi;
  if (!TA || !TA.ext) return;
  function X() { return TA.ext(); }
  function F() { return window.TravelerAiFx || null; }
  var DEMO = typeof window.TA_DEMO === 'function', pop = null, pend = null, popTimer = null;

  var ST = [['', 'Not needed'], ['needed', 'To book'], ['held', 'Held'], ['requested', 'Rova is booking'], ['booked', 'Booked'], ['confirmed', 'Confirmed'], ['walkin', 'Walk in'], ['cancelled', 'Cancelled']];
  var LABEL = {}; ST.forEach(function (s) { LABEL[s[0]] = s[1]; });
  var OPEN = { needed: 1, held: 1, requested: 1 }, DONE = { booked: 1, confirmed: 1 };
  var AHEAD = { flight: [60, 'Fares are usually lowest 1 to 3 months ahead'], train: [30, 'Advance train fares open weeks ahead and sell out'], boat: [21, 'Ferries with cars or cabins fill up'],
    car: [21, 'Rental cars cost more close to the date'], stay: [30, 'The best rooms go first'] };
  var BOOKABLE = { flight: 1, train: 1, boat: 1, car: 1 };
  var NAMES = { 'booking.com': 'Booking.com', 'hotels.com': 'Hotels.com', vrbo: 'Vrbo', getyourguide: 'GetYourGuide', opentable: 'OpenTable', jetblue: 'JetBlue', easyjet: 'easyJet', ihg: 'IHG', klm: 'KLM' };
  var PAID = [['', 'Not paid yet'], ['now', 'Paid in full'], ['part', 'Deposit paid'], ['there', 'Pay there']];

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function addDays(d, n) { var t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() + n); return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate()); }
  function tripOf(id) { return X().db.trips.filter(function (t) { return t.id === id; })[0] || null; }
  function bk(r) { return r.book && typeof r.book === 'object' ? r.book : {}; }
  function cents(v) { var n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null; }
  function luhn(s) { var d = String(s).replace(/\D/g, ''); if (d.length < 13 || d.length > 19) return false; var sum = 0;
    for (var i = 0; i < d.length; i++) { var v = +d[d.length - 1 - i]; if (i % 2) { v *= 2; if (v > 9) v -= 9; } sum += v; } return sum % 10 === 0; }
  function people(t) { var G = TA.group; return G && G.travellers ? G.travellers(t) : [{ who: TA.profiles ? TA.profiles.active() : 'me', name: 'Me', me: true }]; }
  function party(t) { var n = people(t).filter(function (p) { return p.me || p.invite === 'joined' || p.invite === 'accepted'; }).length; return Math.max(1, +t.party || n || 1); }

  // the trip's rows: journeys, stays, nights with no stay, and spots that need a booking
  function status(r, kind) { if (typeof r.reserve === 'string' && (r.reserve in LABEL)) return r.reserve;
    if (bk(r).ref || r.ref) return 'confirmed';
    if (r.costKind === 'booked' || r.costKind === 'paid') return 'booked';
    var d = r.depart || r.date || ''; if (d && d < X().today()) return kind === 'leg' && !BOOKABLE[r.mode] ? '' : 'booked';
    if (kind === 'leg') return BOOKABLE[r.mode] ? 'needed' : '';
    return kind === 'stay' ? 'needed' : ''; }
  function rows(t) { var x = X(), out = [], S = TA.spots, today = x.today();
    x.db.legs.filter(function (l) { return l.tripId === t.id && !l.archived; }).forEach(function (l) { var m = x.modeOf(l.mode);
      out.push({ kind: 'leg', id: l.id, rec: l, icon: m.icon, name: m.label + ' ' + l.from + ' → ' + l.to, date: l.depart || '', time: l.departTime || '', ahead: AHEAD[l.mode] }); });
    x.db.items.filter(function (i) { return i.tripId === t.id && i.category === 'hotel' && !i.archived && i.plan !== 'idea'; }).forEach(function (i) {
      out.push({ kind: 'stay', id: i.id, rec: i, icon: '🛏', name: i.name, date: i.date || '', end: i.endDate || '', ahead: AHEAD.stay }); });
    if (S) S.bookings(t).forEach(function (b) { var i = b.i;
      out.push({ kind: 'spot', id: i.id, rec: i, icon: S.typeOf(i).icon, name: i.name, date: i.date || '', time: i.slot && S.SLOTS.filter(function (s) { return s[0] === i.slot; }).map(function (s) { return s[2]; })[0] || '', by: b.by, why: (S.suggestBooking(i) || {}).why }); });
    nights(t).forEach(function (g) { out.push({ kind: 'night', id: 'n' + g.from, icon: '🌙', name: 'No stay yet: ' + (g.n === 1 ? 'night of ' + x.fmtDate(g.from) : g.n + ' nights from ' + x.fmtDate(g.from)) + (g.where ? ' in ' + g.where : ''), date: g.from, end: addDays(g.from, g.n), where: g.where, ahead: AHEAD.stay, st: 'needed' }); });
    out.forEach(function (r) { if (r.rec) r.st = status(r.rec, r.kind); var b = r.rec ? bk(r.rec) : {};
      if (!r.by) r.by = (r.rec && r.rec.reserveBy) || (r.date && r.ahead ? addDays(r.date, -r.ahead[0]) : '');
      if (r.by && r.date && r.by < today && r.date >= today && !(r.rec && r.rec.reserveBy)) r.by = today;
      r.open = !!OPEN[r.st]; r.late = r.open && r.by && r.by <= today && (!r.date || r.date >= today);
      r.cancelSoon = (r.st === 'held' || DONE[r.st]) && b.cancelBy && b.cancelBy >= today && x.daysBetween(today, b.cancelBy) <= 3;
      r.holdSoon = r.st === 'held' && b.heldUntil && b.heldUntil >= today && x.daysBetween(today, b.heldUntil) <= 2; });
    var rank = function (r) { return r.late || r.cancelSoon || r.holdSoon ? 0 : r.open ? 1 : DONE[r.st] ? 2 : 3; };
    return out.filter(function (r) { return r.st !== '' || r.kind === 'leg' && BOOKABLE[r.rec.mode]; })
      .sort(function (a, b) { var k = rank(a) - rank(b); if (k) return k; var p = (a.open ? a.by : a.date) || '9', q = (b.open ? b.by : b.date) || '9'; return p < q ? -1 : p > q ? 1 : 0; }); }
  function nights(t) { var P = TA.plan && TA.plan.days ? TA.plan.days(t) : null, out = [], cur = null, today = X().today(); if (!P || !t.start || !t.end) return out;
    P.forEach(function (d, k) { var open = k < P.length - 1 && !d.stay && d.date >= today;
      if (open && cur && cur.where === (d.where || '')) cur.n++; else if (open) { cur = { from: d.date, n: 1, where: d.where || t.destination || '' }; out.push(cur); } else cur = null; }); return out; }

  // money: everything shown in the traveller's currency, each booking at the rate of the day it was booked
  function amt(r) { var x = X(), rec = r.rec || {}, b = bk(rec), cur = (rec.currency || '').toUpperCase() || 'USD', n = cents(rec.cost);
    var plan = cents(b.plan != null ? b.plan : DONE[r.st] || r.st === 'cancelled' ? '' : rec.cost), price = DONE[r.st] || r.st === 'held' ? cents(b.price != null ? b.price : rec.cost) : null;
    var paid = r.st === 'cancelled' ? cents(b.fee) : b.paid === 'now' ? price : b.paid === 'part' ? cents(b.deposit) : null;
    if (r.st === 'cancelled') { plan = null; price = paid; }
    return { cur: cur, plan: plan, price: r.st === 'held' ? null : price, held: r.st === 'held' ? price : null, paid: paid, day: b.rateDay || (b.at || '').slice(0, 10) || x.today(), n: n }; }
  // Prices always show in US dollars (Logan 2026-12-13 06:49Z), at the exchange rate of the day nearest the price's own
  // date, with the original price in lighter, smaller type below it.
  function conv(n, cur, day) { if (n == null) return null; var f = F(); if (!f || !f.inUsd) return cur === 'USD' ? n : null; return cur === 'USD' ? n : f.inUsd(n, cur, day); }
  function shown(n) { var f = F(); return f && f.dollarsUsd ? f.dollarsUsd(n) : '$' + n.toFixed(2); }
  function rateNote(c, day) { var f = F(), rt = f ? f.rate(c, day, 'USD') : null; return rt ? ' · 1 ' + c + ' = ' + (Math.round(rt * 10000) / 10000) + ' USD on ' + X().fmtDate(F().day(day)) : ''; }
  function dual(n, c, day, pre, note) { var x = X(), e = x.esc; c = String(c || 'USD').toUpperCase(); if (n == null) return ''; var u = conv(n, c, day);
    if (c === 'USD') return '<span class="bk-stack"><span class="bk-usd">' + e(pre || '') + e(shown(n)) + '</span></span>';
    return '<span class="bk-stack"><span class="bk-usd">' + e(pre || '') + e(u == null ? x.money(n, c) : shown(u)) + '</span><span class="bk-orig">' + e(u == null ? 'US dollars once the rate loads' : x.money(n, c) + (note ? rateNote(c, day) : '')) + '</span></span>'; }
  function priceText(r) { var a = amt(r), v = a.price != null ? a.price : a.held != null ? a.held : a.plan; if (v == null) return r.st === 'cancelled' ? 'Cancelled at no cost' : '';
    return dual(v, a.cur, a.day, r.st === 'cancelled' ? 'cancellation fee ' : a.price != null ? '' : a.held != null ? 'held at ' : 'planned ', true); }
  function rollup(t, list) { var tot = { plan: 0, booked: 0, held: 0, paid: 0, wait: 0 }, day = {}, who = {};
    list.forEach(function (r) { if (!r.rec) return; var a = amt(r), add = function (k, v) { var c = conv(v, a.cur, a.day); if (v == null) return 0; if (c == null) { tot.wait++; return 0; } tot[k] += c; return c; };
      var p = add('plan', a.plan != null ? a.plan : a.price), b = add('booked', a.price); add('held', a.held); add('paid', a.paid);
      var d = r.date || 'no day'; day[d] = day[d] || { plan: 0, booked: 0 }; day[d].plan += p; day[d].booked += b;
      var w = bk(r.rec).who; if (w && b) who[w] = (who[w] || 0) + b; });
    Object.keys(tot).forEach(function (k) { tot[k] = Math.round(tot[k] * 100) / 100; }); return { tot: tot, day: day, who: who }; }

  // booking links: the place's own site first, then searches with the trip's dates, times and party filled in
  function q(s) { return encodeURIComponent(String(s || '').trim()); }
  // every site to book on (prefilled where the site's address allows it); the row shows the first 3, Price check compares them all
  function links(t, r, all) { var x = X(), rec = r.rec || {}, n = party(t), out = [], end = r.end || (r.date ? addDays(r.date, 1) : ''), city = r.where || rec.place || t.destination || '';
    if (rec.url && /^https:\/\//.test(rec.url)) out.push(['Their site', rec.url]);
    if (r.kind === 'leg') { var m = rec.mode;
      if (m === 'flight') { out.push(['Google Flights', 'https://www.google.com/travel/flights?q=' + q('Flights from ' + rec.from + ' to ' + rec.to + ' on ' + r.date + ' ' + n + ' adult' + (n > 1 ? 's' : ''))]);
        out.push(['Skyscanner', 'https://www.skyscanner.com/transport/flights-from/' + q(rec.from) + '/?adults=' + n]);
        out.push(['Kayak', 'https://www.kayak.com/flights/' + q(rec.from) + '-' + q(rec.to) + '/' + r.date + '/' + n + 'adults']);
        out.push(['Expedia', 'https://www.expedia.com/Flights-Search?trip=oneway&leg1=' + q('from:' + rec.from + ',to:' + rec.to + ',departure:' + r.date) + '&passengers=' + q('adults:' + n)]); }
      else if (m === 'car') out.push(['Kayak cars', 'https://www.kayak.com/cars/' + q(rec.from) + '/' + r.date + '/' + (t.end || r.date)]);
      if (m !== 'flight') out.push(['Rome2Rio', 'https://www.rome2rio.com/map/' + q(rec.from) + '/' + q(rec.to)]); }
    else if (r.kind === 'stay' || r.kind === 'night') { var nm = r.kind === 'stay' ? rec.name + ' ' + city : city;
      out.push(['Booking.com', 'https://www.booking.com/searchresults.html?ss=' + q(nm) + '&checkin=' + r.date + '&checkout=' + end + '&group_adults=' + n + '&no_rooms=1']);
      out.push(['Airbnb', 'https://www.airbnb.com/s/' + q(city) + '/homes?checkin=' + r.date + '&checkout=' + end + '&adults=' + n]);
      out.push(['Google Hotels', 'https://www.google.com/travel/search?q=' + q(nm + ' ' + r.date + ' to ' + end)]);
      out.push(['Expedia', 'https://www.expedia.com/Hotel-Search?destination=' + q(nm) + '&startDate=' + r.date + '&endDate=' + end + '&adults=' + n]);
      out.push(['Hotels.com', 'https://www.hotels.com/Hotel-Search?destination=' + q(nm) + '&startDate=' + r.date + '&endDate=' + end + '&adults=' + n]);
      out.push(['Kayak', 'https://www.kayak.com/hotels/' + q(nm) + '/' + r.date + '/' + end + '/' + n + 'adults']);
      out.push(['Vrbo', 'https://www.vrbo.com/search?destination=' + q(city) + '&startDate=' + r.date + '&endDate=' + end + '&adults=' + n]); }
    else { var ty = TA.spots ? TA.spots.typeOf(rec) : null, eat = ty && ty.lane === 'eat';
      if (eat) out.push(['OpenTable', 'https://www.opentable.com/s?term=' + q(rec.name + ' ' + city) + (r.date ? '&dateTime=' + q(r.date + 'T' + (r.time || '19:30')) : '') + '&covers=' + n]);
      else out.push(['GetYourGuide', 'https://www.getyourguide.com/s/?q=' + q(rec.name + ' ' + city) + (r.date ? '&date_from=' + r.date + '&date_to=' + r.date : '')]);
      out.push(['Google Maps', 'https://www.google.com/maps/search/?api=1&query=' + q(rec.name + ' ' + city)]);
      if (!eat) out.push(['Viator', 'https://www.viator.com/searchResults/all?text=' + q(rec.name + ' ' + city)]);
      out.push(['Tripadvisor', 'https://www.tripadvisor.com/Search?q=' + q(rec.name + ' ' + city)]); }
    return all ? out : out.slice(0, 3); }

  // price checks: each price the traveller saw, kept on the record (newest last), never more than 20
  function prices(rec) { return Array.isArray(rec.bookPrices) ? rec.bookPrices.filter(function (p) { return p && cents(p.p) != null; }) : []; }
  // the row shows the lowest of each site's newest price (or the last one seen when only one site was checked)
  function trend(r) { var x = X(), e = x.esc, ps = r.rec ? prices(r.rec) : []; if (!ps.length) return ''; var a = amt(r), per = {}, usd = function (p) { return conv(cents(p.p), (p.c || a.cur).toUpperCase(), String(p.at).slice(0, 10)); };
    ps.forEach(function (p) { per[(p.s || '').toLowerCase()] = p; }); var keys = Object.keys(per), last = ps[ps.length - 1];
    if (keys.length > 1) keys.forEach(function (k) { var v = usd(per[k]), b = usd(last); if (v != null && b != null && v < b) last = per[k]; });
    var prev = keys.length < 2 && ps.length > 1 ? ps[ps.length - 2] : null, ref = a.price != null ? conv(a.price, a.cur, a.day) : prev ? usd(prev) : conv(a.plan, a.cur, a.day), lc = (last.c || a.cur).toUpperCase(), lu = usd(last);
    var s = (keys.length > 1 ? 'Lowest seen ' : 'Last seen ') + (lu == null ? '<b>' + e(x.money(cents(last.p), lc)) + '</b>' : '<span class="bk-stack"><b class="bk-usd">' + e(shown(lu)) + '</b>' + (lc !== 'USD' ? '<span class="bk-orig">' + e(x.money(cents(last.p), lc)) + '</span>' : '') + '</span>') + (last.s ? ' on ' + e(last.s) : '') + ' (' + e(x.fmtDate(String(last.at).slice(0, 10))) + ')';
    if (ref != null && lu != null) { var d = Math.round((lu - ref) * 100) / 100;
      if (d) s += ' <b class="bk-' + (d < 0 ? 'down' : 'up') + '">' + (d < 0 ? '▼ ' : '▲ ') + e(shown(Math.abs(d))) + (a.price != null ? ' vs what you paid' : prev ? ' since the check before' : ' vs planned') + '</b>';
      if (d < 0 && a.price != null && bk(r.rec).cancelBy && bk(r.rec).cancelBy >= x.today()) s += ' · cheaper now and free cancellation runs to ' + e(x.fmtDate(bk(r.rec).cancelBy)) + ': rebook to save'; }
    return s; }

  // deadlines in the calendar: book by, free cancellation ends, hold ends
  function events(t) { var x = X(), out = []; (t ? [t] : x.db.trips.filter(function (q) { return x.tripStatus(q) !== 'past'; })).forEach(function (tr) {
    rows(tr).forEach(function (r) { var b = r.rec ? bk(r.rec) : {};
      if (r.open && r.by) out.push({ uid: 'bk-by-' + r.id, title: '🧾 Book by today: ' + r.name, date: r.by, where: '', note: (r.ahead ? r.ahead[1] + '. ' : '') + 'Trip: ' + tr.name });
      if (b.cancelBy && (r.st === 'held' || DONE[r.st])) out.push({ uid: 'bk-cx-' + r.id, title: '⏳ Free cancellation ends: ' + r.name, date: b.cancelBy, where: '', note: 'Trip: ' + tr.name });
      if (b.heldUntil && r.st === 'held') out.push({ uid: 'bk-hold-' + r.id, title: '⏳ Hold ends: ' + r.name, date: b.heldUntil, where: '', note: 'Trip: ' + tr.name }); }); }); return out; }
  function remind(t, r, kind, date, title) { var x = X(); if (!date) return false;
    if (x.db.reminders.some(function (m) { return m.spotId === r.id && m.kind === kind && !m.done && m.date === date; })) return false;
    x.db.reminders.forEach(function (m) { if (m.spotId === r.id && m.kind === kind && !m.done) m.done = true; });
    x.db.reminders.push({ id: x.uid(), kind: kind, title: title, date: date, tripId: t.id, spotId: r.id, notes: '', done: false }); return true; }
  function closeReminders(r) { X().db.reminders.forEach(function (m) { if (m.spotId === r.id && m.kind === 'booking' && !m.done) m.done = true; }); }

  function log(t, r, st) { if (DEMO) return; var ev = { trip: t.id, booking: st || r.st, kind: r.kind };
    try { var h = window.TA_HOOK; if (h && h.event) h.event('booking', ev); } catch (e) { }
    try { window.dispatchEvent(new CustomEvent('ta:booking', { detail: ev })); } catch (e) { } }

  // the view
  var cur = null;
  function view(t) { var x = X(), e = x.esc, list = rows(t), today = x.today(), want = list.filter(function (r) { return r.st !== 'walkin' && r.st !== 'cancelled' && r.st !== ''; }),
    done = want.filter(function (r) { return DONE[r.st]; }).length, pct = want.length ? Math.round(done / want.length * 100) : 100, ro = rollup(t, list), ppl = people(t), f = F();
    cur = t.id;
    var alerts = list.filter(function (r) { return r.late || r.cancelSoon || r.holdSoon; });
    var head = '<div class="bk-desk" data-bk-trip="' + e(t.id) + '"><p class="small">Book on each site in a pop-up with your dates and party filled in, then mark it here: costs, reminders and the calendar follow. Rova never books, pays or sends anything.</p>' +
      '<div class="bk-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '" aria-label="Booked"><span style="width:' + pct + '%"></span></div>' +
      '<p class="bk-progt"><b>' + done + ' of ' + want.length + ' booked</b>' + (want.length - done ? ' · ' + (want.length - done) + ' still to book' : want.length ? ' · everything is booked' : '') + '</p>' +
      '<div class="sp-stats bk-money"><div><b>' + e(shown(ro.tot.plan)) + '</b><span>planned</span></div><div><b>' + e(shown(ro.tot.booked)) + '</b><span>booked</span></div>' +
      (ro.tot.held ? '<div><b>' + e(shown(ro.tot.held)) + '</b><span>on hold</span></div>' : '') + '<div><b>' + e(shown(ro.tot.paid)) + '</b><span>paid</span></div><div><b>' + e(shown(Math.max(0, Math.round((ro.tot.booked - ro.tot.paid) * 100) / 100))) + '</b><span>still to pay</span></div>' +
      (ppl.length > 1 ? '<div><b>' + e(shown(Math.round(ro.tot.booked / ppl.length * 100) / 100)) + '</b><span>each, split ' + ppl.length + ' ways</span></div>' : '') + '</div>' +
      (ro.tot.wait ? '<p class="small">' + ro.tot.wait + ' price' + (ro.tot.wait === 1 ? ' is' : 's are') + ' waiting for an exchange rate (US dollars pending).</p>' : '') +
      (alerts.length ? '<div class="bk-alerts" role="status">' + alerts.map(function (r) { var b = bk(r.rec || {});
        return '<p>⚠ ' + e(r.late ? 'Book ' + r.name + (r.by < today ? ': was due ' + x.fmtDate(r.by) : ' today') : r.holdSoon ? 'Hold on ' + r.name + ' ends ' + x.fmtDate(b.heldUntil) : 'Free cancellation on ' + r.name + ' ends ' + x.fmtDate(b.cancelBy)) + '</p>'; }).join('') + '</div>' : '');
    var body = popBar(t) + (list.length ? '<div class="list bk-list">' + list.map(function (r) { return row(t, r, ppl); }).join('') + '</div>' : '<p class="empty">Nothing to book yet. Add journeys, stays and spots in Day by day.</p>');
    var days = Object.keys(ro.day).filter(function (d) { return ro.day[d].plan || ro.day[d].booked; }).sort();
    var cost = days.length ? '<details class="bk-days"><summary>Costs by day</summary><table class="bk-t"><thead><tr><th>Day</th><th>Planned</th><th>Booked</th></tr></thead><tbody>' + days.map(function (d) {
      return '<tr><td>' + e(d === 'no day' ? 'No day yet' : x.fmtDate(d)) + '</td><td>' + e(shown(Math.round(ro.day[d].plan * 100) / 100)) + '</td><td>' + e(shown(Math.round(ro.day[d].booked * 100) / 100)) + '</td></tr>'; }).join('') + '</tbody></table></details>' : '';
    return head + body + cost + group(t, list, ppl, ro) + hints(t) + '</div>'; }
  function row(t, r, ppl) { var x = X(), e = x.esc, b = r.rec ? bk(r.rec) : {}, meta = [], ref = b.ref || (r.rec && r.rec.ref) || '';
    meta.push(r.date ? x.fmtDate(r.date) + (r.end && r.kind !== 'leg' ? ' to ' + x.fmtDate(r.end) : '') + (r.time && TA.spots ? ', ' + TA.spots.ampm(r.time) : '') : 'no day yet');
    if (r.open && r.by) meta.push((r.late ? 'book now' : 'book by ' + x.fmtDate(r.by)));
    if (ref) meta.push('Confirmation ' + ref);
    if (b.site) meta.push('on ' + b.site);
    if (b.cancelBy && (r.st === 'held' || DONE[r.st])) meta.push('free cancellation to ' + x.fmtDate(b.cancelBy));
    if (b.heldUntil && r.st === 'held') meta.push('held until ' + x.fmtDate(b.heldUntil));
    if (b.paid) meta.push(PAID.filter(function (p) { return p[0] === b.paid; })[0][1]);
    if (b.rcpt) meta.push((b.rcptKind === 'grab' ? 'screen grab' : 'receipt') + ' attached' + (b.rcptSent ? ', sent to Receipts for review' : ''));
    var pt = r.rec ? priceText(r) : '', tr = r.rec ? trend(r) : '', who = b.who ? ppl.filter(function (p) { return p.who === b.who; })[0] : null;
    if (who && ppl.length > 1) meta.push((DONE[r.st] ? 'booked by ' : 'booking: ') + who.name);
    var noRef = DONE[r.st] && !ref;
    return '<div class="row sp-book bk-row bk-' + (r.st || 'none') + (r.late || r.cancelSoon || r.holdSoon ? ' late' : '') + '" data-bk-row="' + e(r.id) + '" data-bk-kind="' + r.kind + '"><span class="ico">' + r.icon + '</span><div class="bk-main">' +
      '<span class="title">' + e(r.name) + '</span> <span class="pill bk-pill">' + e(LABEL[r.st] || 'To book') + '</span><br><span class="meta">' + e(meta.join(' · ')) + '</span>' +
      (pt ? '<br><span class="meta bk-price">' + (/^<span/.test(pt) ? pt : e(pt)) + '</span>' : '') + (tr ? '<br><span class="meta bk-trend">' + tr + '</span>' : '') +
      (noRef ? '<br><span class="meta bk-noref">Add the confirmation number so it is in the plan.</span>' : '') + (r.why && r.open ? '<br><span class="meta">' + e(r.why) + '</span>' : '') + '</div>' +
      acts(t, r, b) + '</div>'; }
  // one clear next step per row; everything else under More
  function acts(t, r, b) { var e = X().esc, L = links(t, r), done = DONE[r.st] || r.st === 'held', out = [], more = [];
    var a = function (l, cls, lead) { return '<a class="btn small' + cls + '" href="' + e(l[1]) + '" target="_blank" rel="noopener noreferrer" data-bk-link data-bk-site="' + e(l[0]) + '">' + (lead || '') + e(l[0]) + ' ↗</a>'; };
    if (r.open && L.length) out.push(a(L[0], '', 'Book on '));
    if (b.rcpt) out.push('<button type="button" class="btn small' + (out.length ? ' ghost' : '') + '" data-bk-receipt>🧾 Receipt</button>');
    if (r.rec) out.push('<button type="button" class="btn small' + (out.length || r.st === 'cancelled' || r.st === 'walkin' ? ' ghost' : '') + '" data-bk-mark>' + (done || r.st === 'cancelled' ? 'Edit booking' : 'Mark booked') + '</button>');
    // Price check sits right beside the row's main (black) button
    if (L.length) out.splice(out.length ? 1 : 0, 0, '<button type="button" class="btn small ghost bk-pc" data-bk-price aria-label="Compare prices for ' + e(r.name) + '">Price check</button>');
    if (r.rec) more.push('<label class="bk-more-st">Status <select data-bk-status aria-label="Booking status for ' + e(r.name) + '">' + ST.map(function (s) { return '<option value="' + s[0] + '"' + (r.st === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select></label>');
    (r.open ? L.slice(1) : L).forEach(function (l) { more.push(a(l, ' ghost')); });
    if (r.open && r.by) more.push('<button type="button" class="btn small ghost" data-bk-remind>Remind me</button>');
    return '<span class="acts bk-acts">' + out.join('') + (more.length ? '<details class="bk-more"><summary class="btn small ghost" aria-label="More for ' + e(r.name) + '">More</summary><div class="bk-more-pop">' + more.join('') + '</div></details>' : '') + '</span>'; }
  function group(t, list, ppl, ro) { if (ppl.length < 2) return ''; var x = X(), e = x.esc;
    var by = {}; list.forEach(function (r) { var w = r.rec ? bk(r.rec).who || '' : ''; (by[w] = by[w] || []).push(r); });
    return '<h4>Who is booking what</h4><div class="bk-group bk-who-list">' + ppl.concat([{ who: '', name: 'Nobody yet' }]).map(function (p) { var mine = by[p.who] || []; if (!mine.length && !p.who) return '';
      var open = mine.filter(function (r) { return r.open; }).length, noref = mine.filter(function (r) { return DONE[r.st] && !(bk(r.rec).ref || r.rec.ref); }).length;
      return '<div class="bk-who"><b>' + e(p.name) + '</b><span>' + e([mine.length + ' booking' + (mine.length === 1 ? '' : 's'), open ? open + ' still to book' : '', noref ? noref + ' without a confirmation number' : '', ro.who[p.who] ? shown(Math.round(ro.who[p.who] * 100) / 100) + ' booked' : ''].filter(Boolean).join(' · ')) + '</span></div>'; }).join('') + '</div>' +
      '<p class="small">Pick who books each one in Mark booked. Costs split as set on the trip breakdown.</p>'; }
  function hints(t) { var S = TA.spots; if (!S) return ''; var x = X(), e = x.esc;
    var h = X().db.items.filter(function (i) { if (i.tripId !== t.id || i.archived || i.plan === 'idea' || i.reserve || !S.typeOf(i)) return false; var s = S.suggestBooking(i); return s && s.reserve; });
    return h.length ? '<h4>Worth booking</h4><div class="list">' + h.map(function (i) { return '<div class="row" data-sp-row="' + e(i.id) + '"><span class="ico">' + S.typeOf(i).icon + '</span><div><span class="title">' + e(i.name) + '</span><br><span class="meta">' + e(S.suggestBooking(i).why) + '</span></div><span class="acts"><button type="button" class="btn small" data-sp-needs>Needs booking</button></span></div>'; }).join('') + '</div>' : ''; }

  // the Mark booked form
  function rowOf(t, id) { return rows(t).filter(function (r) { return r.id === id; })[0] || null; }
  function mark(t, r) { var x = X(), e = x.esc, rec = r.rec, b = bk(rec), ppl = people(t), a = amt(r), st = DONE[r.st] || r.st === 'held' || r.st === 'cancelled' ? r.st : 'booked';
    var when = function (sts, html) { return html.replace('<label class="field"', '<label class="field" data-bk-show="' + sts + '"'); };
    var opt = function (list, v) { return list.map(function (o) { return '<option value="' + e(o[0]) + '"' + (o[0] === v ? ' selected' : '') + '>' + e(o[1]) + '</option>'; }).join(''); };
    x.openDialog((DONE[r.st] ? 'Edit booking: ' : 'Mark booked: ') + r.name,
      '<div class="bk-drop" data-bk-drop><div class="bk-drop-head"><b>Confirmation and receipt</b><span class="bk-rcpt-acts"><button type="button" class="btn small" data-bk-grab>📸 Screen grab</button>' +
      '<label class="btn small ghost bk-file">Choose file<input type="file" data-bk-file accept="image/png,image/jpeg,.pdf,.eml,.txt,.html"></label>' + (b.rcpt ? '<button type="button" class="btn small ghost" data-bk-rcview>See the one kept</button>' : '') + '</span></div>' +
      '<textarea name="paste" rows="3" data-bk-paste aria-label="Paste the confirmation" placeholder="Paste the confirmation email or a screenshot here, or drop its PDF or picture. The number and price fill in."></textarea>' +
      '<div class="bk-rcpt-pend" data-bk-pend></div><p class="small" data-bk-read aria-live="polite">' + e('The receipt is kept with this booking' + (TA.bookreceipts && TA.bookreceipts.signedIn() ? ', on this device and with your account.' : ', on this device.')) + '</p></div>' +
      '<div class="bk-grid">' + x.field('status', 'Status', 'select', opt(ST.filter(function (s) { return s[0] !== 'requested'; }), st)) +
      x.field('ref', 'Confirmation number', 'text', b.ref || rec.ref || '', 'maxlength="24" autocomplete="off" data-bk-ref') +
      x.field('price', 'Price', 'text', a.price != null ? a.price : a.held != null ? a.held : '', 'inputmode="decimal" placeholder="0.00" data-bk-amt') +
      x.field('cur', 'Currency', 'text', a.cur, 'maxlength="3" pattern="[A-Za-z]{3}" data-bk-cur') +
      x.field('paid', 'Paid', 'select', opt(PAID, b.paid || '')) +
      x.field('site', 'Booked on', 'text', b.site || (pop && pop.id === r.id && pop.own ? pop.site : ''), 'maxlength="40" placeholder="Booking.com, the airline…"') +
      when('held booked confirmed walkin', x.field('cancelBy', 'Free cancellation until', 'date', b.cancelBy || '')) + when('held', x.field('heldUntil', 'Held until', 'date', b.heldUntil || '')) +
      when('cancelled', x.field('fee', 'Cancellation fee', 'text', b.fee || '', 'inputmode="decimal"')) +
      (ppl.length > 1 ? x.field('who', 'Booked by', 'select', opt([['', 'Nobody yet']].concat(ppl.map(function (p) { return [p.who, p.name + (p.me ? ' (me)' : '')]; })), b.who || '')) : '') + '</div>' +
      '<details class="bk-moref"' + (b.deposit ? ' open' : '') + '><summary>Deposit (optional)</summary><div class="bk-grid">' + x.field('deposit', 'Deposit paid (if any)', 'text', b.deposit || '', 'inputmode="decimal"') + '</div></details>' +
      '<p class="small">The price is kept in its own currency and shown in yours at the rate of the day you save it. No card numbers: a number that looks like a payment card is refused. Nothing here books or pays.</p>',
      function (f) { return save(t, r, f); });
    var body = document.getElementById('dlg-body'); if (!body) return;
    var stSel = body.querySelector('[name="status"]'), showFor = function () { var v = stSel ? stSel.value : 'booked';
      Array.prototype.forEach.call(body.querySelectorAll('[data-bk-show]'), function (l) { l.hidden = l.getAttribute('data-bk-show').split(' ').indexOf(v) < 0; }); };
    if (stSel) stSel.addEventListener('change', showFor); showFor();
    var fill = function (text) { var R = TA.receipts, Sm = TA.smart, got = [], set = function (n, v) { var el = body.querySelector('[name="' + n + '"]'); if (el && v && !el.value) { el.value = v; got.push(n); } };
      var rr = R && R.read ? R.read(text, { currency: a.cur }) : null; if (rr) { set('ref', rr.confirmation); set('price', rr.total); set('cur', rr.currency); }
      if (Sm) { set('ref', Sm.bookingRef(text)); var m = Sm.money(text); if (m) { set('price', m.cost); set('cur', m.currency); } }
      var site = String(text).match(/\b(booking\.com|airbnb|expedia|hotels\.com|vrbo|agoda|trainline|opentable|resy|getyourguide|viator|tock|amtrak|eurostar|renfe|trenitalia|sncf|delta|united|american airlines|british airways|lufthansa|air france|klm|iberia|tap|ryanair|easyjet|jetblue|southwest|hertz|avis|sixt|enterprise|marriott|hilton|hyatt|ihg|accor)\b/i);
      if (site) { var sl = site[1].toLowerCase(); set('site', NAMES[sl] || (sl.length <= 4 ? sl.toUpperCase() : sl.replace(/\b\w/g, function (c) { return c.toUpperCase(); }))); }
      var out = body.querySelector('[data-bk-read]'); if (out) out.textContent = got.length ? 'Filled in: ' + got.map(function (n) { return { ref: 'confirmation number', price: 'price', cur: 'currency', site: 'booked on' }[n]; }).join(', ') + '. Check them before saving.' : 'Nothing to fill in found. Type the details below.'; };
    var pa = body.querySelector('[data-bk-paste]'), paT = null; if (pa) { pa.addEventListener('change', function () { if (pa.value.trim()) fill(pa.value.slice(0, 60000)); });
      pa.addEventListener('input', function () { clearTimeout(paT); paT = setTimeout(function () { if (pa.value.trim().length > 12) fill(pa.value.slice(0, 60000)); }, 350); }); }
    // a picture or PDF pasted or dropped anywhere on the form is read and kept as the receipt
    var takeFile = function (file, how) { var R = TA.receipts, out = body.querySelector('[data-bk-read]'); if (!file) return;
      if (!/^(image\/(png|jpeg)|application\/pdf)$/.test(file.type) && !/\.(eml|txt|html?)$/i.test(file.name || '')) { if (out) out.textContent = 'A receipt is a PDF, a PNG or JPEG picture, or a saved email.'; return; }
      if (out) out.textContent = 'Reading ' + (file.name || 'the picture') + '…';
      if (!R || !R.fileText) { if (/^image|pdf/.test(file.type)) attach({ blob: file, name: file.name || 'Pasted screenshot', kind: 'file', text: '' }); return; }
      R.fileText(file).then(function (res) { if (res && res.text) fill(res.text); else if (out) out.textContent = (res && res.note) || 'Kept it. Type the number and price below.';
        if (/^(image\/(png|jpeg)|application\/pdf)$/.test(file.type)) attach({ blob: file, name: how === 'paste' ? 'Pasted screenshot' : file.name, kind: 'file', text: res && res.text || '' }); }, function () { if (out) out.textContent = 'Could not read that file.'; }); };
    body.addEventListener('paste', function (ev) { var it = ev.clipboardData && ev.clipboardData.files && ev.clipboardData.files[0]; if (it && /^image\//.test(it.type)) { ev.preventDefault(); takeFile(it, 'paste'); } });
    var dz = body.querySelector('[data-bk-drop]'); if (dz) { ['dragenter', 'dragover'].forEach(function (k) { dz.addEventListener(k, function (ev) { ev.preventDefault(); dz.classList.add('over'); }); });
      ['dragleave', 'drop'].forEach(function (k) { dz.addEventListener(k, function () { dz.classList.remove('over'); }); });
      dz.addEventListener('drop', function (ev) { ev.preventDefault(); var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0]; if (f) takeFile(f, 'drop'); }); }
    var fi = body.querySelector('[data-bk-file]'); if (fi) fi.addEventListener('change', function () { takeFile(fi.files && fi.files[0], 'file'); });
    var gb = body.querySelector('[data-bk-grab]'); if (gb) gb.addEventListener('click', function () { grabFor(t, r, fill, attach); });
    var rv = body.querySelector('[data-bk-rcview]'); if (rv) rv.addEventListener('click', function () { var k = bk(rec); setTimeout(function () { TA.bookreceipts.view(k, r.name); }, 0); });
    function attach(o) { var B = TA.bookreceipts, box = body.querySelector('[data-bk-pend]'); if (!B || !box) return;
      if (B.luhnIn(o.text)) { pend = null; box.innerHTML = '<p class="bk-noref">This receipt shows what looks like a full payment card number, so it is not kept. Cover or crop the number and add it again.</p>'; return; }
      pend = { t: t.id, id: r.id, blob: o.blob, name: o.name, kind: o.kind, doc: o.doc || '', text: o.text || '' };
      var u = URL.createObjectURL(o.blob); box.innerHTML = (o.blob.type === 'application/pdf' ? '<span class="pill">PDF</span> ' : '<img class="bk-rcpt-thumb" src="' + u + '" alt="The receipt to keep">') +
        '<span class="small">' + x.esc((o.kind === 'grab' ? 'Screen grab' : o.kind === 'download' ? 'From Downloads: ' + o.name : o.name) + (o.doc ? ' · filed as ' + o.doc : '') + '. Kept when you save.') + '</span>'; }
    if (pend && pend.t === t.id && pend.id === r.id) { var p0 = pend; attach(p0); fill(p0.text || ''); } else pend = null;
    TA.bookdesk._attach = attach; TA.bookdesk._fill = fill; }
  // a screen grab of the booking window, read for the number and price, and kept as the receipt
  function grabFor(t, r, fill, attach) { var B = TA.bookreceipts, out = document.querySelector('#dlg-body [data-bk-read]'); if (!B) return;
    if (out) out.textContent = 'Pick the booking window, or draw the frame around the receipt…';
    B.grab({ title: 'Receipt: ' + r.name, trip: t.name }).then(function (g) { if (out) out.textContent = 'Reading the screen grab…';
      return B.textOf(g.blob, 'screen-grab.png').then(function (text) { if (fill && text) fill(text); else if (out) out.textContent = 'Kept the screen grab. Type the number and price below.';
        if (attach) attach({ blob: g.blob, name: 'Screen grab', kind: 'grab', doc: g.doc, text: text }); }); }, function (e) { if (out) out.textContent = (e && e.message) || 'The screen grab was cancelled.'; }); }

  // the booking site in a pop-up window: when it closes, ask whether it was booked
  function popOpen(t, r, url, site) { var w = null, W = 1100, H = 860;
    try { w = window.open(url, 'ta-booking', 'popup=yes,width=' + W + ',height=' + H + ',left=' + Math.max(0, Math.round((screen.availWidth - W) / 2)) + ',top=' + Math.max(0, Math.round((screen.availHeight - H) / 2))); } catch (e) { w = null; }
    if (!w) return false; try { w.opener = null; } catch (e) { }
    pop = { w: w, trip: t.id, id: r.id, name: r.name, site: site, own: /^(Booking\.com|Airbnb|OpenTable|GetYourGuide)$/.test(site), at: Date.now(), closed: false, files: [] }; clearInterval(popTimer);
    popTimer = setInterval(function () { var c = true; try { c = !pop || !pop.w || pop.w.closed; } catch (e) { c = true; } if (!c) return; clearInterval(popTimer);
      if (!pop) return; pop.closed = true; pop.w = null; var p = pop;
      if (TA.bookreceipts) TA.bookreceipts.downloads(p.at).then(function (l) { if (pop === p) { p.files = l.slice(0, 3); refresh(); } });
      refresh(); setTimeout(function () { var bar = document.querySelector('.bk-pop.done'); if (bar && bar.scrollIntoView) bar.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 50); }, 700);
    log(t, r, 'opened'); refresh(); return true; }
  function popBar(t) { if (!pop || pop.trip !== t.id) return ''; var e = X().esc;
    if (!pop.closed) return '<div class="bk-pop" role="status" data-bk-pop="' + e(pop.id) + '"><span>🪟 <b>' + e(pop.site) + '</b> is open in a pop-up for ' + e(pop.name) + '. Book there, then screen grab the confirmation or download the receipt.</span>' +
      '<span class="bk-pop-acts"><button type="button" class="btn small" data-bk-popgrab>📸 Screen grab it</button><button type="button" class="btn small ghost" data-bk-popfront>Show the pop-up</button></span></div>';
    return '<div class="bk-pop done" role="status" data-bk-pop="' + e(pop.id) + '"><span>Back from <b>' + e(pop.site) + '</b>. Did you book ' + e(pop.name) + '?</span>' +
      '<span class="bk-pop-acts">' + pop.files.map(function (f, k) { return '<button type="button" class="btn small' + (k ? ' ghost' : '') + '" data-bk-popfile="' + k + '">Use ' + e(f.name) + ' from Downloads</button>'; }).join('') +
      '<button type="button" class="btn small' + (pop.files.length ? ' ghost' : '') + '" data-bk-popyes>Yes, mark it booked</button>' +
      '<button type="button" class="btn small ghost" data-bk-popno>Not yet</button></span></div>'; }
  function popRow(t) { return pop && pop.trip === t.id ? rowOf(t, pop.id) : null; }
  function save(t, r, f) { var x = X(), rec = r.rec, b = Object.assign({}, bk(rec)), st = f.status in LABEL ? f.status : 'booked', ref = String(f.ref || '').trim().toUpperCase();
    if (luhn(ref) || [f.price, f.deposit, f.fee, f.site].some(function (v) { return luhn(v); })) return 'That looks like a payment card number. Traveler Ai never keeps card numbers.';
    if (ref && !/^[A-Z0-9][A-Z0-9 -]{1,23}$/.test(ref)) return 'A confirmation number is letters and digits only.';
    var price = f.price === '' ? null : cents(f.price), c = String(f.cur || '').toUpperCase() || (t.currency || 'USD').toUpperCase();
    if (f.price !== '' && price == null) return 'The price is a number, like 420 or 420.50.';
    if (!/^[A-Z]{3}$/.test(c)) return 'The currency is a three-letter code, like USD or EUR.';
    if (f.cancelBy && r.date && f.cancelBy > r.date) return 'Free cancellation ends after the date itself. Check the date.';
    if (b.plan == null && rec.cost && !DONE[r.st]) b.plan = cents(rec.cost);
    var now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), day = x.today(), fx = F();
    b.ref = ref; b.site = String(f.site || '').trim().slice(0, 40); b.paid = PAID.some(function (p) { return p[0] === f.paid; }) ? f.paid : '';
    b.deposit = f.deposit === '' ? '' : cents(f.deposit); b.cancelBy = /^\d{4}-\d{2}-\d{2}$/.test(f.cancelBy) ? f.cancelBy : ''; b.heldUntil = st === 'held' && /^\d{4}-\d{2}-\d{2}$/.test(f.heldUntil) ? f.heldUntil : '';
    b.fee = st === 'cancelled' && f.fee !== '' ? cents(f.fee) : ''; if (f.who != null) b.who = String(f.who).slice(0, 40);
    if (price != null) { if (b.price !== price || b.cur !== c) { b.at = now; b.rateDay = day; } b.price = price; b.cur = c;
      if (fx && c !== 'USD') { var rt = fx.rate(c, day, 'USD'); if (rt) { b.rate = Math.round(rt * 1e6) / 1e6; b.rateTo = 'USD'; } } }
    b.by = TA.profiles ? TA.profiles.active() : 'me'; b.updated = now; if (!b.first) b.first = now;
    rec.book = b; rec.reserve = st;
    if (r.kind === 'leg' && ref) rec.ref = ref;
    if (st === 'cancelled') { rec.cost = b.fee === '' || b.fee == null ? '' : String(b.fee); rec.currency = c; rec.costKind = rec.cost ? 'paid' : ''; }
    else if (price != null) { rec.cost = String(price); rec.currency = c; rec.costKind = b.paid === 'now' ? 'paid' : 'booked'; }
    if (DONE[st] || st === 'cancelled') closeReminders(r);
    if (b.cancelBy && (st === 'held' || DONE[st]) && b.cancelBy >= day) remind(t, r, 'cancel', b.cancelBy, 'Free cancellation ends: ' + r.name);
    if (b.heldUntil) remind(t, r, 'hold', b.heldUntil, 'Hold ends: ' + r.name);
    rec.updated = now; log(t, r, st); var withR = pend && pend.t === t.id && pend.id === r.id;
    setTimeout(function () { toast((DONE[st] ? '✓ ' : '') + r.name + ': ' + LABEL[st] + (st === 'cancelled' ? ', kept with its fee' : '') + (withR ? ', receipt attached' : '')); }, 0);
    if (pend && pend.t === t.id && pend.id === r.id && TA.bookreceipts) { var p = pend; pend = null;
      TA.bookreceipts.keep({ blob: p.blob, name: p.name, kind: p.kind, doc: p.doc, text: p.text, rec: rec.id, trip: t.id }).then(function (k) { rec.book = Object.assign({}, bk(rec), k); X().save(); log(t, r, 'receipt'); refresh();
        var c = bk(rec); TA.bookreceipts.send(c, { booking: r.name, trip: t.name, site: c.site, ref: c.ref, price: c.price, cur: c.cur, date: r.date || '', kind: r.kind }).then(function (ok) { if (ok) { rec.book = Object.assign({}, bk(rec), { rcptSent: 'yes' }); X().save(); refresh(); } }); },
        function (err) { toast((err && err.message) || 'The receipt was not kept.'); }); }
    if (pop && pop.trip === t.id && pop.id === r.id && pop.closed) pop = null;
    return null; }
  // Price check: every site for this row side by side, the last price seen on each, the lowest marked, and the
  // difference from what was planned or paid. The traveller opens each site (in the booking pop-up) and types the
  // price it shows; Traveler Ai never looks prices up or fetches anything.
  var cmp = null;
  // a price typed the way it is written (Logan 06:59Z): "$420", "€190", "£1,250.50", "190 EUR", "1.234,50 €", "C$300".
  // Without a symbol or code it is in the box's own currency (that site's last one, else the booking's).
  var SYM = [['US$', 'USD'], ['CA$', 'CAD'], ['C$', 'CAD'], ['AU$', 'AUD'], ['A$', 'AUD'], ['NZ$', 'NZD'], ['MX$', 'MXN'], ['HK$', 'HKD'], ['S$', 'SGD'], ['R$', 'BRL'],
    ['$', 'USD'], ['€', 'EUR'], ['£', 'GBP'], ['¥', 'JPY'], ['₹', 'INR'], ['₩', 'KRW'], ['฿', 'THB'], ['₺', 'TRY'], ['₱', 'PHP'], ['₪', 'ILS'], ['zł', 'PLN'], ['Fr.', 'CHF']];
  function typedPrice(v, def) { var s = String(v || '').trim(), c = ''; if (!s) return null; if (luhn(s)) return { card: true };
    var code = s.match(/\b([A-Za-z]{3})\b/); if (code && /^[A-Z]{3}$/.test(code[1].toUpperCase()) && !/^(per|for|and|the)$/i.test(code[1])) { c = code[1].toUpperCase(); s = s.replace(code[0], ' '); }
    for (var k = 0; k < SYM.length && !c; k++) if (s.indexOf(SYM[k][0]) >= 0) { c = SYM[k][1]; s = s.split(SYM[k][0]).join(' '); }
    var n = (s.match(/\d[\d.,\s]*/) || [''])[0].replace(/\s/g, ''); if (!n) return null;
    var dot = n.lastIndexOf('.'), com = n.lastIndexOf(',');
    if (dot >= 0 && com >= 0) n = dot > com ? n.replace(/,/g, '') : n.replace(/\./g, '').replace(',', '.');
    else if (com >= 0) n = /,\d{1,2}$/.test(n) && n.split(',').length === 2 ? n.replace(',', '.') : n.replace(/,/g, '');
    else if (dot >= 0 && /\.\d{3}$/.test(n) && n.split('.').length > 2) n = n.replace(/\./g, '');
    var p = cents(n); return p ? { p: p, c: c || String(def || 'USD').toUpperCase() } : null; }
  function symOf(c) { var hit = SYM.filter(function (s) { return s[1] === c; })[0]; return hit ? hit[0] : c + ' '; }
  function priceDialog(t, r) { var x = X(), e = x.esc, a = amt(r), rec = r.rec, ps = rec ? prices(rec) : [], L = links(t, r, true), last = {};
    ps.forEach(function (p) { if (p.s) last[p.s.toLowerCase()] = p; });
    ps.forEach(function (p) { if (p.s && !L.some(function (l) { return l[0].toLowerCase() === p.s.toLowerCase(); })) L.push([p.s, '']); });
    var refN = a.price != null ? a.price : a.plan, ref = conv(refN, a.cur, a.day), refWord = a.price != null ? 'you paid' : 'planned', inUsd = function (p) { return conv(cents(p.p), (p.c || a.cur).toUpperCase(), String(p.at).slice(0, 10)); };
    var low = null; L.forEach(function (l) { var p = last[l[0].toLowerCase()], v = p ? inUsd(p) : null; if (v != null && (!low || v < low.v)) low = { v: v, p: p, s: l[0] }; });
    var diff = function (p) { var u = inUsd(p); if (ref == null || u == null) return ''; var d = Math.round((u - ref) * 100) / 100; if (!d) return '<span class="bk-same">same as ' + refWord + '</span>';
      return '<b class="bk-' + (d < 0 ? 'down' : 'up') + '">' + (d < 0 ? '▼ ' : '▲ ') + e(shown(Math.abs(d))) + '</b> <span>vs ' + refWord + '</span>'; };
    cmp = { t: t.id, id: r.id, L: L };
    var head = refN != null ? 'You ' + (a.price != null ? 'paid ' : 'planned ') + '<b>' + dual(refN, a.cur, a.day) + '</b>' : 'No price planned yet';
    if (low) head += ' · Lowest seen <b>' + dual(cents(low.p.p), low.p.c || a.cur, String(low.p.at).slice(0, 10)) + '</b>' + ' on ' + e(low.s) + (ref != null && low.v < ref ? ', ' + e(shown(Math.round((ref - low.v) * 100) / 100)) + ' under' : '');
    var body = '<p class="hint">' + (rec ? 'Check now opens a site; press it again once the price shows and it is read from a screen grab, or type it. ' : '') + 'Traveler Ai keeps what you saw and marks the lowest. Nothing is fetched from the sites.</p>' +
      '<p class="bk-cmp-head">' + head + '</p>' +
      (rec && liveKind(r) ? '<div class="bk-live" data-bk-live><button type="button" class="btn small" data-bk-live-go>Live prices</button> <span class="small" data-bk-live-say>From Traveler Ai\'s price partners' + (TA.bookreceipts && TA.bookreceipts.signedIn() ? '' : ', once you are signed in') + '.</span><div class="bk-cmp bk-live-list" data-bk-live-list hidden></div></div>' : '') +
      '<div class="bk-cmp" role="table" aria-label="Prices on each site"><div class="bk-cmp-r bk-cmp-h" role="row"><span role="columnheader">Site</span><span role="columnheader">Last seen</span><span role="columnheader">Difference</span>' + '<span role="columnheader">' + (rec ? 'Price now' : '') + '</span>' + '<span role="columnheader"></span></div>' +
      L.map(function (l, i) { var p = last[l[0].toLowerCase()], best = low && low.s === l[0];
        return '<div class="bk-cmp-r' + (best ? ' bk-cmp-low' : '') + '" role="row" data-bk-cmp="' + e(l[0]) + '"><span role="cell"><b>' + e(l[0]) + '</b>' + (best ? ' <span class="pill bk-low">Lowest</span>' : '') + '</span>' +
          '<span role="cell">' + (p ? dual(cents(p.p), p.c || a.cur, String(p.at).slice(0, 10)) + '<span class="bk-orig">' + e(x.fmtDate(String(p.at).slice(0, 10))) + '</span>' : '<small>not checked</small>') + '</span>' +
          '<span role="cell">' + (p ? diff(p) : '') + '</span>' +
          '<span role="cell">' + (rec ? '<span class="bk-pin"><input name="p' + i + '" placeholder="' + e(symOf(((p && p.c) || a.cur).toUpperCase())) + '0.00" data-bk-def="' + e(((p && p.c) || a.cur).toUpperCase()) + '" aria-label="Price on ' + e(l[0]) + ', with its currency, like $420 or €190"><small class="bk-pin-usd" data-bk-usd aria-live="polite"></small></span>' : '') + '</span>' +
          '<span role="cell">' + (l[1] ? '<a class="btn small ghost" href="' + e(l[1]) + '" target="_blank" rel="noopener noreferrer" data-bk-cmp-open="' + i + '">' + (rec ? 'Check now' : 'Open ↗') + '</a>' : '') + '</span></div>'; }).join('') +
      (rec ? '<div class="bk-cmp-r bk-cmp-other" role="row"><span role="cell"><input name="so" maxlength="40" placeholder="Another site" aria-label="Another site"></span><span role="cell"></span><span role="cell"></span><span role="cell"><span class="bk-pin"><input name="po" placeholder="' + e(symOf(a.cur)) + '0.00" data-bk-def="' + e(a.cur) + '" aria-label="Price on another site, with its currency"><small class="bk-pin-usd" data-bk-usd aria-live="polite"></small></span></span><span role="cell"></span></div>' : '') + '</div>' +
      (rec ? '<p class="small bk-cmp-read" data-bk-cmp-read aria-live="polite"></p>' : '') +
      (rec ? '<label class="bk-again"><input type="checkbox" name="again" value="1" checked> Remind me to check again in a week</label>'
        : '<p class="small">Add this stay to the trip to keep the prices you see.</p>');
    x.openDialog('Price check: ' + r.name, body, function (f) { if (!rec) { cmp = null; return null; }
      var defOf = function (k) { var el = document.querySelector('#dlg-body [name="' + k + '"]'); return (el && el.getAttribute('data-bk-def')) || a.cur; }, BAD = 'Type the price with its currency, like $420, €190 or 190 EUR.', CARD = 'That looks like a payment card number. Traveler Ai never keeps card numbers.', now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), add = [], bad = '';
      L.forEach(function (l, i) { var v = f['p' + i]; if (!v) return; var g = typedPrice(v, defOf('p' + i)); if (g && g.card) bad = CARD; else if (!g) bad = bad || BAD; else add.push({ at: now, p: g.p, c: g.c, s: l[0].slice(0, 40) }); });
      Object.keys(f).forEach(function (k) { var m = /^lp(\d+)$/.exec(k); if (!m || !f[k]) return; var n = cents(f[k]), lc = String(f['lc' + m[1]] || a.cur).toUpperCase(), ls = String(f['ls' + m[1]] || '').trim().slice(0, 40);
        if (n && ls && /^[A-Z]{3}$/.test(lc)) add.push({ at: now, p: n, c: lc, s: ls }); });
      if (f.po) { var g = typedPrice(f.po, defOf('po')), so = String(f.so || '').trim().slice(0, 40); if (luhn(f.so) || (g && g.card)) return CARD;
        if (!g) bad = BAD; else if (!so) bad = 'Name the other site.'; else add.push({ at: now, p: g.p, c: g.c, s: so }); }
      if (bad) return bad; if (!add.length) { cmp = null; return null; }
      rec.bookPrices = prices(rec).concat(add).slice(-20);
      var again = document.querySelector('#dlg-body [name="again"]'); if (again && again.checked) remind(t, r, 'price', addDays(x.today(), 7), 'Check the price again: ' + r.name);
      log(t, r, 'price'); cmp = null; toast(r.name + ': ' + add.length + ' price' + (add.length === 1 ? '' : 's') + ' kept'); return null; }); }
  // Live prices (Logan 06:37Z "Both"): the signed-in traveller asks Traveler Ai's price partners through the
  // price-check function (flights: Duffel, stays: LiteAPI). Only places, dates and the party size are sent; each
  // partner stays off until its key is approved. Results are offered as rows to keep; nothing is booked.
  function liveKind(r) { var rec = r.rec || {}; return r.kind === 'leg' && rec.mode === 'flight' ? 'flight' : r.kind === 'stay' ? 'stay' : ''; }
  document.addEventListener('click', function (ev) { var el = ev.target.closest && ev.target.closest('[data-bk-live-go]'); if (!el || !cmp) return; ev.preventDefault();
    var x = X(), e = x.esc, t = tripOf(cmp.t), r = t && rowOf(t, cmp.id), A = TA.account, say = document.querySelector('#dlg-body [data-bk-live-say]'), list = document.querySelector('#dlg-body [data-bk-live-list]'); if (!r || !r.rec) return;
    var tell = function (m) { if (say) say.textContent = m; }, rec = r.rec, k = liveKind(r), cur = 'USD';
    if (DEMO || !A || !A.fresh || !(TA.bookreceipts && TA.bookreceipts.signedIn())) return tell('Sign in to see live prices from Traveler Ai\'s price partners.');
    var body = { kind: k, date: r.date, end: r.end || (r.date ? addDays(r.date, 1) : ''), adults: party(t), currency: cur, from: rec.from || '', to: rec.to || '', city: r.where || rec.place || t.destination || '', country: String(t.country || '').toUpperCase().slice(0, 2), name: k === 'stay' ? rec.name || '' : '' };
    el.disabled = true; tell('Asking the price partners…');
    A.fresh().then(function (se) { if (!se) throw new Error('Sign in to see live prices.'); return A.call('/functions/v1/price-check', { method: 'POST', body: body }, se.token); }).then(function (d) { d = d && (d.data || d) || {};
      var ps = Array.isArray(d.prices) ? d.prices.filter(function (p) { return p && cents(p.p) && /^[A-Z]{3}$/.test(p.c); }).slice(0, 6) : [];
      if (!ps.length) { tell(d.why || 'No live prices for these dates.'); return; }
      tell('Live now, ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '. Keep the ones you want, then Save.');
      list.hidden = false; list.innerHTML = ps.map(function (p, i) { var nm = String(p.seller || 'Partner').slice(0, 30) + ' (' + String(p.source || 'live').slice(0, 12) + ')';
        return '<div class="bk-cmp-r" role="row"><span role="cell"><b>' + e(p.seller || 'Partner') + '</b> <small>' + e(p.note || '') + '</small></span><span role="cell">' + dual(cents(p.p), p.c, x.today()) + '</span><span role="cell"><small>via ' + e(p.source || 'partner') + '</small></span>' +
          '<span role="cell"><label class="bk-again"><input type="checkbox" data-bk-live-keep="' + i + '"> Keep</label></span><span role="cell"><input type="hidden" name="ls' + i + '" value="' + e(nm) + '"><input type="hidden" name="lc' + i + '" value="' + e(p.c) + '"><input type="hidden" name="lp' + i + '" value="" data-bk-live-p="' + e(String(cents(p.p))) + '"></span></div>'; }).join(''); },
      function (er) { tell((er && er.message) || 'The price partners did not answer. Try again in a minute.'); }).then(function () { el.disabled = false; }); }, true);
  document.addEventListener('change', function (ev) { var el = ev.target; if (!el || !el.hasAttribute || !el.hasAttribute('data-bk-live-keep')) return;
    var h = document.querySelector('#dlg-body [name="lp' + el.getAttribute('data-bk-live-keep') + '"]'); if (h) h.value = el.checked ? h.getAttribute('data-bk-live-p') : ''; });
  // Check now: the first press opens that site in the booking pop-up (a plain new tab if pop-ups are blocked); the
  // second press screen grabs it (the Windows app's Screen Grab, else the browser's window picker) and reads the price
  // into that site's box. Nothing is fetched from the site: the price is read from what is on the traveller's screen.
  function priceIn(text, cur) { var R = TA.receipts, Sm = TA.smart, rr = R && R.read ? R.read(text, { currency: cur }) : null;
    if (rr && cents(rr.total)) return { p: cents(rr.total), c: (rr.currency || cur).toUpperCase() };
    var m = Sm && Sm.money ? Sm.money(text) : null; if (m && cents(m.cost)) return { p: cents(m.cost), c: (m.currency || cur).toUpperCase() };
    var sym = { '$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY' }, g = String(text).match(/([$€£¥])\s?(\d{1,3}(?:[,.]\d{3})*(?:\.\d{2})?|\d+(?:\.\d{2})?)/);
    return g && cents(g[2]) ? { p: cents(g[2]), c: sym[g[1]] } : null; }
  document.addEventListener('click', function (ev) { var el = ev.target.closest && ev.target.closest('[data-bk-cmp-open]'); if (!el || !cmp) return;
    var t = tripOf(cmp.t), r = t && rowOf(t, cmp.id), i = +el.getAttribute('data-bk-cmp-open'), l = cmp.L[i]; if (!r || !l) return;
    var x = X(), row = el.closest('[data-bk-cmp]'), box = row && row.querySelector('input'), out = document.querySelector('#dlg-body [data-bk-cmp-read]'), say = function (m) { if (out) out.textContent = m; };
    if (!r.rec || !box || !el.hasAttribute('data-bk-cmp-ready')) { if (popOpen(t, r, l[1], l[0])) ev.preventDefault();
      if (r.rec && box) { el.setAttribute('data-bk-cmp-ready', ''); el.textContent = 'Read price'; say(l[0] + ' is open. Once its price shows, press Read price.'); } return; }
    ev.preventDefault(); var B = TA.bookreceipts; if (!B) return; say('Pick the ' + l[0] + ' window, or draw the frame around its price…');
    B.grab({ title: 'Price: ' + r.name + ' on ' + l[0], trip: t.name, purpose: 'price' }).then(function (g) { say('Reading the price…');
      return B.textOf(g.blob, 'price.png').then(function (text) { var cur = box.getAttribute('data-bk-def') || amt(r).cur, got = text ? priceIn(text, cur.toUpperCase()) : null;
        if (!got) return say('No price found in the screen grab. Type the price ' + l[0] + ' shows.');
        box.value = x.money(got.p, (got.c || cur).toUpperCase()); box.dispatchEvent(new Event('input', { bubbles: true }));
        el.textContent = 'Check again'; el.removeAttribute('data-bk-cmp-ready'); var gc = (got.c || cur).toUpperCase(), gu = conv(got.p, gc, x.today()); say('Read ' + x.money(got.p, gc) + (gc !== 'USD' && gu != null ? ' (' + shown(gu) + ')' : '') + ' from ' + l[0] + '. Check it, then Save.'); }); },
      function (e) { say((e && e.message) || 'The screen grab was cancelled.'); }); }, true);

  // as a price is typed, the box shows what it was read as, in US dollars
  document.addEventListener('input', function (ev) { var el = ev.target; if (!el || !el.closest || !el.closest('#dlg-body .bk-pin')) return; var out = el.parentNode.querySelector('[data-bk-usd]'); if (!out) return;
    var g = typedPrice(el.value, el.getAttribute('data-bk-def')), u = g && !g.card ? conv(g.p, g.c, X().today()) : null;
    out.textContent = !el.value.trim() ? '' : g && g.card ? 'No card numbers' : !g ? 'Like $420 or €190' : g.c === 'USD' ? shown(g.p) : X().money(g.p, g.c) + (u != null ? ' = ' + shown(u) : ''); });
  function refresh() { if (TA.spots && TA.spots.show && cur) TA.spots.show(cur); if (pop && !pop.closed) { var el = document.querySelector('[data-bk-row="' + pop.id + '"]'); if (el) el.classList.add('bk-active'); } }
  var toastT = null;
  function toast(text) { var el = document.getElementById('bk-toast'); if (!el) { el = document.createElement('div'); el.id = 'bk-toast'; el.className = 'bk-toast'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
    el.textContent = text; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(function () { el.classList.remove('show'); }, 3200); }
  document.addEventListener('click', function (ev) { var el = ev.target.closest && ev.target.closest('[data-bk-link], [data-bk-popgrab], [data-bk-popfront], [data-bk-popyes], [data-bk-popno], [data-bk-popfile]'); if (!el) return;
    var desk = el.closest('.bk-desk'), t = desk && tripOf(desk.getAttribute('data-bk-trip')); if (!t) return;
    if (el.hasAttribute('data-bk-link')) { var rw = el.closest('[data-bk-row]'), r = rw && rowOf(t, rw.getAttribute('data-bk-row')); if (r && popOpen(t, r, el.href, el.getAttribute('data-bk-site') || el.textContent)) ev.preventDefault(); return; }
    ev.preventDefault(); var pr = popRow(t);
    if (el.hasAttribute('data-bk-popfront')) { try { pop.w.focus(); } catch (e) { } return; }
    if (el.hasAttribute('data-bk-popno')) { pop = null; return refresh(); }
    if (!pr || !pr.rec) { pop = null; return refresh(); }
    if (el.hasAttribute('data-bk-popyes')) return mark(t, pr);
    if (el.hasAttribute('data-bk-popgrab')) return TA.bookreceipts && TA.bookreceipts.grab({ title: 'Receipt: ' + pr.name, trip: t.name }).then(function (g) {
      return TA.bookreceipts.textOf(g.blob, 'screen-grab.png').then(function (text) { pend = { t: t.id, id: pr.id, blob: g.blob, name: 'Screen grab', kind: 'grab', doc: g.doc, text: text }; mark(t, pr); }); }, function (e) { toast((e && e.message) || 'The screen grab was cancelled.'); });
    if (el.hasAttribute('data-bk-popfile')) { var f = pop.files[+el.getAttribute('data-bk-popfile')]; if (!f) return;
      return TA.bookreceipts.download(f.name, pop.at).then(function (blob) { if (!blob) return mark(t, pr);
        return TA.bookreceipts.textOf(blob, f.name).then(function (text) { pend = { t: t.id, id: pr.id, blob: blob, name: f.name, kind: 'download', doc: '', text: text }; mark(t, pr); }); }); } }, true);
  document.addEventListener('click', function (ev) { var el = ev.target.closest && ev.target.closest('[data-bk-mark], [data-bk-price], [data-bk-remind], [data-bk-receipt]'); if (!el) return;
    var desk = el.closest('.bk-desk'), t = desk && tripOf(desk.getAttribute('data-bk-trip')), rw = el.closest('[data-bk-row]'); if (!t || !rw) return;
    var r = rowOf(t, rw.getAttribute('data-bk-row')); if (!r) return; ev.preventDefault(); ev.stopPropagation();
    if (el.hasAttribute('data-bk-mark') && r.rec) return mark(t, r);
    if (el.hasAttribute('data-bk-price')) return priceDialog(t, r);
    if (el.hasAttribute('data-bk-receipt') && r.rec && TA.bookreceipts) return TA.bookreceipts.view(bk(r.rec), r.name);
    if (el.hasAttribute('data-bk-remind')) { var x = X(); if (remind(t, r, 'booking', r.by, 'Book: ' + r.name)) { x.save(); refresh(); } el.textContent = 'Reminder set'; el.disabled = true; } }, true);
  // one More menu open at a time; a click elsewhere, or on one of its actions, closes it
  document.addEventListener('click', function (ev) { var inMenu = ev.target.closest && ev.target.closest('.bk-more');
    Array.prototype.forEach.call(document.querySelectorAll('.bk-more[open]'), function (d) { if (d !== inMenu || (ev.target.closest('.bk-more-pop .btn'))) d.open = false; }); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') Array.prototype.forEach.call(document.querySelectorAll('.bk-more[open]'), function (d) { d.open = false; }); });
  document.addEventListener('change', function (ev) { var el = ev.target; if (!el || !el.hasAttribute || !el.hasAttribute('data-bk-status')) return;
    var desk = el.closest('.bk-desk'), t = desk && tripOf(desk.getAttribute('data-bk-trip')), rw = el.closest('[data-bk-row]'), r = t && rw ? rowOf(t, rw.getAttribute('data-bk-row')) : null; if (!r || !r.rec) return;
    ev.stopPropagation(); var x = X(), v = el.value;
    if ((DONE[v] || v === 'held' || v === 'cancelled') && !DONE[r.st]) { mark(t, r); var s = document.querySelector('#dlg-body [name="status"]'); if (s) { s.value = v; s.dispatchEvent(new Event('change')); } return; }
    r.rec.reserve = v; r.rec.updated = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    if (v === 'needed' && !r.rec.reserveBy && r.by) r.rec.reserveBy = r.by; if (DONE[v] || v === 'cancelled' || v === 'walkin' || v === '') closeReminders(r);
    log(t, r, v); x.save(); x.render(); refresh(); }, true);

  TA.bookdesk = { STATUS: ST, rows: rows, view: view, links: links, rollup: rollup, events: events, status: status, mark: function (tid, id) { var t = tripOf(tid), r = t && rowOf(t, id); if (r && r.rec) mark(t, r); },
    open: function (t) { return rows(t).filter(function (r) { return r.open; }).length; }, luhn: luhn, popup: function () { return pop; } };
})();
