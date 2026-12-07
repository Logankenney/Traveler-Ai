// Traveler Ai insights (Rev 3, 2026-12-04, "Make Traveler AI 100x better"). The Insights tab: countries and continents,
// a calendar of days away, each year at a glance, records, the distance against the world and the Moon,
// badges with their progress, favourite places by rating, "where next?" ideas from the places not yet reached,
// and Travel Wrapped, a picture of the year to save or share. Worked out on the page from the log; nothing is sent.
(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext) return;
  var PL = window.TA_PLACES || { of: function () { return null; } };
  function X() { return TA.ext(); }
  function $(s, el) { return (el || document).querySelector(s); }
  var root = $('#insights'); if (!root) return;
  var year = 'all';
  var EARTH = 40075, MOON = 384400;
  function canon(n) { var p = X().place(n); return p ? p[0] : String(n || '').trim(); }
  function inYear(d) { return year === 'all' || String(d || '').slice(0, 4) === year; }

  function compute() { var x = X(), td = x.today(), legs = x.db.legs.filter(function (l) { return x.legWhen(l) === 'past' && inYear(l.depart); });
    var s = { legs: legs, km: 0, modes: {}, places: {}, countries: {}, continents: {}, longest: null, days: {}, months: {}, years: {}, firstDate: '' };
    legs.forEach(function (l) { var k = x.num(l.distanceKm); s.km += k; s.modes[l.mode] = (s.modes[l.mode] || 0) + 1;
      if (!s.longest || k > x.num(s.longest.distanceKm)) s.longest = l; s.months[(l.depart || '').slice(5, 7)] = (s.months[(l.depart || '').slice(5, 7)] || 0) + 1;
      var y = (l.depart || '').slice(0, 4); s.years[y] = s.years[y] || { legs: 0, km: 0, countries: {}, days: 0 }; s.years[y].legs++; s.years[y].km += k;
      if (!s.firstDate || l.depart < s.firstDate) s.firstDate = l.depart;
      (canon(l.from) === canon(l.to) ? [l.from] : [l.from, l.to]).forEach(function (n) { var c = canon(n); if (!c) return; s.places[c] = (s.places[c] || 0) + 1; var p = PL.of(c);
        if (p) { s.countries[p.code] = p; s.continents[p.continent] = 1; s.years[y].countries[p.code] = 1; } }); });
    // days away: every day of a trip that has begun, plus each journey's own days
    x.db.trips.forEach(function (t) { if (!t.start) return; var end = t.end || t.start; if (end > td) end = td; if (t.start > td) return;
      for (var d = t.start, n = 0; d <= end && n < 400; d = TA.plan ? TA.plan.addDays(d, 1) : end + 'z', n++) if (inYear(d)) s.days[d] = 1; });
    legs.forEach(function (l) { if (l.depart) s.days[l.depart] = 1; });
    Object.keys(s.days).forEach(function (d) { var y = d.slice(0, 4); if (s.years[y]) s.years[y].days++; });
    return s; }

  function D(k) { var u = window.TravelerAi && window.TravelerAi.units; return u ? u.fmt(k) : Math.round(k).toLocaleString() + ' km'; }   // a distance, in mi or km
  function UN() { var u = window.TravelerAi && window.TravelerAi.units; return u ? u.get() : 'km'; }
  function UV(k) { return Math.round(UN() === 'km' ? k : k * 0.621371); }   // a km figure as a number in the chosen unit
  function badges(s, all) { var x = X(), m = all.modes, n = function (mode) { return all.legs.filter(function (l) { return l.mode === mode; }).reduce(function (a, l) { return a + x.num(l.distanceKm); }, 0); };
    var food = x.db.items.filter(function (i) { return /restaurant|food|drink|bar/.test(i.category); }).length, nc = Object.keys(all.countries).length, nct = Object.keys(all.continents).length;
    return [['🛫', 'First journey', all.legs.length, 1], ['🧭', 'Explorer: 5 countries', nc, 5], ['🌍', 'Globetrotter: 10 countries', nc, 10], ['🏆', 'World citizen: 25 countries', nc, 25],
      ['🗺', 'Three continents', nct, 3], ['🌐', 'Five continents', nct, 5], ['🎛', 'Every way to travel', Object.keys(m).length, 6], (UN() === 'km' ? ['📏', '10,000 km', Math.round(all.km), 10000] : ['📏', '6,000 miles', UV(all.km), 6000]),
      ['🌎', 'Around the world', UV(all.km), UV(EARTH)], ['🌙', 'To the Moon', UV(all.km), UV(MOON)],   // in the chosen unit, like the rest ['🚆', 'Rail fan: 10 train journeys', m.train || 0, 10],
      ['⛴', 'Island hopper: 5 boat trips', m.boat || 0, 5], (UN() === 'km' ? ['🚲', 'Pedal power: 100 km', Math.round(n('bicycle')), 100] : ['🚲', 'Pedal power: 60 miles', UV(n('bicycle')), 60]), (UN() === 'km' ? ['🥾', 'Long walker: 50 km', Math.round(n('walk')), 50] : ['🥾', 'Long walker: 30 miles', UV(n('walk')), 30]),
      ['🍜', 'Foodie: 20 places to eat and drink', food, 20], ['🧳', 'Ten trips', x.db.trips.length, 10]]; }

  function heat(s) { // a calendar of the last 53 weeks (or the chosen year), a square per day, filled on days away
    var x = X(), last = Object.keys(s.days).sort().pop() || x.today(), yago = TA.plan ? TA.plan.addDays(x.today(), -364) : '', end = year !== 'all' ? year + '-12-31' : last < yago ? last.slice(0, 4) + '-12-31' : x.today(), start = new Date(end + 'T12:00:00'); start.setDate(start.getDate() - 7 * 53 + 1); start.setDate(start.getDate() - start.getDay());
    var cells = '', d = new Date(start), i = 0, cs = 11, gap = 2, months = '';
    while (d.toISOString().slice(0, 10) <= end && i < 380) { var iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), w = Math.floor(i / 7), on = s.days[iso];
      cells += '<rect x="' + (w * (cs + gap) + 22) + '" y="' + ((i % 7) * (cs + gap) + 14) + '" width="' + cs + '" height="' + cs + '" rx="2" class="' + (on ? 'on' : '') + '"><title>' + iso + (on ? ': away' : '') + '</title></rect>';
      if (d.getDate() <= 7 && i % 7 === 0) months += '<text x="' + (w * (cs + gap) + 22) + '" y="10">' + d.toLocaleDateString(undefined, { month: 'short' }) + '</text>';
      d.setDate(d.getDate() + 1); i++; }
    var wks = Math.ceil(i / 7); return '<svg class="heat" viewBox="0 0 ' + (wks * (cs + gap) + 24) + ' ' + (7 * (cs + gap) + 16) + '" role="img" aria-label="Days away in the ' + (year === 'all' ? 'last year' : year) + ': ' + Object.keys(s.days).filter(function (k) { return k >= start.toISOString().slice(0, 10) && k <= end; }).length + ' days">' + months +
      '<text x="0" y="' + (14 + 1 * (cs + gap) + 9) + '">M</text><text x="0" y="' + (14 + 3 * (cs + gap) + 9) + '">W</text><text x="0" y="' + (14 + 5 * (cs + gap) + 9) + '">F</text>' + cells + '</svg>'; }

  function whereNext(all) { var x = X(), P = TA.plan, home = P ? P.homeGuess() : '', hp = x.place(home);
    if (!hp) return [];
    var cities = (window.TA_CITIES || []).filter(function (c) { return !all.places[c[0]]; }).map(function (c) { var p = PL.of(c[0]); return { c: c, p: p, km: Math.round(x.haversine(hp, c)) }; }).filter(function (o) { return o.p; });
    var out = [], used = {};
    (x.db.wishes || []).filter(function (w) { return w.kind === 'go'; }).forEach(function (w) { var c = x.place(w.place); if (c && !all.places[c[0]] && !used[c[0]] && PL.of(c[0]) && out.length < 2) {
      used[c[0]] = 1; out.push({ city: c[0], p: PL.of(c[0]), km: Math.round(x.haversine(hp, c)), why: 'on your wish list' }); } });
    function pick(list, why) { var o = list.filter(function (q) { return !used[q.c[0]]; })[0]; if (o) { used[o.c[0]] = 1; out.push({ city: o.c[0], p: o.p, km: o.km, why: why }); } }
    pick(cities.filter(function (o) { return o.km > 80; }).sort(function (a, b) { return a.km - b.km; }), 'the closest place you have not been');
    pick(cities.filter(function (o) { return !all.countries[o.p.code] && all.continents[o.p.continent]; }).sort(function (a, b) { return a.km - b.km; }), 'a new country on a continent you know');
    pick(cities.filter(function (o) { return !all.continents[o.p.continent]; }).sort(function (a, b) { return a.km - b.km; }), 'your next continent');
    pick(cities.filter(function (o) { return !all.countries[o.p.code]; }).sort(function () { return Math.random() - .5; }), 'a wild card');
    return out; }

  // Activities by sub-category (TA-PAGE-09): how many, the spend (per currency) and the best-rated, for the year shown
  function subsBlock(x, esc) { if (!x.subs) return ''; var L = x.subs(), by = {};
    x.db.items.filter(function (i) { return inYear(i.date); }).forEach(function (i) { var sb = x.subOf(i, L); if (!sb) return; var g = by[sb.id] = by[sb.id] || { n: 0, m: {}, best: null };
      g.n++; x.addTo(g.m, i.currency, x.num(i.cost), i.date); if (+i.rating && (!g.best || +i.rating > +g.best.rating)) g.best = i; });
    var rows = L.filter(function (sb) { return by[sb.id]; }); if (!rows.length) return '';
    var top = rows.slice().sort(function (a, b) { return by[b.id].n - by[a.id].n; })[0];
    return '<h3>Activities by sub-category</h3><p class="small">Most logged: ' + esc(top.icon + ' ' + top.label) + '. Change the list from any trip log.</p><div class="facts">' + rows.map(function (sb) { var g = by[sb.id];
      return '<div class="fact" data-sub="' + esc(sb.id) + '"><h5><span aria-hidden="true">' + esc(sb.icon) + '</span> ' + esc(sb.label) + '</h5><p><b>' + g.n + '</b> logged · ' + esc(x.moneyList(g.m)) + '</p>' +
        (g.best ? '<p class="small">Best: ' + esc(g.best.name) + ' ' + '★'.repeat(+g.best.rating) + '</p>' : '') + '</div>'; }).join('') + '</div>'; }
  function render() { var x = X(), esc = x.esc;
    if (!x.db.legs.length) { root.innerHTML = '<div class="empty">Log a few journeys (or <button type="button" class="link" data-sample>load the sample trip</button>) and your travel story appears here: countries, records, badges and your Travel Wrapped.</div>'; return; }
    var ys = {}; x.db.legs.forEach(function (l) { if (l.depart && x.legWhen(l) === 'past') ys[l.depart.slice(0, 4)] = 1; });
    var save = year; year = 'all'; var all = compute(); year = save; var s = compute(), nc = Object.keys(s.countries).length, top = Object.keys(s.places).sort(function (a, b) { return s.places[b] - s.places[a]; })[0];
    var topMode = Object.keys(s.modes).sort(function (a, b) { return s.modes[b] - s.modes[a]; })[0];
    var html = '<div class="toolbar"><label class="inline">Show <select id="ins-year"><option value="all">all time</option>' + Object.keys(ys).sort().reverse().map(function (y) { return '<option' + (y === year ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select></label>' +
      '<button class="btn small" data-act="wrapped">Make my Travel Wrapped</button></div>';
    html += '<div class="stat-grid">' + [[s.legs.length, 'journeys'], [D(s.km), 'travelled'], [nc, 'countries'], [Object.keys(s.continents).length, 'continents'],
      [Object.keys(s.days).length, 'days away'], [(s.km / EARTH).toFixed(2) + '×', 'around the world']].map(function (p) { return '<div class="stat"><div class="n">' + esc(p[0]) + '</div><div class="l">' + esc(p[1]) + '</div></div>'; }).join('') + '</div>';
    html += '<h3>Countries</h3>' + (nc ? '<p class="flags">' + Object.keys(s.countries).map(function (k) { var p = s.countries[k]; return '<span class="flag" title="' + esc(p.country + ', ' + p.continent) + '"><span aria-hidden="true">' + p.flag + '</span> ' + esc(p.country) + '</span>'; }).join('') + '</p>' : '<p class="small">Countries show for journeys between known cities.</p>');
    html += '<h3>Days away</h3>' + heat(s);
    var yk = Object.keys(all.years).sort(); if (yk.length > 1 && year === 'all') { var mx = Math.max.apply(null, yk.map(function (y) { return all.years[y].km; }).concat([1]));
      html += '<h3>Year by year</h3><div class="bars">' + yk.map(function (y) { var v = all.years[y]; return '<div class="bar"><span>' + esc(y) + '</span><span class="track"><span class="fill" style="width:' + (100 * v.km / mx).toFixed(1) + '%"></span></span><span class="v">' + D(v.km) + ' · ' + v.legs + ' journeys · ' + Object.keys(v.countries).length + ' countries · ' + v.days + ' days away</span></div>'; }).join('') + '</div>'; }
    var bm = Object.keys(s.months).sort(function (a, b) { return s.months[b] - s.months[a]; })[0];
    html += '<h3>Records</h3><ul class="records">' + [s.longest ? ['Longest journey', s.longest.from + ' → ' + s.longest.to + ', ' + x.km(x.num(s.longest.distanceKm))] : null, top ? ['Most visited', top + ' (' + s.places[top] + ' times)'] : null,
      topMode ? ['Favourite way to travel', x.modeOf(topMode).icon + ' ' + x.modeOf(topMode).label + ' (' + s.modes[topMode] + ' journey' + (s.modes[topMode] === 1 ? '' : 's') + ')'] : null, bm ? ['Busiest month', new Date('2000-' + bm + '-15').toLocaleDateString(undefined, { month: 'long' })] : null,
      s.firstDate ? ['On record since', x.fmtDate(s.firstDate)] : null, ['To the Moon', (100 * s.km / MOON).toFixed(1) + '% of the way']].filter(Boolean).map(function (r) { return '<li><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></li>'; }).join('') + '</ul>';
    html += '<h3>Badges</h3><div class="badges">' + badges(s, all).map(function (b) { var got = b[2] >= b[3];
      return '<div class="bdg' + (got ? ' got' : '') + '"><span class="e" aria-hidden="true">' + b[0] + '</span><b>' + esc(b[1]) + '</b><span class="meter small-meter" aria-hidden="true"><span style="width:' + Math.min(100, 100 * b[2] / b[3]).toFixed(1) + '%"></span></span><span class="small">' + (got ? 'Earned' : Math.min(b[2], b[3]).toLocaleString() + ' / ' + b[3].toLocaleString()) + '</span></div>'; }).join('') + '</div>';
    html += subsBlock(x, esc);
    var fav = x.db.items.filter(function (i) { return +i.rating >= 5; }).slice(-8).reverse();
    if (fav.length) html += '<h3>Your five-star places</h3><ul class="records">' + fav.map(function (i) { return '<li><span>' + x.catOf(i.category).icon + ' ' + esc(i.name) + '</span><b>' + esc(i.place || '') + '</b></li>'; }).join('') + '</ul>';
    html += wishBlock(x, esc);
    var wn = whereNext(all); if (wn.length) html += '<h3>Where next?</h3><div class="facts">' + wn.map(function (w) { return '<div class="fact"><h5><span aria-hidden="true">' + w.p.flag + '</span> ' + esc(w.city) + '</h5><p class="small">' + esc(w.p.country) + ' · ' + D(w.km) + ' from home</p><p>' + esc(w.why[0].toUpperCase() + w.why.slice(1)) + '.</p><button class="btn small ghost" data-plan-city="' + esc(w.city) + '">Plan a trip there</button></div>'; }).join('') + '</div>' +
      '<p class="small">From home in ' + esc(TA.plan ? TA.plan.homeGuess() : '') + (TA.plan && TA.plan.homeCity() ? '' : ' (worked out from where your trips start)') + '; set it in Plan, Budget, Your exchange rates.</p>';
    root.innerHTML = html; }

  // ---- Travel Wrapped: the year (or all time) as a picture --------------------------------------------------------
  function wrapped() { var x = X(), s = compute(), c = document.createElement('canvas'), W = 1080, H = 1350; c.width = W; c.height = H; var g = c.getContext('2d');
    var bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#0b3d91'); bg.addColorStop(.6, '#5a2a8c'); bg.addColorStop(1, '#a0308f'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 2; for (var r = 120; r < 1400; r += 120) { g.beginPath(); g.arc(W * .85, H * .1, r, 0, Math.PI * 2); g.stroke(); }
    var pts = s.legs.map(function (l) { return [x.place(l.from), x.place(l.to)]; }).filter(function (p) { return p[0] && p[1]; });
    g.lineWidth = 3; g.strokeStyle = 'rgba(158,215,255,.75)'; pts.forEach(function (p) { var a = [(p[0][2] + 180) / 360 * W, (90 - p[0][1]) / 180 * 520 + 380], b = [(p[1][2] + 180) / 360 * W, (90 - p[1][1]) / 180 * 520 + 380];
      g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo((a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 60, b[0], b[1]); g.stroke(); g.fillStyle = '#fff'; [a, b].forEach(function (q) { g.beginPath(); g.arc(q[0], q[1], 5, 0, 7); g.fill(); }); });
    g.fillStyle = '#fff'; g.font = '600 44px Fraunces, Georgia, serif'; g.fillText('Traveler Ai', 80, 120); g.font = '700 30px Nunito, Arial, sans-serif'; g.globalAlpha = .8;
    g.fillText(year === 'all' ? 'MY TRAVELS, ALL TIME' : 'MY ' + year + ' IN TRAVEL', 80, 175); g.globalAlpha = 1;
    var topMode = Object.keys(s.modes).sort(function (a, b) { return s.modes[b] - s.modes[a]; })[0], top = Object.keys(s.places).sort(function (a, b) { return s.places[b] - s.places[a]; })[0];
    var rows = [[D(s.km), 'travelled, ' + (s.km / EARTH).toFixed(2) + '× around the world'], [String(s.legs.length), 'journeys'], [String(Object.keys(s.countries).length), 'countries on ' + Object.keys(s.continents).length + ' continent' + (Object.keys(s.continents).length === 1 ? '' : 's')],
      [String(Object.keys(s.days).length), 'days away'], topMode ? [x.modeOf(topMode).label, 'my favourite way to travel'] : null, top ? [top, 'the place I went most'] : null].filter(Boolean);
    rows.forEach(function (r, i) { var y = 960 + i * 62 - (rows.length > 5 ? 60 : 0); g.font = '700 46px Nunito, Arial, sans-serif'; g.fillText(r[0], 80, y); var w = g.measureText(r[0]).width; g.font = '400 30px Nunito, Arial, sans-serif'; g.globalAlpha = .85; g.fillText(r[1], 100 + w, y); g.globalAlpha = 1; });
    g.font = '400 24px Nunito, Arial, sans-serif'; g.globalAlpha = .7; g.fillText('Trip Planner · Travel Tracker · Trip Recorder · your Travel Hacker', 80, H - 60); g.globalAlpha = 1;
    var url = c.toDataURL('image/png'), a = document.createElement('a'); a.href = url; a.download = 'travel-wrapped-' + (year === 'all' ? 'all-time' : year) + '.png'; document.body.appendChild(a); a.click(); a.remove(); }

  // the wish list (Logan 11:26Z: "favorites, want to do and destination desires"): places to go, things to do and
  // favourite places, kept in the log's wishes list and credited like every record. The Windows app learns from them
  // (the destination feed) to suggest places a traveller has not been; Where next? puts the places to go first.
  var KINDS = [['go', '📍', 'A place I want to go'], ['do', '🎯', 'Something I want to do'], ['fav', '❤', 'A favourite place']];
  function wishBlock(x, esc) { var ws = x.db.wishes || [];
    return '<h3>Wish list</h3><form class="inline-form" data-form="wish"><label class="field">Kind<select name="kind">' + KINDS.map(function (k) { return '<option value="' + k[0] + '">' + k[1] + ' ' + k[2] + '</option>'; }).join('') + '</select></label>' +
      '<label class="field">What<input name="title" maxlength="80" required placeholder="e.g. Kyoto in autumn, the Northern Lights"></label><label class="field">Where<input name="place" list="cities" maxlength="80" placeholder="a city"></label><button class="btn small">Add</button></form>' +
      (ws.length ? '<ul class="records wishes">' + ws.map(function (w) { var k = KINDS.filter(function (q) { return q[0] === w.kind; })[0] || KINDS[1];
        return '<li><span>' + k[1] + ' ' + esc(w.title) + (w.place ? ' <small>' + esc(w.place) + '</small>' : '') + '</span><b><button type="button" class="link" data-wish-del="' + esc(w.id) + '">Remove</button></b></li>'; }).join('') + '</ul>'
        : '<p class="small">Add the places you want to go, the things you want to do and your favourite places. Where next? starts with them.</p>'); }
  root.addEventListener('submit', function (e) { var f = e.target.closest && e.target.closest('[data-form="wish"]'); if (!f) return; e.preventDefault();
    var x = X(), el = f.elements, t = el.namedItem('title').value.trim().slice(0, 80); if (!t) return; x.db.wishes = x.db.wishes || [];
    var kind = el.namedItem('kind').value; x.db.wishes.push({ id: x.uid(), kind: kind, title: t, place: el.namedItem('place').value.trim().slice(0, 80) || (kind !== 'do' ? t : ''), notes: '' }); x.save(); x.render(); render(); });
  root.addEventListener('change', function (e) { if (e.target.id === 'ins-year') { year = e.target.value; render(); } });
  root.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.act === 'wrapped') wrapped();
    else if (b.dataset.wishDel) { var xw = X(); xw.db.wishes = (xw.db.wishes || []).filter(function (w) { return w.id !== b.dataset.wishDel; }); xw.save(); xw.render(); render(); }
    else if (b.dataset.planCity) { var x = X(), id = x.uid(); x.db.trips.push({ id: id, name: 'Idea: ' + b.dataset.planCity, destination: b.dataset.planCity, start: '', end: '', currency: (PL.of(b.dataset.planCity) || {}).currency && /^[A-Z]{3}$/.test(PL.of(b.dataset.planCity).currency) ? PL.of(b.dataset.planCity).currency : 'USD', notes: 'A trip idea from Where next?' });
      x.save(); x.render(); x.openTrip(id); } });
  // Insights are part of the Travel Log page now (Logan 2026-12-06 04:06Z "combine insights into the travel log")
  TA.hooks.push(function () { if (!$('#view-stats').hidden) render(); });
  var tb = document.getElementById('tab-stats'); if (tb) tb.addEventListener('click', render);
  TA.insights = { compute: function (y) { var s0 = year; year = y || 'all'; try { return compute(); } finally { year = s0; } }, whereNext: function () { var s0 = year; year = 'all'; try { return whereNext(compute()); } finally { year = s0; } } };
})();
