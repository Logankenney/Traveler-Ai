(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext) return;
  var PL = window.TA_PLACES || { of: function () { return null; }, offset: function () { return null; }, localTime: function () { return ''; } };
  function X() { return TA.ext(); }
  function $(s, el) { return (el || document).querySelector(s); }
  var root = $('#plan'); if (!root) return;
  var sel = null, section = 'itinerary';

  function setting(id) { var r = X().db.settings.filter(function (s) { return s.id === id; })[0]; return r ? r.value : ''; }
  function setSetting(id, value) { var x = X(), r = x.db.settings.filter(function (s) { return s.id === id; })[0];
    if (value === '' || value == null) { if (r) x.db.settings.splice(x.db.settings.indexOf(r), 1); } else if (r) r.value = String(value); else x.db.settings.push({ id: id, value: String(value) }); }
  function homeCur() { return (setting('home') || 'USD').toUpperCase(); }
  function rate(cur) { cur = String(cur || '').toUpperCase(); if (cur === homeCur()) return 1; var v = parseFloat(setting('rate:' + cur)); return isFinite(v) && v > 0 ? v : null; }
  function inCur(map, to) { to = (to || homeCur()).toUpperCase(); var tot = 0, missing = [], rt = rate(to);
    Object.keys(map).forEach(function (c) { if (c === to) { tot += map[c]; return; } var a = rate(c);
      if (a != null && rt != null) tot += map[c] * a / rt; else missing.push(c); }); return { total: tot, missing: missing }; }
  function tripOf(id) { return X().db.trips.filter(function (t) { return t.id === id; })[0]; }
  function legsOf(id) { return X().db.legs.filter(function (l) { return l.tripId === id; }).sort(function (a, b) { return ((a.depart || '') + (a.departTime || '')).localeCompare((b.depart || '') + (b.departTime || '')); }); }
  function itemsOf(id) { return X().db.items.filter(function (i) { return i.tripId === id && i.plan !== 'idea' && !i.archived; }); }
  function addDays(d, n) { var t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() + n); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); }
  function span(t) { var ds = [t.start, t.end].concat(legsOf(t.id).map(function (l) { return l.depart; })).concat(itemsOf(t.id).map(function (i) { return i.date; })).filter(Boolean).sort();
    return ds.length ? { from: t.start || ds[0], to: t.end || ds[ds.length - 1] } : null; }
  function same(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); }
  function canon(n) { var p = X().place(n); return p ? p[0] : String(n || '').trim(); }
  function homeCity() { return setting('homeCity'); }
  function homeGuess() { if (homeCity()) return canon(homeCity()); var x = X(), c = {};
    x.db.trips.forEach(function (t) { var l = legsOf(t.id).filter(function (k) { return !same(k.from, k.to); })[0]; if (l) c[canon(l.from)] = (c[canon(l.from)] || 0) + 1; });
    if (!Object.keys(c).length) x.db.legs.forEach(function (l) { if (!same(l.from, l.to)) c[canon(l.from)] = (c[canon(l.from)] || 0) + 1; });
    return Object.keys(c).sort(function (a, b) { return c[b] - c[a]; })[0] || ''; }
  function homeCountry() { var h = PL.of(homeGuess()); return h ? h.code : ''; }
  function countriesOf(t) { var seen = {}, out = [];
    [t.destination].concat(t.stops || [], [].concat.apply([], legsOf(t.id).map(function (l) { return [l.from, l.to]; }))).forEach(function (n) { var p = PL.of(canon(n)); if (p && !seen[p.code]) { seen[p.code] = 1; out.push(p); } });
    return out; }
  function international(t) { var h = homeCountry(); return countriesOf(t).some(function (p) { return h && p.code !== h; }); }

  function days(t) {
    var x = X(), sp = span(t); if (!sp) return [];
    var legs = legsOf(t.id), items = itemsOf(t.id), out = [], n = Math.min(120, Math.max(0, x.daysBetween(sp.from, sp.to)));
    for (var i = 0; i <= n; i++) { var d = addDays(sp.from, i), ev = [];
      legs.forEach(function (l) { if (l.depart === d) ev.push({ time: l.departTime || '', kind: 'leg', leg: l });
        else if (l.arrive && l.arrive === d && l.arrive !== l.depart) ev.push({ time: '', kind: 'arrive', leg: l }); });
      items.forEach(function (it) { if (it.category === 'hotel') { if (it.date === d) ev.push({ time: '15:00', kind: 'checkin', item: it }); if (it.endDate === d) ev.push({ time: '11:00', kind: 'checkout', item: it }); }
        else if (it.date === d || (it.endDate && it.date < d && d <= it.endDate)) ev.push({ time: '', kind: 'item', item: it }); });
      ev.sort(function (a, b) { return (a.time || '12:00').localeCompare(b.time || '12:00'); });
      var stay = items.filter(function (it) { return it.category === 'hotel' && it.date && it.date <= d && (it.endDate ? d < it.endDate : d === it.date); })[0];
      var where = null; legs.forEach(function (l) { if ((l.arrive || l.depart) <= d) where = l.to; });
      out.push({ date: d, events: ev, stay: stay, where: where }); }
    return out; }
  function evText(e) { var x = X();
    if (e.leg) { var m = x.modeOf(e.leg.mode), loop = same(e.leg.from, e.leg.to);
      return (e.kind === 'arrive' ? 'Arrive in ' + e.leg.to + ' (' + m.label.toLowerCase() + ' from ' + e.leg.from + ')' : m.label + ' ' + (loop ? 'around ' + e.leg.from : e.leg.from + ' → ' + e.leg.to)) +
        (e.kind === 'leg' && (e.leg.carrier || e.leg.ref) ? ' · ' + [e.leg.carrier, e.leg.ref].filter(Boolean).join(' ') : ''); }
    var k = x.catOf(e.item.category), sb = x.subOf ? x.subOf(e.item) : null; return (e.kind === 'checkin' ? 'Check in: ' : e.kind === 'checkout' ? 'Check out: ' : (sb && sb.id !== 'misc' ? sb.label : k.one) + ': ') + e.item.name + (e.item.place ? ' · ' + e.item.place : ''); }
  function evIcon(e) { var x = X(); return e.leg ? x.modeOf(e.leg.mode).icon : x.catOf(e.item.category).icon; }
  function renderItinerary(t) { var x = X(), ds = days(t), esc = x.esc;
    if (!ds.length) return '<div class="empty">Give the trip dates, or add a journey or an item with a date, and its days appear here.</div>';
    var td = x.today();
    return '<ol class="itin">' + ds.map(function (d, i) {
      return '<li class="day' + (d.date === td ? ' now' : '') + '"><div class="day-h"><b>Day ' + (i + 1) + '</b> ' + esc(new Date(d.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })) +
        (d.date === td ? ' <span class="pill current">Today</span>' : '') + (d.where ? ' <span class="meta">in ' + esc(d.where) + '</span>' : '') + '</div>' +
        (d.events.length ? '<ul>' + d.events.map(function (e) { return '<li><span class="t">' + esc(e.kind === 'checkin' || e.kind === 'checkout' ? '' : e.time) + '</span><span aria-hidden="true">' + evIcon(e) + '</span> ' + esc(evText(e)) + '</li>'; }).join('') + '</ul>' : '<p class="meta free">A free day.</p>') +
        (d.stay && i < ds.length - 1 ? '<p class="meta">🛏 Night at ' + esc(d.stay.name) + '</p>' : '') + '</li>'; }).join('') + '</ol>'; }
  function itineraryText(t) { var x = X(); return t.name + (t.destination ? ' · ' + t.destination : '') + '\n' + days(t).map(function (d, i) {
    return '\nDay ' + (i + 1) + ', ' + x.fmtDate(d.date) + (d.where ? ' (in ' + d.where + ')' : '') + '\n' + (d.events.length ? d.events.map(function (e) { return '  ' + (e.time && e.kind !== 'checkin' && e.kind !== 'checkout' ? e.time + ' ' : '') + evText(e); }).join('\n') : '  Free day') +
      (d.stay ? '\n  Night at ' + d.stay.name : ''); }).join('\n') + '\n\nMade with Traveler Ai'; }

  function check(t) { var x = X(), out = [], legs = legsOf(t.id), items = itemsOf(t.id), st = x.tripStatus(t);
    if (!t.start || !t.end) out.push(['info', 'The trip has no ' + (!t.start && !t.end ? 'dates' : !t.start ? 'start date' : 'end date') + ' yet, so the nights cannot be checked.']);
    else { var gaps = [];
      for (var d = t.start; d < t.end; d = addDays(d, 1)) { var night = d;
        var slept = items.some(function (it) { return it.category === 'hotel' && it.date && it.date <= night && (it.endDate ? night < it.endDate : night === it.date); }) ||
          legs.some(function (l) { return l.arrive && l.depart <= night && night < l.arrive; });
        if (!slept) gaps.push(night); }
      if (gaps.length) out.push(['warn', gaps.length + ' night' + (gaps.length === 1 ? '' : 's') + ' with no stay logged: ' + gaps.slice(0, 6).map(x.fmtDate).join(', ') + (gaps.length > 6 ? ' and more' : '') + '.']); }
    var moves = legs.filter(function (l) { return !same(l.from, l.to); });
    for (var i = 1; i < moves.length; i++) if (!same(canon(moves[i - 1].to), canon(moves[i].from)))
      out.push(['warn', 'You arrive in ' + moves[i - 1].to + ' (' + x.fmtDate(moves[i - 1].arrive || moves[i - 1].depart) + ') but the next journey leaves from ' + moves[i].from + '. A leg missing?']);
    for (var j = 1; j < moves.length; j++) if (moves[j - 1].arrive && moves[j].depart < moves[j - 1].arrive)
      out.push(['warn', moves[j].from + ' → ' + moves[j].to + ' leaves before the journey before it arrives.']);
    if (moves.length > 1 && !same(canon(moves[0].from), canon(moves[moves.length - 1].to))) out.push(['info', 'The route starts in ' + moves[0].from + ' and ends in ' + moves[moves.length - 1].to + ': no way home logged yet.']);
    var outside = legs.concat(items).filter(function (r) { var d = r.depart || r.date; return d && ((t.start && d < addDays(t.start, -2)) || (t.end && d > addDays(t.end, 2))); });
    if (outside.length) out.push(['info', outside.length + ' entr' + (outside.length === 1 ? 'y is' : 'ies are') + ' dated well outside the trip\'s dates.']);
    var noCost = legs.filter(function (l) { return !x.num(l.cost); }).length + items.filter(function (it) { return /hotel|activity|daytrip/.test(it.category) && !x.num(it.cost); }).length;
    if (noCost && st !== 'past') out.push(['info', noCost + ' journey' + (noCost === 1 ? '' : 's') + ', stay' + (noCost === 1 ? '' : 's') + ' or activit' + (noCost === 1 ? 'y has' : 'ies have') + ' no cost yet, so the budget is not complete.']);
    var b = budget(t); if (b && b.spent > b.amount) out.push(['warn', 'Over budget by ' + x.money(b.spent - b.amount, b.cur) + '.']);
    if (st !== 'past' && international(t) && TA.docs) TA.docs.passportIssues(t).forEach(function (m) { out.push(['warn', m]); });
    if (st !== 'past' && legs.some(function (l) { return l.mode === 'flight' && l.depart >= x.today(); }) && !legs.some(function (l) { return l.mode === 'flight' && l.ref; }))
      out.push(['info', 'No flight number on the flights yet: add it to get check-in reminders that name the flight.']);
    if (!out.length) out.push(['good', 'Nothing to flag: every night has a stay, the route joins up and the costs are in.']);
    return out; }
  function renderCheck(t) { var x = X(); return '<ul class="checks">' + check(t).map(function (c) { return '<li class="' + c[0] + '"><span aria-hidden="true">' + (c[0] === 'warn' ? '⚠' : c[0] === 'good' ? '✓' : 'ℹ') + '</span> ' + x.esc(c[1]) + '</li>'; }).join('') + '</ul>'; }

  function budget(t) { var x = X(), amt = x.num(t.budget); if (!amt) return null; var cur = (t.budgetCurrency || t.currency || homeCur()).toUpperCase();
    var c = x.tripCosts(t.id), conv = inCur(c.all, cur); return { amount: amt, cur: cur, spent: conv.total, missing: conv.missing }; }
  function currencies() { var x = X(), s = {}; x.db.legs.concat(x.db.items).forEach(function (r) { if (r.currency) s[r.currency.toUpperCase()] = 1; }); x.db.trips.forEach(function (t) { if (t.currency) s[t.currency.toUpperCase()] = 1; if (t.budgetCurrency) s[t.budgetCurrency.toUpperCase()] = 1; });
    delete s[homeCur()]; return Object.keys(s).sort(); }
  function renderBudget(t) { var x = X(), esc = x.esc, b = budget(t), c = x.tripCosts(t.id), sp = span(t), html = '';
    html += '<form class="inline-form" data-form="budget"><label class="field">Trip budget<input name="budget" type="number" min="0" step="1" value="' + esc(t.budget || '') + '" placeholder="e.g. 3000"></label>' +
      '<label class="field">Currency<input name="budgetCurrency" maxlength="3" value="' + esc(t.budgetCurrency || t.currency || homeCur()) + '"></label><button class="btn small">Set budget</button></form>';
    if (b) { var pct = Math.min(100, 100 * b.spent / b.amount), left = b.amount - b.spent, n = sp ? x.daysBetween(sp.from, sp.to) + 1 : 0, td = x.today();
      var daysLeft = sp && td <= sp.to ? x.daysBetween(td < sp.from ? sp.from : td, sp.to) + 1 : 0;
      html += '<div class="budget"><div class="meter" role="meter" aria-valuemin="0" aria-valuemax="' + b.amount + '" aria-valuenow="' + Math.round(b.spent) + '" aria-label="Budget used"><span class="' + (pct >= 100 ? 'over' : pct > 85 ? 'near' : '') + '" style="width:' + pct.toFixed(1) + '%"></span></div>' +
        '<p><b>' + esc(x.money(b.spent, b.cur)) + '</b> of ' + esc(x.money(b.amount, b.cur)) + ' · ' + (left >= 0 ? esc(x.money(left, b.cur)) + ' left' : '<span class="warn">' + esc(x.money(-left, b.cur)) + ' over</span>') +
        (n ? ' · ' + esc(x.money(b.amount / n, b.cur)) + ' a day planned' : '') + (daysLeft && left > 0 ? ' · ' + esc(x.money(left / daysLeft, b.cur)) + ' a day for the ' + daysLeft + ' day' + (daysLeft === 1 ? '' : 's') + ' left' : '') + '</p>' +
        (b.missing.length ? '<p class="small">Not counted: spend in ' + esc(b.missing.join(', ')) + ' (no rate set below).</p>' : '') + '</div>'; }
    html += '<h4>Spend by kind</h4><div class="totals">' + (x.CATS.filter(function (k) { return c.by[k.id]; }).map(function (k) { return '<span>' + k.icon + ' ' + esc(k.label) + ' <b>' + esc(x.moneyList(c.by[k.id], true)) + '</b></span>'; }).join('') || '<span>Nothing logged yet.</span>') + '</div>';
    if (c.subs && Object.keys(c.subs).length) html += '<h4>Activities by sub-category</h4><div class="totals subs">' + x.subs().filter(function (sb) { return c.subs[sb.id]; }).map(function (sb) { var v = b ? inCur(c.subs[sb.id], b.cur) : null;
      return '<span>' + esc(sb.icon) + ' ' + esc(sb.label) + ' <b>' + esc(x.moneyList(c.subs[sb.id], true)) + '</b>' + (v && !v.missing.length && b.amount ? ' <small>' + Math.round(100 * v.total / b.amount) + '% of budget</small>' : '') + '</span>'; }).join('') + '</div>';
    var tot = inCur(c.all, homeCur()); if (Object.keys(c.all).length > 1 || Object.keys(c.all)[0] !== homeCur())
      html += '<p class="small">In ' + esc(homeCur()) + ' at your rates: about <b>' + esc(x.money(tot.total, homeCur())) + '</b>' + (tot.missing.length ? ' (without ' + esc(tot.missing.join(', ')) + ')' : '') + '.</p>';
    html += '<details class="rates"><summary>Your exchange rates</summary><p class="small">Traveler Ai never looks rates up: type the ones you want (for example from your bank). Totals stay per currency everywhere else.</p>' +
      '<form class="inline-form" data-form="rates"><label class="field">Home currency<input name="home" maxlength="3" value="' + esc(homeCur()) + '"></label>' +
      '<label class="field">Home city<input name="homeCity" list="cities" maxlength="80" value="' + esc(homeCity()) + '" placeholder="e.g. New York"></label>' +
      currencies().map(function (k) { return '<label class="field">1 ' + esc(k) + ' in ' + esc(homeCur()) + '<input name="rate:' + esc(k) + '" type="number" min="0" step="any" value="' + esc(setting('rate:' + k)) + '"></label>'; }).join('') +
      '<button class="btn small">Save rates</button></form></details>';
    return html; }

  function people(t) { return String(t.people || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 12); }
  function costed(t) { var x = X(); return legsOf(t.id).filter(function (l) { return x.num(l.cost); }).map(function (l) { return { r: l, list: 'legs', name: x.modeOf(l.mode).label + ' ' + l.from + ' → ' + l.to }; })
    .concat(itemsOf(t.id).filter(function (i) { return x.num(i.cost); }).map(function (i) { return { r: i, list: 'items', name: i.name }; })); }
  function balances(t) { var x = X(), ps = people(t), bal = {};
    if (ps.length < 2) return null;
    costed(t).forEach(function (c) { var cur = (c.r.currency || 'USD').toUpperCase(), amt = x.num(c.r.cost), payer = ps.indexOf(c.r.paidBy) >= 0 ? c.r.paidBy : ps[0];
      var share = c.r.split === 'payer' ? [payer] : ps; bal[cur] = bal[cur] || {}; ps.forEach(function (p) { bal[cur][p] = bal[cur][p] || 0; });
      bal[cur][payer] += amt; share.forEach(function (p) { bal[cur][p] -= amt / share.length; }); });
    var out = {}; Object.keys(bal).forEach(function (cur) { var b = bal[cur], cred = [], debt = [], moves = [];
      Object.keys(b).forEach(function (p) { if (b[p] > 0.005) cred.push([p, b[p]]); else if (b[p] < -0.005) debt.push([p, -b[p]]); });
      cred.sort(function (a, c) { return c[1] - a[1]; }); debt.sort(function (a, c) { return c[1] - a[1]; });
      while (cred.length && debt.length) { var a = cred[0], d = debt[0], m = Math.min(a[1], d[1]); moves.push([d[0], a[0], m]); a[1] -= m; d[1] -= m; if (a[1] < 0.005) cred.shift(); if (d[1] < 0.005) debt.shift(); }
      out[cur] = moves; });
    return out; }
  function renderSplit(t) { var x = X(), esc = x.esc, ps = people(t), rows = costed(t), html = '';
    html += '<form class="inline-form" data-form="people"><label class="field wide">Who is on this trip (names, separated by commas)<input name="people" maxlength="200" value="' + esc(t.people || '') + '" placeholder="e.g. Logan, Sam, Alex"></label><button class="btn small">Save</button></form>';
    if (ps.length < 2) return html + '<p class="small">Add two or more names to split the costs. Each cost is shared by everyone unless you mark it as the payer\'s own.</p>';
    html += rows.length ? '<div class="table-wrap"><table class="split"><thead><tr><th>Cost</th><th>Amount</th><th>Paid by</th><th>Shared by</th></tr></thead><tbody>' + rows.map(function (c) {
      var key = c.list + ':' + c.r.id, payer = ps.indexOf(c.r.paidBy) >= 0 ? c.r.paidBy : ps[0];
      return '<tr><td>' + esc(c.name) + '</td><td>' + esc(x.money(x.num(c.r.cost), c.r.currency, c.r.date || c.r.depart || true)) + '</td><td><select data-paid="' + esc(key) + '" aria-label="Paid by">' + ps.map(function (p) { return '<option' + (p === payer ? ' selected' : '') + '>' + esc(p) + '</option>'; }).join('') + '</select></td>' +
        '<td><select data-split="' + esc(key) + '" aria-label="Shared by"><option value="">everyone</option><option value="payer"' + (c.r.split === 'payer' ? ' selected' : '') + '>just the payer</option></select></td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="small">No costs logged on this trip yet.</p>';
    var b = balances(t) || {}, lines = [];
    Object.keys(b).forEach(function (cur) { b[cur].forEach(function (m) { lines.push(esc(m[0]) + ' pays ' + esc(m[1]) + ' <b>' + esc(x.money(m[2], cur)) + '</b>'); }); });
    html += '<h4>Settle up</h4>' + (lines.length ? '<ul class="settle">' + lines.map(function (l) { return '<li>' + l + '</li>'; }).join('') + '</ul><p class="small">The fewest payments that square everyone, per currency. Traveler Ai never sends money: settle up your own way.</p>' : '<p>Everyone is square.</p>');
    return html; }

  function packFor(t) { var x = X(), legs = legsOf(t.id), items = itemsOf(t.id), sp = span(t), nights = sp ? Math.max(0, x.daysBetween(sp.from, sp.to)) : 0, out = [];
    function add(group, text) { if (!out.some(function (o) { return o[1].toLowerCase() === text.toLowerCase(); })) out.push([group, text]); }
    add('Documents', 'Tickets and booking confirmations (offline copies)'); add('Documents', 'Payment card and some cash'); add('Documents', 'Travel insurance details');
    if (international(t)) { add('Documents', 'Passport (valid at least 6 months past your return)'); add('Documents', 'Visa or entry approval, if needed');
      countriesOf(t).filter(function (p) { return p.code !== homeCountry(); }).forEach(function (p) { add('Tech', 'Plug adapter for ' + p.country + ' (type ' + p.plugs + ')'); add('Documents', 'A little local cash for ' + p.country + ' (' + p.currency + ')'); }); }
    else add('Documents', 'ID');
    var clothes = Math.min(nights + 1, 7); add('Clothes', clothes + ' day' + (clothes === 1 ? '' : 's') + ' of clothes' + (nights > 6 ? ' (and plan a laundry stop)' : ''));
    add('Clothes', 'Sleepwear'); add('Clothes', 'A layer for cool evenings'); add('Clothes', 'Comfortable walking shoes');
    add('Health', 'Toiletries'); add('Health', 'Any medicines you take, in their packets'); add('Health', 'Small first-aid kit');
    add('Tech', 'Phone and charger'); add('Tech', 'Power bank');
    var ms = {}; legs.forEach(function (l) { ms[l.mode] = 1; }); Object.keys(ms).forEach(function (m) { x.modeOf(m).pack.forEach(function (p) { if (!/^(passport or id|water bottle|ticket and id)$/i.test(p)) add('For the journey', p); }); });
    if (legs.some(function (l) { return l.mode === 'flight' && x.num(l.distanceKm) > 5000; })) { add('For the journey', 'Neck pillow and eye mask (long flight)'); add('Health', 'Lip balm and moisturiser for dry cabin air'); }
    var kinds = {}; items.forEach(function (i) { kinds[i.category] = 1; });
    if (kinds.daytrip) add('Day bag', 'A small day bag, water bottle and snacks');
    if (kinds.landmark || kinds.activity) add('Tech', 'Camera, or space free on your phone');
    if (kinds.restaurant || kinds.bar) add('Clothes', 'One smarter outfit for dinner');
    if (kinds.bar) add('Documents', 'ID for bars');
    if (ms.walk || ms.bicycle) { add('Health', 'Sunscreen'); add('Day bag', 'Refillable water bottle'); }
    weatherPack(t).items.forEach(function (w) { add(w[0], w[1]); });
    return out; }
  // Logan 2026-12-10 03:10Z: packing suggestions from the forecast (Open-Meteo; typical weather past the 16-day forecast)
  function weatherPack(t) { var x = X(), W = TA.weather, sp = span(t), out = [], seen = 0, typical = false, lo = null, hi = null, wet = 0, snow = 0, n = 0;
    if (!W || !W.allowed() || !sp) return { items: out, seen: 0, typical: false };
    var ds = days(t).slice(0, 30); if (!ds.length) return { items: out, seen: 0, typical: false };
    ds.forEach(function (d) { var pl = x.place(d.where || t.destination || ''); if (!pl) return; n++; var w = W.day(pl[1], pl[2], d.date); if (!w) return; seen++; if (w.typical) typical = true;
      var c = function (v) { return w.unit === '°F' ? (v - 32) * 5 / 9 : v; }; lo = lo == null ? c(w.lo) : Math.min(lo, c(w.lo)); hi = hi == null ? c(w.hi) : Math.max(hi, c(w.hi));
      if ((w.rain != null && w.rain >= 40) || (w.wet != null && w.wet >= 30) || /Rain|Drizzle|Showers|Thunder/.test(w.word)) wet++; if (/Snow/.test(w.word)) snow++; });
    if (!seen) return { items: out, seen: 0, need: n, typical: false };
    var add = function (text, why) { out.push(['For the weather', text, why]); };
    if (lo < 5) add('Warm coat, hat and gloves', 'lows near freezing');
    else if (lo < 13) add('A warm layer (sweater or fleece)', 'cool mornings and evenings');
    if (hi >= 28) { add('Light, breathable clothes', 'hot days'); add('Sunscreen and sunglasses', 'strong sun'); add('A sun hat', 'hot days'); }
    if (wet) { add('Rain jacket or compact umbrella', wet + ' day' + (wet === 1 ? '' : 's') + ' with rain likely'); add('Shoes that cope with wet streets', 'rain likely'); }
    if (snow) add('Waterproof boots with grip', 'snow likely');
    return { items: out, seen: seen, need: n, typical: typical }; }
  function checksOf(t) { return X().db.checks.filter(function (c) { return c.tripId === t.id; }); }
  function weatherHtml(t, cs) { var x = X(), esc = x.esc, wp = weatherPack(t), have = cs.map(function (c) { return c.text.toLowerCase(); }), left = wp.items.filter(function (w) { return have.indexOf(w[1].toLowerCase()) < 0; });
    if (!wp.seen) return TA.weather && TA.weather.allowed() && wp.need ? '<p class="small pack-wx">Checking the weather for this trip…</p>' : '';
    return '<div class="pack-wx"><h4>For the weather</h4><p class="small">' + (wp.typical ? 'From the usual weather on these dates in past years; the forecast takes over 16 days ahead.' : 'From the forecast for your trip days.') + '</p>' +
      (left.length ? '<ul class="checks">' + left.map(function (w) { return '<li class="info"><span>' + esc(w[1]) + ' <span class="small">(' + esc(w[2]) + ')</span></span> <button type="button" class="btn small ghost" data-wx-add="' + esc(w[1]) + '">Add</button></li>'; }).join('') + '</ul>' +
        (left.length > 1 ? '<p><button type="button" class="btn small ghost" data-act="pack-wx-all">Add all</button></p>' : '') : '<p class="small">' + (wp.items.length ? 'Everything the weather calls for is on your list.' : 'Nothing extra needed for the weather.') + '</p>') + '</div>'; }
  function renderPack(t) { var x = X(), esc = x.esc, cs = checksOf(t);
    if (!cs.length) return '<p>Make a packing list from this trip: its modes of travel, the nights, the countries (plugs and cash), the weather and what you plan to do.</p><p><button class="btn small" data-act="pack-make">Make my packing list</button></p>' + weatherHtml(t, cs);
    var done = cs.filter(function (c) { return c.done; }).length, groups = {};
    cs.forEach(function (c) { (groups[c.group || 'Other'] = groups[c.group || 'Other'] || []).push(c); });
    return '<div class="meter" role="meter" aria-valuemin="0" aria-valuemax="' + cs.length + '" aria-valuenow="' + done + '" aria-label="Packed"><span style="width:' + (100 * done / cs.length).toFixed(1) + '%"></span></div><p class="small">' + done + ' of ' + cs.length + ' packed.</p>' +
      Object.keys(groups).map(function (g) { return '<fieldset class="pack"><legend>' + esc(g) + '</legend>' + groups[g].map(function (c) {
        return '<label class="tick"><input type="checkbox" data-check="' + esc(c.id) + '"' + (c.done ? ' checked' : '') + '> <span>' + esc(c.text) + '</span><button type="button" class="link" data-uncheck="' + esc(c.id) + '" aria-label="Remove ' + esc(c.text) + '">×</button></label>'; }).join('') + '</fieldset>'; }).join('') +
      weatherHtml(t, cs) +
      '<form class="inline-form" data-form="pack-add"><label class="field wide">Add to the list<input name="text" maxlength="100" placeholder="e.g. Snorkel"></label><button class="btn small">Add</button></form>' +
      '<p><button class="btn small ghost" data-act="pack-make">Add anything new from the trip</button> <button class="btn small ghost" data-act="pack-reset">Untick all</button></p>'; }

  function jetlag(t) { var x = X(), out = [];
    legsOf(t.id).filter(function (l) { return l.mode === 'flight'; }).forEach(function (l) { var a = PL.of(canon(l.from)), b = PL.of(canon(l.to)); if (!a || !b) return;
      var when = new Date((l.depart || x.today()) + 'T12:00:00Z'), d = (PL.offset(b.tz, when) - PL.offset(a.tz, when)) / 60; if (!isFinite(d) || Math.abs(d) < 3) return;
      var h = Math.abs(d), east = d > 0 && d <= 9, shift = d > 9 ? 24 - d : h, adapt = Math.ceil(east ? shift : shift / 1.5);
      out.push({ leg: l, hours: h, east: east, days: adapt, text: b.city + ' is ' + h + ' hour' + (h === 1 ? '' : 's') + (d > 0 ? ' ahead of ' : ' behind ') + a.city + ': about ' + adapt + ' day' + (adapt === 1 ? '' : 's') + ' to adjust. ' +
        (east ? 'In the 3 nights before, go to bed about an hour earlier each night; get morning light when you land and avoid bright evening light.' :
          'In the 3 nights before, go to bed about an hour later each night; get evening light when you land and stay up until a local bedtime.') +
        ' Set your watch to ' + b.city + ' time when you board, and sleep on the plane only if it is night there.' }); });
    return out; }
  function renderWorld(t) { var x = X(), esc = x.esc, cs = countriesOf(t), jl = jetlag(t), h = homeCountry(), html = '';
    if (jl.length) html += '<h4>Jet lag plan</h4><ul class="checks">' + jl.map(function (j) { return '<li class="info"><span aria-hidden="true">✈</span> <b>' + esc(j.leg.from + ' → ' + j.leg.to) + ':</b> ' + esc(j.text) + '</li>'; }).join('') + '</ul><p class="small">General guidance, not medical advice.</p>';
    if (!cs.length) return html + '<p class="small">Use known cities for the destination and journeys to see local time, plugs, currency, the side of the road and the emergency number.</p>';
    html += '<h4>On the ground</h4><div class="facts">' + cs.map(function (p) { return '<div class="fact"><h5><span aria-hidden="true">' + p.flag + '</span> ' + esc(p.country) + (p.code === h ? ' <span class="meta">(home)</span>' : '') + '</h5>' +
      '<dl><dt>Local time</dt><dd>' + esc(PL.localTime(p.tz)) + ' in ' + esc(p.city) + '</dd><dt>Currency</dt><dd>' + esc(p.currency) + '</dd><dt>Plugs</dt><dd>Type ' + esc(p.plugs) + '</dd>' +
      '<dt>Drives on the</dt><dd>' + esc(p.drives) + '</dd><dt>Emergency</dt><dd>' + esc(p.emergency) + '</dd></dl></div>'; }).join('') + '</div>' +
      '<p class="small">General facts to start from. Check entry rules, visas and health advice with official sources for your trip.</p>';
    return html; }

  function icsEsc(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1'); }
  function fold(line) { var out = '', n = 0, cs = Array.from(line); for (var i = 0; i < cs.length; i++) { var ch = cs[i], b = encodeURIComponent(ch).replace(/%../g, 'x').length; if (n + b > 74) { out += '\r\n '; n = 1; } out += ch; n += b; } return out; }
  function dt(d) { return d.replace(/-/g, ''); }
  function stamp() { return new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''); }
  function ics(events, name) { var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Traveler Ai//Trip Planner//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + icsEsc(name)];
    events.forEach(function (e) { lines.push('BEGIN:VEVENT', 'UID:' + e.uid + '@traveler-ai', 'DTSTAMP:' + stamp(), 'SUMMARY:' + icsEsc(e.title));
      if (e.time) { var s = new Date(e.date + 'T' + e.time + ':00'), en = new Date(s.getTime() + (e.minutes || 60) * 60000), f = function (d) { return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + 'T' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + '00'; };
        lines.push('DTSTART:' + f(s), 'DTEND:' + f(en)); }
      else lines.push('DTSTART;VALUE=DATE:' + dt(e.date), 'DTEND;VALUE=DATE:' + dt(e.end && e.end > e.date ? e.end : addDays(e.date, 1)));
      if (e.where) lines.push('LOCATION:' + icsEsc(e.where)); if (e.note) lines.push('DESCRIPTION:' + icsEsc(e.note));
      (e.alarms || []).forEach(function (a) { lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(a[1]), 'TRIGGER:' + a[0], 'END:VALARM'); });
      lines.push('END:VEVENT'); });
    lines.push('END:VCALENDAR'); return lines.map(fold).join('\r\n') + '\r\n'; }
  function tripEvents(t) { var x = X(), ev = [];
    legsOf(t.id).forEach(function (l) { var m = x.modeOf(l.mode), mins = l.mode === 'flight' ? Math.round(45 + x.num(l.distanceKm) / 800 * 60) : 60;
      var title = m.icon + ' ' + m.label + ' ' + (same(l.from, l.to) ? 'around ' + l.from : l.from + ' → ' + l.to) + (l.ref ? ' (' + l.ref + ')' : '');
      var al = l.mode === 'flight' ? [['-PT24H', 'Online check-in usually opens about now: ' + title], ['-PT3H', 'Leave for the airport: ' + title]] : l.departTime ? [['-PT2H', 'Leaving in 2 hours: ' + title]] : [];
      ev.push({ uid: 'leg-' + l.id, title: title, date: l.depart, time: l.departTime, minutes: mins, where: l.from, note: [l.carrier, l.ref, l.notes].filter(Boolean).join(' · '), alarms: al }); });
    itemsOf(t.id).filter(function (i) { return i.date; }).forEach(function (i) { var k = x.catOf(i.category);
      ev.push({ uid: 'item-' + i.id, title: k.icon + ' ' + i.name, date: i.date, end: i.endDate ? (i.category === 'hotel' ? i.endDate : addDays(i.endDate, 1)) : '', where: i.place, note: [k.one, i.notes].filter(Boolean).join(' · ') }); });
    return ev; }
  TA.ics = ics;

  var SECTIONS = [['itinerary', 'Daily Itinerary'], ['notify', 'Trip Notifications'], ['check', 'Things to double check'], ['pack', 'Packing'], ['world', 'Tips & Tricks'], ['budget', 'Budget'], ['split', 'Split costs'], ['michelin', 'Michelin stars']],
      STRIP = ['details', 'notify', 'check', 'pack', 'world'];
  function renderNotify(t) { var x = X(), esc = x.esc, D = TA.docs, list = D ? D.all().filter(function (r) { return r.trip === t.id && !r.done; }) : [];
    return (list.length ? '<ul class="checks">' + list.map(function (r) { return '<li class="' + (r.warn ? 'warn' : '') + '"><span aria-hidden="true">' + esc(r.icon || '🔔') + '</span> <b>' + esc(r.title) + '</b>' +
      (r.date ? ' <span class="small">' + esc(x.fmtDate(r.date)) + ' · ' + esc(D.when(r)) + '</span>' : '') + (r.note ? '<br><span class="small">' + esc(r.note) + '</span>' : '') + '</li>'; }).join('') + '</ul>'
      : '<p class="empty">No notifications for this trip yet. Check-in, leave-by, hotel and visa reminders show here as the trip comes close.</p>') +
      '<p><button type="button" class="btn small ghost" data-act="reminders">All reminders, or add one</button></p>'; }
  function render() { var x = X(), esc = x.esc, trips = x.db.trips.slice().sort(function (a, b) { var o = { current: 0, upcoming: 1, past: 2 }; return (o[x.tripStatus(a)] - o[x.tripStatus(b)]) || (a.start || '').localeCompare(b.start || ''); });
    if (!trips.length) { root.innerHTML = '<p class="plan-back"><button type="button" class="link" data-plan-back>← Back to trips</button></p><div class="empty">Make a trip first (Trips, Plan a New Trip), or <button type="button" class="link" data-sample>load the sample trip</button>, and plan it here.</div>'; return; }
    if (!tripOf(sel)) sel = (trips.filter(function (t) { return x.tripStatus(t) !== 'past'; })[0] || trips[0]).id;
    var t = tripOf(sel), issues = check(t).filter(function (c) { return c[0] === 'warn'; }).length;
    var body = section === 'itinerary' ? renderItinerary(t) : section === 'notify' ? renderNotify(t) : section === 'check' ? renderCheck(t) : section === 'budget' ? renderBudget(t) : section === 'split' ? renderSplit(t) : section === 'pack' ? renderPack(t) : section === 'michelin' ? (TA.michelin ? TA.michelin.render(t) : '') : renderWorld(t);
    var b = budget(t), cs = checksOf(t);
    root.innerHTML = '<p class="plan-back"><button type="button" class="link" data-plan-back>← Back to the trip</button></p><div class="toolbar"><label class="inline">Trip <select id="plan-trip">' + trips.map(function (x2) { return '<option value="' + esc(x2.id) + '"' + (x2.id === t.id ? ' selected' : '') + '>' + esc(x2.name) + ' (' + esc(x.STATUS[x.tripStatus(x2)]) + ')</option>'; }).join('') + '</select></label>' +
      '<span class="plan-acts"><button class="btn small ghost" data-act="ics" title="A calendar file with every journey, stay and plan, with check-in alarms">Add to calendar (.ics)</button><button class="btn small ghost" data-act="copy">Copy as text</button><button class="btn small ghost" data-act="print">Print</button></span></div>' +
      '<div class="plan-glance">' + [x.tripStatus(t) === 'upcoming' && t.start ? '<span><b>' + x.daysBetween(x.today(), t.start) + '</b> days to go</span>' : '', span(t) ? '<span><b>' + (x.daysBetween(span(t).from, span(t).to) + 1) + '</b> days</span>' : '',
        '<span><b>' + legsOf(t.id).length + '</b> journeys</span>', b ? '<span><b>' + Math.round(100 * b.spent / b.amount) + '%</b> of budget</span>' : '', cs.length ? '<span><b>' + cs.filter(function (c) { return c.done; }).length + '/' + cs.length + '</b> packed</span>' : '',
        '<span class="' + (issues ? 'warn' : 'good') + '"><b>' + (issues || '✓') + '</b> ' + (issues ? 'to check' : 'checked') + '</span>'].join('') + '</div>' +
      '<div class="subtabs" role="group" aria-label="Plan sections">' + SECTIONS.map(function (s) { return '<button type="button" data-sec="' + s[0] + '" aria-pressed="' + (s[0] === section) + '">' + esc(s[1]) + (s[0] === 'check' && issues ? ' <span class="badge">' + issues + '</span>' : '') + '</button>'; }).join('') + '</div>' +
      '<div class="plan-body" id="plan-body">' + body + '</div>'; }

  function commit() { X().save(); X().render(); }
  window.addEventListener('ta:weather', function () { if (section === 'pack' && root.offsetParent) render(); });
  root.addEventListener('change', function (e) { var x = X(), t = tripOf(sel), el = e.target;
    if (el.id === 'plan-trip') { sel = el.value; render(); return; }
    if (el.dataset.check) { var c = x.db.checks.filter(function (k) { return k.id === el.dataset.check; })[0]; if (c) { c.done = el.checked; commit(); } return; }
    var key = el.dataset.paid || el.dataset.split; if (key && t) { var p = key.split(':'), r = x.db[p[0]].filter(function (k) { return k.id === p[1]; })[0];
      if (r) { if (el.dataset.paid) r.paidBy = el.value; else r.split = el.value; commit(); } } });
  root.addEventListener('submit', function (e) { e.preventDefault(); var x = X(), t = tripOf(sel), f = e.target, v = {}; if (!t) return;
    Array.prototype.forEach.call(f.elements, function (el) { if (el.name) v[el.name] = el.value.trim(); });
    if (f.dataset.form === 'budget') { t.budget = v.budget && parseFloat(v.budget) > 0 ? String(parseFloat(v.budget)) : ''; t.budgetCurrency = (v.budgetCurrency || '').toUpperCase().slice(0, 3); }
    else if (f.dataset.form === 'rates') { setSetting('home', (v.home || 'USD').toUpperCase().slice(0, 3)); setSetting('homeCity', (v.homeCity || '').slice(0, 80));
      Object.keys(v).forEach(function (k) { if (k.indexOf('rate:') === 0) setSetting(k.toUpperCase().replace('RATE:', 'rate:'), v[k] && parseFloat(v[k]) > 0 ? String(parseFloat(v[k])) : ''); }); }
    else if (f.dataset.form === 'people') t.people = (v.people || '').slice(0, 200);
    else if (f.dataset.form === 'pack-add') { if (!v.text) return; x.db.checks.push({ id: x.uid(), tripId: t.id, text: v.text.slice(0, 100), group: 'My own', done: false }); }
    commit(); });
  root.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; var x = X(), t = tripOf(sel);
    if (b.dataset.sec === 'itinerary' && TA.spots && t) { location.hash = '#plan/' + encodeURIComponent(t.id); return; }
    if (b.dataset.sec) { section = b.dataset.sec; render(); return; }
    if (!t) return;
    if (b.dataset.wxAdd) { if (!checksOf(t).some(function (c) { return c.text.toLowerCase() === b.dataset.wxAdd.toLowerCase(); })) x.db.checks.push({ id: x.uid(), tripId: t.id, text: b.dataset.wxAdd.slice(0, 100), group: 'For the weather', done: false }); commit(); return; }
    if (b.dataset.uncheck) { x.db.checks = x.db.checks.filter(function (c) { return c.id !== b.dataset.uncheck; }); commit(); return; }
    var act = b.dataset.act;
    if (act === 'pack-make') { var have = checksOf(t).map(function (c) { return c.text.toLowerCase(); }), n = 0;
      packFor(t).forEach(function (p) { if (have.indexOf(p[1].toLowerCase()) < 0) { x.db.checks.push({ id: x.uid(), tripId: t.id, text: p[1], group: p[0], done: false }); n++; } }); commit(); }
    else if (act === 'reminders') { TA.tab('tab-reminders'); }
    else if (act === 'pack-wx-all') { var have2 = checksOf(t).map(function (c) { return c.text.toLowerCase(); });
      weatherPack(t).items.forEach(function (w) { if (have2.indexOf(w[1].toLowerCase()) < 0) x.db.checks.push({ id: x.uid(), tripId: t.id, text: w[1], group: w[0], done: false }); }); commit(); }
    else if (act === 'pack-reset') { checksOf(t).forEach(function (c) { c.done = false; }); commit(); }
    else if (act === 'ics') { var ev = tripEvents(t); if (TA.docs) ev = ev.concat(TA.docs.events(t)); x.download((t.name || 'trip').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '.ics', ics(ev, t.name), 'text/calendar'); }
    else if (act === 'copy') { var txt = itineraryText(t); if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy as text'; }, 1500); }, function () { x.download('itinerary.txt', txt, 'text/plain'); }); else x.download('itinerary.txt', txt, 'text/plain'); }
    else if (act === 'print') { var pa = document.getElementById('print-area') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'print-area' }));
      pa.innerHTML = '<h1>' + x.esc(t.name) + '</h1><p>' + x.esc([t.destination, t.start && x.fmtDate(t.start), t.end && 'to ' + x.fmtDate(t.end)].filter(Boolean).join(' · ')) + '</p>' + renderItinerary(t) + '<h2>Trip check</h2>' + renderCheck(t) + '<p class="small">Made with Traveler Ai</p>';
      document.body.classList.add('printing'); window.print(); setTimeout(function () { document.body.classList.remove('printing'); }, 500); } });

  TA.tripHooks.push(function (t, det) { var x = X(), b = budget(t), issues = check(t).filter(function (c) { return c[0] === 'warn'; }).length, strip = document.createElement('div'); strip.className = 'plan-strip';
    strip.innerHTML = (b ? '<div class="meter small-meter" aria-hidden="true"><span class="' + (b.spent > b.amount ? 'over' : '') + '" style="width:' + Math.min(100, 100 * b.spent / b.amount).toFixed(1) + '%"></span></div><span class="small">' + x.esc(x.money(b.spent, b.cur) + ' of ' + x.money(b.amount, b.cur) + ' budget') + '</span>' : '') +
      STRIP.map(function (k) { if (k === 'details') return '<a class="btn small ghost" href="#trip/' + encodeURIComponent(t.id) + '">Trip Details</a>';
        var s = SECTIONS.filter(function (z) { return z[0] === k; })[0]; return '<button type="button" class="btn small ghost" data-plan-open="' + s[0] + '">' + x.esc(s[1]) + (s[0] === 'check' && issues ? ' (' + issues + ')' : '') + '</button>'; }).join('');
    var head = det.querySelector('.totals'); if (head) head.parentNode.insertBefore(strip, head.nextSibling); else det.appendChild(strip); });
  document.addEventListener('click', function (e) { if (!e.target.closest('[data-plan-back]')) return; var id = sel; TA.tab('tab-trips'); if (id) X().openTrip(id); });
  document.addEventListener('click', function (e) { var b = e.target.closest('[data-plan-open]'); if (!b) return; sel = X().openTripId() || sel; section = b.dataset.planOpen; TA.tab('tab-plan'); render(); });

  TA.hooks.push(function () { if (!$('#view-plan').hidden) render(); });
  var tabBtn = document.getElementById('tab-plan'); if (tabBtn) tabBtn.addEventListener('click', render);
  var KIND = { hotel: 'stay', transport: 'transport', activity: 'activity', daytrip: 'activity', landmark: 'activity', restaurant: 'food', food: 'food', drink: 'food', bar: 'food', expense: 'expense' };
  var ROLE = { journey: 'trv_ta_mobility', stay: 'trv_ta_planner', activity: 'trv_ta_planner', food: 'trv_ta_planner', transport: 'trv_ta_planner', expense: 'trv_ta_expense', receipt: 'trv_ta_import', reminder: 'trv_ta_docs', packing: 'trv_ta_planner' };
  function breakdown(id) { var x = X(), t = tripOf(id); if (!t) return null;
    var bcur = (t.budgetCurrency || t.currency || homeCur()).toUpperCase(), b = budget(t), warns = check(t).filter(function (f) { return f[0] === 'warn'; }).map(function (f) { return f[1]; });
    function cost(r) { if (r.cost === '' || r.cost == null) return null; return { amount: x.num(r.cost), currency: (r.currency || t.currency || 'USD').toUpperCase(), tax: x.num(r.tax), tip: x.num(r.tip), fees: x.num(r.fees) }; }
    function share(c) { if (!c || !b || !b.amount) return null; var m = {}; m[c.currency] = c.amount; var v = inCur(m, bcur); return v.missing.length ? null : Math.round(10000 * v.total / b.amount) / 10000; }
    function step(kind, list, r, f) { var c = cost(r), o = { id: list + ':' + r.id, kind: kind, category: list === 'items' ? r.category : list === 'legs' ? r.mode : '', time: f.time || '', title: f.title, place: f.place || '',
      ref: { list: list, id: r.id }, cost: c, budgetShare: share(c), flags: warns.filter(function (w) { return f.title && w.indexOf(f.title) >= 0; }), role: r.receipt ? ROLE.receipt : ROLE[kind] || 'trv_ta_planner' };
      if (r.receipt) o.receipt = r.receipt; var sb = list === 'items' && x.subOf ? x.subOf(r) : null; if (sb) { o.sub = sb.id; o.subLabel = sb.label; o.subIcon = sb.icon; o.subGuessed = sb.guessed; }
      return Object.assign(o, f.extra || {}); }
    var seen = {}, out = days(t).map(function (d) { var st = [];
      d.events.forEach(function (e) { var l = e.leg, it = e.item;
        if (l && e.kind === 'leg') st.push(step('journey', 'legs', l, { title: x.modeOf(l.mode).label + ' ' + l.from + ' → ' + l.to, time: l.departTime, place: l.from, extra: { to: l.to, km: x.num(l.distanceKm) || x.estimate(l.from, l.to) || 0, carrier: l.carrier || '', number: l.ref || '' } }));
        else if (it && e.kind === 'checkin') st.push(step('stay', 'items', it, { title: it.name, time: '15:00', place: it.place, extra: { until: it.endDate || '', nights: it.endDate ? x.daysBetween(it.date, it.endDate) : 1 } }));
        else if (it && e.kind === 'item' && !seen[it.id]) { seen[it.id] = 1; st.push(step(KIND[it.category] || 'activity', 'items', it, { title: it.name, time: it.receiptTime || '', place: it.place, extra: it.rating ? { rating: +it.rating } : null })); } });
      x.db.reminders.filter(function (r) { return r.tripId === id && r.date === d.date; }).forEach(function (r) { st.push(step('reminder', 'reminders', r, { title: r.title || r.kind || 'Reminder', extra: { done: !!r.done } })); });
      var dayFlags = warns.filter(function (w) { return w.indexOf(x.fmtDate(d.date)) >= 0; });
      return { date: d.date, where: d.where || '', stay: d.stay ? d.stay.name : '', flags: dayFlags, steps: st }; });
    var loose = itemsOf(id).filter(function (i) { return !i.date; }).map(function (i) { return step(KIND[i.category] || 'activity', 'items', i, { title: i.name, place: i.place }); })
      .concat(legsOf(id).filter(function (l) { return !l.depart; }).map(function (l) { return step('journey', 'legs', l, { title: l.from + ' → ' + l.to }); }))
      .concat(checksOf(t).map(function (k) { return step('packing', 'checks', k, { title: k.text, extra: { done: !!k.done } }); }));
    if (loose.length) out.push({ date: '', where: '', stay: '', flags: warns.filter(function (w) { return !out.some(function (d) { return d.flags.indexOf(w) >= 0; }); }), steps: loose });
    return { trip: { id: t.id, name: t.name, destination: t.destination || '', start: t.start || '', end: t.end || '', currency: (t.currency || 'USD').toUpperCase(), status: x.tripStatus(t) },
      days: out, budget: b ? { total: b.amount, currency: b.cur, spent: Math.round(b.spent * 100) / 100, notCounted: b.missing } : null, warnings: warns,
      subs: (x.subs ? x.subs() : []).map(function (sb) { var st = [].concat.apply([], out.map(function (d) { return d.steps; })).filter(function (q) { return q.sub === sb.id; }), m = {};
        st.forEach(function (q) { if (q.cost) x.addTo(m, q.cost.currency, q.cost.amount); }); return { id: sb.id, label: sb.label, icon: sb.icon, steps: st.length, spend: m }; }).filter(function (sb) { return sb.steps; }) }; }

  TA.plan = { evIcon: evIcon, breakdown: breakdown, tripEvents: tripEvents, setting: setting, homeGuess: homeGuess, homeCur: homeCur, homeCity: homeCity, homeCountry: homeCountry, rate: rate, inCur: inCur, check: check, budget: budget, days: days, evText: evText,
    span: span, countriesOf: countriesOf, international: international, packFor: packFor, checksOf: checksOf, jetlag: jetlag, legsOf: legsOf, itemsOf: itemsOf, canon: canon, balances: balances, addDays: addDays,
    current: function () { return sel; },
    show: function (tripId, sec) { if (tripId) sel = tripId; if (sec) section = sec; TA.tab('tab-plan'); render(); } };
  render();
})();
