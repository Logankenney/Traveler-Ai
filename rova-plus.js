// Rova, more answers (Rev 3, 2026-12-04, "Make Traveler AI 100x better"). Rova keeps its rules: an AI agent, answers only
// from the log (and the general facts in places.js, said as general), never books, pays or sends anything. These add
// answers for countries, records, the budget, countdowns, reminders, packing, the trip check, the day's plan, jet
// lag, plugs, money and emergency numbers abroad, who owes whom, badges, a year in review and where to go next.
(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext || !TA.rovaHooks) return;
  var PL = window.TA_PLACES || { of: function () { return null; }, COUNTRY: {}, CITY: {} };
  function X() { return TA.ext(); }
  function nextTrip() { var x = X(); return x.db.trips.filter(function (t) { return x.tripStatus(t) !== 'past'; }).sort(function (a, b) { return (a.start || '9').localeCompare(b.start || '9'); })[0]; }
  function namedTrip(s) { var x = X(); return x.db.trips.filter(function (t) { return t.name && s.indexOf(t.name.toLowerCase()) >= 0; })[0] ||
    x.db.trips.filter(function (t) { return t.destination && s.indexOf(t.destination.toLowerCase()) >= 0; })[0]; }
  function lastTrip() { var x = X(); return x.db.trips.slice().sort(function (a, b) { return (b.start || '').localeCompare(a.start || ''); })[0]; }
  function tripFor(s) { return namedTrip(s) || nextTrip() || lastTrip(); }   // no trip ahead: the latest one (12-06)
  function countryIn(s) { var hit = null; Object.keys(PL.CITY).forEach(function (c) { if (!hit && s.indexOf(c.toLowerCase()) >= 0) hit = PL.of(c); });
    if (!hit) Object.keys(PL.COUNTRY).forEach(function (k) { if (!hit && s.indexOf(PL.COUNTRY[k][0].toLowerCase()) >= 0) { var city = Object.keys(PL.CITY).filter(function (c) { return PL.CITY[c][0] === k; })[0]; hit = city ? PL.of(city) : null; } });
    return hit; }

  TA.rovaHooks.push(function (q, s) { var x = X(), P = TA.plan, I = TA.insights, D = TA.docs;
    // countries and continents
    if (/countr|continent|flags?\b/.test(s) && I) { var a = I.compute('all'), cs = Object.keys(a.countries).map(function (k) { return a.countries[k]; });
      return [cs.length ? 'From your finished journeys: ' + cs.length + ' countr' + (cs.length === 1 ? 'y' : 'ies') + ' on ' + Object.keys(a.continents).length + ' continent' + (Object.keys(a.continents).length === 1 ? '' : 's') + ':\n' + cs.map(function (p) { return p.flag + ' ' + p.country; }).join(', ') + '.' :
        'No countries yet: countries count for finished journeys between known cities.', 'compass']; }
    if (/longest|record|furthest|farthest|biggest/.test(s) && I) { var r = I.compute('all'); if (!r.longest) return ['No finished journeys with a distance yet.', 'compass'];
      return ['Your longest journey: ' + x.modeOf(r.longest.mode).icon + ' ' + r.longest.from + ' → ' + r.longest.to + ', ' + x.km(x.num(r.longest.distanceKm)) + ' on ' + x.fmtDate(r.longest.depart) + '. In all you have gone ' + (r.km / 40075).toFixed(2) + ' times around the world.', 'thumb']; }
    if (/badge|achiev|award|trophy/.test(s)) { return ['Your badges are on the Insights tab, each with how close you are. Open Insights to see them.', 'point']; }
    // budget and who owes whom
    if (/budget|left to spend|over budget|afford/.test(s) && P) { var t = tripFor(s); if (!t) return ['There is no trip to check a budget for.', 'compass']; var b = P.budget(t);
      if (!b) return [t.name + ' has no budget yet. Set one in Plan, Budget, and I will keep track of it.', 'point'];
      var left = b.amount - b.spent; return [t.name + ': ' + x.money(b.spent, b.cur) + ' of ' + x.money(b.amount, b.cur) + ' used, ' + (left >= 0 ? x.money(left, b.cur) + ' left.' : x.money(-left, b.cur) + ' over.') + (b.missing.length ? ' Spend in ' + b.missing.join(', ') + ' is not counted (no rate set).' : ''), left >= 0 ? 'thumb' : 'point']; }
    if (/owe|settle|split|square up|pay back/.test(s) && (P || TA.group)) { var t2 = tripFor(s); if (!t2) return ['No trip to split.', 'compass'];
      if (TA.group) { var G = TA.group, me = (G.travellers(t2)[0] || {}).who, nm = function (w) { return w === me ? 'you' : G.travellers(t2).filter(function (q) { return q.who === w; }).map(function (q) { return q.name; })[0] || w; };
        var pay = G.settle(G.balances(t2));                              // the Together panel's own sums: who paid, who shares, paid back
        if (!pay.length) return ['Everyone on ' + t2.name + ' is square.', 'thumb'];
        return [t2.name + ':\n' + pay.map(function (p) { var f = nm(p.from); return (f === 'you' ? 'You pay ' : f + ' pays ') + nm(p.to) + ' ' + x.money(p.amount, p.currency); }).join('\n'), 'ticket']; }
      var bal = P.balances(t2);
      if (!bal) return ['Add the names of who is on ' + t2.name + ' in Plan, Split costs, and I will work out who owes whom.', 'point']; var lines = [];
      Object.keys(bal).forEach(function (cur) { bal[cur].forEach(function (m) { lines.push(m[0] + ' pays ' + m[1] + ' ' + x.money(m[2], cur)); }); });
      return [lines.length ? 'To settle ' + t2.name + ':\n' + lines.join('\n') + '\nI never send money: settle up your own way.' : 'Everyone on ' + t2.name + ' is square.', 'log']; }
    // countdown
    if (/how long (until|till|before)|days (until|till|to go|left)|countdown/.test(s)) { var nt = tripFor(s); if (!nt || !nt.start) return ['No upcoming trip with a start date.', 'compass'];
      var d = x.daysBetween(x.today(), nt.start); return [d > 0 ? d + ' day' + (d === 1 ? '' : 's') + ' until ' + nt.name + ' (' + x.fmtDate(nt.start) + ').' : d === 0 ? nt.name + ' starts today. Have a great trip!' : nt.name + ' is under way.', 'ticket']; }
    // reminders and documents
    if (/remind|passport|visa|insurance|deadline|due|expire|document/.test(s) && D) { var due = D.due(60);
      return [due.length ? 'Coming up:\n' + due.slice(0, 6).map(function (r) { return r.icon + ' ' + r.title + ', ' + x.fmtDate(r.date) + ' (' + D.when(r) + ')'; }).join('\n') : 'Nothing due in the next two months. Add your passport\'s expiry date in Reminders and I will check the six-month rule for each trip abroad.', 'log']; }
    // packing progress (the general packing list stays Rova's own answer when there is no list yet)
    if (/(still|left) to pack|packed|packing (list|progress)|what('s| is) left/.test(s) && P) { var pt = tripFor(s); if (!pt) return null; var cs = P.checksOf(pt);
      if (!cs.length) return ['No packing list for ' + pt.name + ' yet. Open Plan, Packing, and I will make one from the trip.', 'point'];
      var left2 = cs.filter(function (k) { return !k.done; }); return [left2.length ? left2.length + ' of ' + cs.length + ' still to pack for ' + pt.name + ':\n' + left2.slice(0, 12).map(function (k) { return '· ' + k.text; }).join('\n') : 'Everything is packed for ' + pt.name + '.', 'log']; }
    // the trip check
    if (/check (my|the)? ?trip|anything missing|forgot|gaps?\b|problems?|issues?|ready/.test(s) && P) { var ct = tripFor(s); if (!ct) return ['No trip to check.', 'compass'];
      return ['Trip check for ' + ct.name + ':\n' + P.check(ct).map(function (c) { return (c[0] === 'warn' ? '⚠ ' : c[0] === 'good' ? '✓ ' : '· ') + c[1]; }).join('\n'), 'log']; }
    // the day's plan
    if (/today|tomorrow|itinerar|schedule|plan for|day \d/.test(s) && P) { var it = tripFor(s); if (!it) return ['No trip planned.', 'compass']; var ds = P.days(it), want = /tomorrow/.test(s) ? P.addDays(x.today(), 1) : x.today();
      var dn = s.match(/day (\d+)/), day = dn ? ds[+dn[1] - 1] : ds.filter(function (d) { return d.date === want; })[0];
      if (!day && !dn) return [it.name + ' runs ' + (ds.length ? x.fmtDate(ds[0].date) + ' to ' + x.fmtDate(ds[ds.length - 1].date) : 'on dates not set yet') + ', so nothing is planned for ' + (/tomorrow/.test(s) ? 'tomorrow' : 'today') + '. Ask for "day 1" to see its first day.', 'compass'];
      if (!day) return ['That day is not in ' + it.name + '.', 'compass'];
      return [x.fmtDate(day.date) + ' on ' + it.name + (day.where ? ' (in ' + day.where + ')' : '') + ':\n' + (day.events.length ? day.events.map(function (e) { return '· ' + (e.time && !/check/.test(e.kind) ? e.time + ' ' : '') + P.evText(e); }).join('\n') : 'A free day.') + (day.stay ? '\nNight at ' + day.stay.name + '.' : ''), 'ticket']; }
    if (/jet ?lag|time difference|time zone/.test(s) && P) { var jt = tripFor(s); if (!jt) return null; var jl = P.jetlag(jt);
      return [jl.length ? jl.map(function (j) { return '✈ ' + j.leg.from + ' → ' + j.leg.to + ': ' + j.text; }).join('\n') + '\nGeneral guidance, not medical advice.' : 'No flight on ' + jt.name + ' crosses three or more time zones between known cities.', 'compass']; }
    // facts abroad (general, from places.js)
    if (/plug|adapter|socket|emergency|police|ambulance|currency|cash|drive on|which side|local time|time in/.test(s)) { var p = countryIn(s);
      if (!p) { var tt = tripFor(s); var list = tt && P ? P.countriesOf(tt) : []; p = list.filter(function (k) { return k.code !== (P ? P.homeCountry() : ''); })[0] || list[0]; }
      if (!p) return ['Tell me the country or a known city, for example "plugs in Japan".', 'point'];
      return [p.flag + ' ' + p.country + ' (general facts, check official sources): local time ' + (PL.localTime ? PL.localTime(p.tz) : '') + ' in ' + p.city + '; currency ' + p.currency + '; plugs type ' + p.plugs + '; drives on the ' + p.drives + '; emergency ' + p.emergency + '.', 'compass']; }
    if (/where (should i|to) go|where next|suggest|recommend|inspir|idea/.test(s) && I) { var wn = I.whereNext(); if (!wn.length) return ['Log a few journeys from home first and I will suggest places you have not been.', 'compass'];
      return ['Some ideas from places you have not been:\n' + wn.map(function (w) { return w.p.flag + ' ' + w.city + ', ' + w.p.country + ': ' + w.why + ' (' + x.dist(w.km) + ' from home)'; }).join('\n') + '\nI suggest, you decide: I never book anything.', 'point']; }
    var y = s.match(/\b(in|during|of) (20\d\d|19\d\d)\b/) || (/(summary|review|wrapped|recap)/.test(s) ? [0, 0, 'all'] : null);
    if (y && I) { var w = I.compute(y[2]); return [(y[2] === 'all' ? 'All time' : y[2]) + ': ' + w.legs.length + ' journeys, ' + x.dist(w.km) + ', ' + Object.keys(w.countries).length + ' countries, ' + Object.keys(w.days).length + ' days away.' +
      (w.longest ? ' Longest: ' + w.longest.from + ' → ' + w.longest.to + '.' : '') + ' Make your Travel Wrapped picture on the Insights tab.', 'thumb']; }
    return null; });

  var chips = document.getElementById('chips');
  if (chips) ['Check my trip', 'Budget left?', 'What is left to pack?', 'Countries I have been to', 'Where next?', 'Plugs and emergency number', 'Any reminders?'].forEach(function (c) {
    var b = document.createElement('button'); b.type = 'button'; b.textContent = c; chips.appendChild(b); });
})();
