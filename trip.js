// Trip breakdown page (Logan 2026-12-04 09:50Z: "add a travel breakdown trip page within each loaded project - show each
// step, each action, each activity etc that has been appointed to the trip ... make it more usable and make the metrics
// more important for users and influencers"). Each trip has its own page, #trip/<id>: headline numbers, then every day
// of the trip in order with each journey, stay, activity, meal, drink and expense placed on it, then the highlights.
// Share card (a 1080 x 1350 picture made on this device), caption and itinerary to copy. The steps come from the
// planner's TravelerAi.plan.breakdown(tripId) when it is loaded; otherwise from the trip's journeys and items here.
// Nothing is fetched and nothing leaves the device.
(function () {
  'use strict';
  var TA = window.TravelerAi, root = document.getElementById('trip-page');
  if (!TA || !TA.lists || !root) return;
  var KIND = { hotel: 'stay', transport: 'transport', activity: 'activity', daytrip: 'activity', landmark: 'activity',
    restaurant: 'food', food: 'food', drink: 'food', bar: 'food', expense: 'expense' };
  var RANK = { journey: 0, transport: 1, activity: 2, food: 3, stay: 4, receipt: 5, expense: 5, reminder: 6, packing: 7 };
  var KICON = { journey: '🧭', stay: '🏨', transport: '🚕', activity: '🎟', food: '🍽', expense: '🧾', receipt: '🧾', reminder: '⏰', packing: '🎒' };
  var cur = null, kindFilter = 'all', subFilter = '';
  function L() { return TA.lists(); }
  function addDays(d, n) { var t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() + n); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); }

  // ---- the steps: the planner's breakdown when it is loaded, else one made from the trip's journeys and items (TA-ALG-12)
  function breakdown(id) {
    if (TA.plan && TA.plan.breakdown) { try { var b = TA.plan.breakdown(id); if (b && b.days && b.trip) return fill(b, 'planner'); } catch (e) { /* fall back */ } }
    return fill(basic(id), 'log');
  }
  function basic(id) {
    var x = L(), db = x.db, t = db.trips.filter(function (r) { return r.id === id; })[0]; if (!t) return null;
    var steps = [];
    db.legs.filter(function (l) { return l.tripId === id; }).forEach(function (l) { var k = x.num(l.distanceKm) || x.estimate(l.from, l.to) || 0;
      steps.push({ id: 'legs:' + l.id, kind: 'journey', mode: l.mode, date: l.depart || '', time: l.departTime || '', title: x.same(l.from, l.to) ? 'Around ' + l.from : l.from + ' → ' + l.to,
        place: l.to, to: l.to, carrier: l.carrier || '', number: l.ref || '', km: Math.round(k), ref: { list: 'legs', id: l.id },
        cost: x.num(l.cost) ? { amount: x.num(l.cost), currency: l.currency || t.currency } : null }); });
    var SL = x.subs ? x.subs() : null;
    db.items.filter(function (i) { return i.tripId === id && i.plan !== 'idea' && !i.archived; }).forEach(function (i) { var kind = KIND[i.category] || 'expense', sb = x.subOf ? x.subOf(i, SL) : null;
      var nights = kind === 'stay' && i.date && i.endDate ? Math.max(0, x.daysBetween(i.date, i.endDate)) : 0;
      steps.push({ id: 'items:' + i.id, kind: kind, category: i.category, date: i.date || '', time: i.time || '', title: i.name, place: i.place || '',
        until: i.endDate || '', nights: nights, rating: +i.rating || 0, notes: i.notes || '',
        sub: sb ? sb.id : '', subLabel: sb ? sb.label : '', subIcon: sb ? sb.icon : '', subGuessed: !!(sb && sb.guessed),
        ref: { list: 'items', id: i.id }, cost: x.num(i.cost) ? { amount: x.num(i.cost), currency: i.currency || t.currency } : null }); });
    (db.reminders || []).filter(function (r) { return r.tripId === id && !r.done; }).forEach(function (r) {   // check-in and cancellation reminders of upcoming journeys
      steps.push({ id: 'reminders:' + r.id, kind: 'reminder', date: r.date || '', time: '', title: r.title || 'Reminder', place: '', ref: { list: 'reminders', id: r.id }, cost: null }); });
    var days = {}; steps.forEach(function (s) { (days[s.date] = days[s.date] || []).push(s); });
    return { trip: { id: t.id, name: t.name, destination: t.destination || '', origin: t.origin || '', stops: (t.stops || []).slice(), start: t.start || '', end: t.end || '', currency: t.currency || 'USD', notes: t.notes || '' },
      days: Object.keys(days).map(function (d) { return { date: d, steps: days[d] }; }), budget: null };
  }
  // every date from the start to the end gets a day (free days too), steps in time order, undated ones last
  function fill(b, source) {
    if (!b) return null;
    var x = L();
    b.days.forEach(function (d) { (d.steps || []).forEach(function (s) {   // one way to read a step from either source
      if (s.kind === 'journey' && !s.mode) s.mode = s.category || 'walk';
      if (s.detail == null) s.detail = s.kind === 'journey' ? [s.carrier, s.number].filter(Boolean).join(' ') :
        s.nights ? s.nights + ' night' + (s.nights === 1 ? '' : 's') + (s.until ? ' to ' + x.fmtDate(s.until) : '') : '';
      s.rating = +s.rating || 0; }); });
    var by = {}, meta = {}; b.days.forEach(function (d) { by[d.date || ''] = (by[d.date || ''] || []).concat(d.steps || []); meta[d.date || ''] = { where: d.where || '', flags: d.flags || [] }; });
    var t = b.trip, dates = Object.keys(by).filter(Boolean);
    if (t.start && t.end && t.end >= t.start) for (var d = t.start, n = 0; d <= t.end && n < 90; d = addDays(d, 1), n++) if (!by[d]) { by[d] = []; dates.push(d); }
    dates.sort();
    var order = function (a, z) { return (a.time || '99') === (z.time || '99') ? (RANK[a.kind] || 9) - (RANK[z.kind] || 9) : (a.time || '99').localeCompare(z.time || '99'); };
    var first = t.start || dates[0] || '';
    b.days = dates.map(function (d) { return { date: d, n: first ? L().daysBetween(first, d) + 1 : 0, steps: by[d].sort(order), where: (meta[d] || {}).where || '', flags: (meta[d] || {}).flags || [] }; });
    if (by[''] && by[''].length) b.days.push({ date: '', n: 0, steps: by[''].sort(order) });
    b.subs = subGroups(b); b.source = source; return b;
  }
  // the activity sub-categories (Breakfast, Lunch, Dinner, Drinks, ...): the planner's list when it gives one, else from the steps,
  // in the order the traveller set them; each with its steps and spend
  function subGroups(b) {
    var x = L(), order = x.subs ? x.subs() : [], by = {};
    (b.subs || []).forEach(function (g) { by[g.id] = { id: g.id, label: g.label, icon: g.icon || '•', steps: 0, spend: {} }; });
    b.days.forEach(function (d) { d.steps.forEach(function (st) { if (!st.sub) return;
      var g = by[st.sub] = by[st.sub] || { id: st.sub, label: st.subLabel || st.sub, icon: st.subIcon || '•', steps: 0, spend: {} };
      g.steps++; if (st.cost && st.cost.amount) x.addTo(g.spend, st.cost.currency || b.trip.currency, st.cost.amount, st.date); }); });
    var rank = function (id) { for (var i = 0; i < order.length; i++) if (order[i].id === id) return i; return 99; };
    return Object.keys(by).map(function (k) { return by[k]; }).filter(function (g) { return g.steps; }).sort(function (a, z) { return rank(a.id) - rank(z.id); });
  }

  // ---- the numbers that matter: for the traveller and for sharing (TA-ALG-12) --------------------------------------
  function metrics(b) {
    var x = L(), t = b.trip, all = [], spend = {}, places = {}, modes = {}, kmT = 0, nights = 0, stayCost = 0, rated = [];
    b.days.forEach(function (d) { d.steps.forEach(function (s) { all.push(s); if (s.cost && s.cost.amount) x.addTo(spend, s.cost.currency || t.currency, s.cost.amount, s.date);
      if (s.kind === 'journey') { kmT += s.km || 0; if (s.mode) modes[s.mode] = (modes[s.mode] || 0) + 1; }
      if (s.place && s.kind !== 'journey') places[x.cleanPlace(s.place).toLowerCase()] = x.cleanPlace(s.place);
      if (s.kind === 'journey') { var lab = s.mode ? x.modeOf(s.mode).label + ' ' : '', ttl = String(s.title || '');   // "Flight New York → Rome" is New York and Rome, not "Flight New York" (check 2026-12-08)
        (ttl.indexOf(lab) === 0 ? ttl.slice(lab.length) : ttl).split(' → ').concat(s.to ? [s.to] : []).forEach(function (p) { p = x.cleanPlace(String(p).replace(/^Around /, '')); if (p) places[p.toLowerCase()] = p; }); }
      nights += s.nights || 0; if (s.nights && s.cost && (s.cost.currency || t.currency).toUpperCase() === (t.currency || 'USD').toUpperCase()) stayCost += s.cost.amount; if (s.rating) rated.push(s); }); });
    var dated = b.days.filter(function (d) { return d.date; }), days = t.start && t.end ? x.daysBetween(t.start, t.end) + 1 : dated.length;
    var main = (t.currency || 'USD').toUpperCase(), mainSpend = spend[main] || 0, count = function (k) { return all.filter(function (s) { return s.kind === k; }).length; };
    var busiest = dated.slice().sort(function (a, z) { return z.steps.length - a.steps.length; })[0];
    rated.sort(function (a, z) { return z.rating - a.rating; });
    return { days: Math.max(0, days), steps: all.length, places: Object.keys(places).length, placeNames: Object.keys(places).map(function (k) { return places[k]; }),
      km: Math.round(kmT), journeys: count('journey'), modes: modes, nights: nights, activities: count('activity'), food: count('food'),
      spend: spend, currency: main, mainSpend: mainSpend, other: Object.keys(spend).filter(function (k) { return k !== main; }).reduce(function (o, k) { o[k] = spend[k]; return o; }, {}), perDay: days ? mainSpend / days : 0, perNight: nights && stayCost ? stayCost / nights : 0,
      rating: rated.length ? Math.round(rated.reduce(function (n, s) { return n + s.rating; }, 0) / rated.length * 10) / 10 : 0,
      top: rated.slice(0, 3).map(function (s) { return { title: s.title, place: s.place, rating: s.rating }; }),
      busiest: busiest && busiest.steps.length ? { date: busiest.date, steps: busiest.steps.length } : null,
      free: dated.filter(function (d) { return !d.steps.length; }).length,
      budget: b.budget && b.budget.total ? { total: b.budget.total, spent: b.budget.spent || mainSpend, currency: b.budget.currency || main } : null };
  }

  // ---- the page ----------------------------------------------------------------------------------------------------
  // 12-hour times, as on the Daily Itinerary (Logan 2026-12-07 07:15Z: "change times to am and pm by default")
  function ampm(hm) { var m = /^(\d{1,2}):(\d{2})/.exec(hm || ''); if (!m) return hm || ''; var h = +m[1]; return (h % 12 || 12) + ':' + m[2] + ' ' + (h < 12 ? 'AM' : 'PM'); }
  // the trip's whole spend: one total in the shown currency when it was paid in several (each cost at its own day's rate),
  // with each currency's own sum under it; a day's share only when every currency has a rate
  function spendTile(m, st) { var x = L(), F = window.TravelerAiFx, to = F && F.cur ? F.cur() : 'USD', ks = Object.keys(m.spend), mixed = Object.keys(m.other).length > 0, lbl = st === 'upcoming' ? 'planned spend' : 'spent';
    if (!mixed) return tile(x.money(m.mainSpend, m.currency), lbl, m.perDay ? x.money(m.perDay, m.currency) + ' a day' : '');
    var waits = Object.keys(m.spend._wait || {}).length, day = !waits && m.days && m.spend._usd ? x.money(m.spend._usd / m.days, to) + ' a day' : '';
    return tile(x.moneyList(m.spend), lbl + ' in all', [ks.map(function (k) { return x.money(m.spend[k], k); }).join(' + '), day].filter(Boolean).join(' · ')); }
  function tile(big, lbl, sub) { var e = L().esc; return '<div class="tile"><b>' + e(big) + '</b><span class="lbl">' + e(lbl) + '</span>' + (sub ? '<span class="sub">' + e(sub) + '</span>' : '') + '</div>'; }
  // the trip file's pictures: everyone's photos in one place, each marked by who took it (Example_Trip has eight, 11:32Z)
  var WHO = { me: ['Y', 'You'], ana: ['A', 'Ana'], sam: ['S', 'Sam'] };
  function pics(t, e) {
    var ex = window.TravelerAi && window.TravelerAi.example, list = ex && t.id === ex.id ? ex.photos || [] : []; if (!list.length) return '';
    return '<section class="tb-pics" aria-labelledby="tb-pics-h"><h3 id="tb-pics-h">Trip pictures <span class="meta">' + list.length + ' photos · Ana, Sam and you</span></h3><ul>' +
      list.map(function (p) { var w = WHO[p.by] || WHO.me;
        return '<li><figure><img src="' + e(p.src) + '" alt="' + e(p.caption + ', ' + p.place) + '" loading="lazy" decoding="async" width="800" height="533">' +
          '<i title="' + e(w[1]) + '">' + w[0] + '</i><figcaption><b>' + e(p.caption) + '</b><span>Day ' + (p.day - 1) + ' · ' + e(p.place) + ' · ' + e(w[1]) + '</span></figcaption></figure></li>'; }).join('') +
      '</ul><details class="tb-credits"><summary>Photo credits</summary><ul>' + list.map(function (p) { var c = p.credit;
        return '<li>' + e(p.caption) + ': <a href="' + e(c.source) + '" target="_blank" rel="noopener noreferrer">' + e(c.author) + '</a>, <a href="' + e(c.licenceUrl) +
          '" target="_blank" rel="noopener noreferrer">' + e(c.licence) + '</a>, via Wikimedia Commons</li>'; }).join('') + '</ul></details></section>';
  }
  function show(id) {
    var x = L(), e = x.esc, b = breakdown(id); cur = b;
    if (!b) { root.innerHTML = '<div class="empty">That trip is not in the log on this device. <a href="#app">See your trips</a>.</div>'; return; }
    var t = b.trip, m = metrics(b), st = x.tripStatus(t), n = function (v) { return Math.round(v).toLocaleString(); }, D = x.dist;
    document.title = 'Traveler Ai · ' + t.name;
    var kinds = ['all'].concat(Object.keys(RANK).filter(function (k) { return b.days.some(function (d) { return d.steps.some(function (s) { return s.kind === k; }); }); }));
    var app = !!window.TA_HOOK;   // the Windows app shows who in the travel team looks after each step; the website does not
    var html = '<a class="link" href="#app" id="trip-back">← All trips</a>' +
      '<div class="tb-head"><div><h2 id="trip-h">' + e(t.name) + ' <span class="pill ' + st + '">' + e(x.STATUS[st]) + '</span></h2>' +
      '<p class="small">' + e([x.tripRoute(t).join(' → '), t.start ? x.fmtDate(t.start) + (t.end ? ' to ' + x.fmtDate(t.end) : '') : 'dates not set'].filter(Boolean).join(' · ')) +
      (st === 'upcoming' && t.start ? ' · in ' + x.daysBetween(x.today(), t.start) + ' days' : '') + '</p></div>' +
      '<div class="tb-acts"><button class="btn small" id="tb-card">Share card</button><button class="btn small ghost" id="tb-caption">Copy caption</button>' +
      '<button class="btn small ghost" id="tb-text">Copy itinerary</button><button class="btn small ghost" id="tb-map">Play on map</button><a class="btn small ghost" href="#plan/' + encodeURIComponent(t.id) + '">Daily Itinerary</a><button class="btn small ghost" id="tb-edit">Edit trip</button></div></div>' +
      '<p class="small tb-note" id="tb-note" role="status"></p>' +
      '<div class="map-stats tb-stats">' + tile(m.days, m.days === 1 ? 'day' : 'days', m.nights ? m.nights + (m.nights === 1 ? ' night' : ' nights') + ' booked' : (m.free ? m.free + ' free' : '')) +
        tile(m.places, m.places === 1 ? 'place' : 'places', m.placeNames.slice(0, 3).join(', ')) +
        tile(D(m.km), 'travelled', m.journeys + ' journey' + (m.journeys === 1 ? '' : 's') + ' ' + Object.keys(m.modes).map(function (k) { return x.modeOf(k).icon; }).join('')) +
        spendTile(m, st) +
        tile(m.activities + m.food, st === 'upcoming' ? 'things planned' : 'things done', m.activities + ' sights and activities · ' + m.food + ' food and drink') +
        (m.rating ? tile(m.rating.toFixed(1) + ' ★', 'average rating', m.top[0] ? 'Best: ' + m.top[0].title : '') : '') +
        (m.perNight ? tile(x.money(m.perNight, m.currency), 'a night', st === 'upcoming' ? 'where you are staying' : 'where you stayed') : '') +
        (m.busiest ? tile(m.busiest.steps, 'on the busiest day', x.fmtDate(m.busiest.date)) : '') +
        (m.budget ? '<div class="tile wide"><span class="lbl">Budget: ' + e(x.money(m.budget.spent, m.budget.currency)) + ' of ' + e(x.money(m.budget.total, m.budget.currency)) + '</span>' +
          '<span class="mix"><i class="mix-flight" style="width:' + Math.min(100, 100 * m.budget.spent / m.budget.total).toFixed(1) + '%"></i></span></div>' : '') + '</div>' +
      pics(t, e) +
      (m.top.length ? '<div class="tb-top"><h3>Highlights</h3><ol>' + m.top.map(function (s) { return '<li><b>' + e(s.title) + '</b> ' + '★'.repeat(s.rating) + (s.place ? ' <span class="meta">' + e(s.place) + '</span>' : '') + '</li>'; }).join('') + '</ol></div>' : '') +
      '<div class="tb-bar"><h3>Day by day</h3><div class="cats" role="group" aria-label="Show">' + kinds.map(function (k) {
        return '<button data-kind="' + k + '" aria-pressed="' + (kindFilter === k) + '">' + (k === 'all' ? 'Everything' : KICON[k] + ' ' + k.charAt(0).toUpperCase() + k.slice(1)) + '</button>'; }).join('') + '</div></div>' +
      (b.subs.length ? '<div class="cats tb-subs" role="group" aria-label="Activities by kind">' + b.subs.map(function (g) {
        return '<button data-sub="' + e(g.id) + '" aria-pressed="' + (subFilter === g.id) + '">' + e(g.icon) + ' ' + e(g.label) + ' <span class="meta">' + g.steps +
          (Object.keys(g.spend).length ? ' · ' + e(x.moneyList(g.spend, true)) : '') + '</span></button>'; }).join('') + '</div>' : '') +
      '<ol class="tb-days">' + b.days.map(function (d) { var steps = d.steps.filter(function (s) { return (kindFilter === 'all' || s.kind === kindFilter) && (!subFilter || s.sub === subFilter); });
        if ((kindFilter !== 'all' || subFilter) && !steps.length) return '';
        var grouped = kindFilter !== 'all' && steps.some(function (s) { return s.sub; }), sRank = function (id) { for (var i = 0; i < b.subs.length; i++) if (b.subs[i].id === id) return i; return 99; };
        if (grouped) steps = steps.slice().sort(function (a, z) { return sRank(a.sub) - sRank(z.sub); });   // the activities under their sub-category, in time order within
        var daySpend = {}; d.steps.forEach(function (s) { if (s.cost && s.cost.amount) x.addTo(daySpend, s.cost.currency || t.currency, s.cost.amount, s.date); });
        var dayKm = d.steps.reduce(function (a, s) { return a + (s.kind === 'journey' ? s.km || 0 : 0); }, 0);
        return '<li class="tb-day' + (d.date === x.today() ? ' today' : '') + '" id="day-' + e(d.date || 'any') + '"><div class="tb-dh"><b>' + (d.date ? (d.n > 0 ? 'Day ' + d.n + ' · ' : '') +
          e(new Date(d.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })) : 'Any day') + '</b><span class="meta">' +
          e([d.steps.length ? d.steps.length + ' step' + (d.steps.length === 1 ? '' : 's') : 'free day', dayKm ? D(dayKm) : '', Object.keys(daySpend).length ? x.moneyList(daySpend, true) : '', d.where].filter(Boolean).join(' · ')) + '</span>' + (d.flags && d.flags.length ? d.flags.map(function (f) { return '<span class="tb-flag">' + e(f) + '</span>'; }).join(' ') : '') + '</div>' +
          (steps.length ? '<ul>' + steps.map(function (s, k) { var head = grouped && (k === 0 || steps[k - 1].sub !== s.sub) ? '<li class="tb-subhead">' + (s.sub ? e(s.subIcon || '•') + ' ' + e(s.subLabel || s.sub) : 'Other') + '</li>' : '', icon = s.kind === 'journey' ? '<canvas class="mi" data-mode="' + e(s.mode || 'walk') + '" width="34" height="34" aria-hidden="true"></canvas>' : (s.category ? x.catOf(s.category).icon : KICON[s.kind] || '•');
            return head + '<li class="tb-step k-' + e(s.kind) + '" id="step-' + e(s.id) + '"><span class="ico" aria-hidden="true">' + icon + '</span><div><span class="title">' + e(s.title) + '</span>' +
              (s.rating ? ' <span class="stars" aria-label="' + s.rating + ' stars">' + '★'.repeat(s.rating) + '</span>' : '') + '<br><span class="meta">' +
              e([ampm(s.time), s.kind === 'journey' && s.mode ? x.modeOf(s.mode).label : s.subLabel ? (s.category ? x.catOf(s.category).one + ', ' : '') + s.subLabel + (s.subGuessed ? ' (auto)' : '') : (s.category ? x.catOf(s.category).one : s.kind), s.place && s.kind !== 'journey' ? s.place : '', s.detail, s.km ? D(s.km) : '',
                s.cost && s.cost.amount ? x.money(s.cost.amount, s.cost.currency || t.currency, s.date || true) + (s.cost.tax || s.cost.tip || s.cost.fees ? ' (incl. ' + [s.cost.tax ? 'tax ' + x.money(s.cost.tax, s.cost.currency) : '', s.cost.tip ? 'tip ' + x.money(s.cost.tip, s.cost.currency) : '', s.cost.fees ? 'fees ' + x.money(s.cost.fees, s.cost.currency) : ''].filter(Boolean).join(', ') + ')' : '') : ''].filter(Boolean).join(' · ')) + '</span>' +
              (s.budgetShare ? '<span class="tb-share" title="Share of the trip budget"><i style="width:' + Math.min(100, s.budgetShare * 100).toFixed(1) + '%"></i></span>' : '') +
              ((s.flags || []).length ? '<br>' + s.flags.map(function (f) { return '<span class="tb-flag">' + e(f) + '</span>'; }).join(' ') : '') +
              (s.notes ? '<br><span class="meta">' + e(s.notes) + '</span>' : '') +
              (app && s.role ? '<br><span class="tb-role">Travel team: ' + e(s.role) + '</span>' : '') + '</div>' +
              (s.ref && s.ref.list === 'legs' ? '<span class="acts"><a class="btn small ghost" href="#journey/' + encodeURIComponent(s.ref.id) + '">Page</a><button class="btn small ghost" data-play="' + e(s.ref.id) + '">Show on map</button></span>' : '') + '</li>'; }).join('') + '</ul>' : '') + '</li>'; }).join('') + '</ol>' +
      (b.source === 'log' ? '' : '<p class="small">Steps from the trip planner.</p>');
    root.innerHTML = html;
    if (TA.drawIcons) TA.drawIcons(root);
  }

  // ---- sharing: a card, a caption and the itinerary as text --------------------------------------------------------
  function tag(s) { return '#' + String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, ''); }
  function caption(b) { var x = L(), m = metrics(b), t = b.trip;
    var bits = [m.days + ' days', m.places + ' places', m.km ? x.dist(m.km) + ' ' + Object.keys(m.modes).map(function (k) { return x.modeOf(k).icon; }).join('') : '', m.activities + m.food ? (m.activities + m.food) + ' things done' : ''].filter(Boolean);
    var tags = [t.destination].concat(m.placeNames.slice(0, 3)).filter(Boolean).map(tag).filter(function (v, i, a) { return v.length > 1 && a.indexOf(v) === i; }).concat(['#travel', '#travelstats', '#TravelerAi']);
    return t.name + ': ' + bits.join(' · ') + (m.top.length ? '\nTop picks: ' + m.top.map(function (s) { return s.title + ' ' + '★'.repeat(s.rating); }).join(', ') : '') + '\n' + tags.join(' '); }
  function itinerary(b) { var x = L(), t = b.trip;
    return [t.name + (t.start ? ' (' + x.fmtDate(t.start) + (t.end ? ' to ' + x.fmtDate(t.end) : '') + ')' : '')].concat(b.days.map(function (d) {
      return '\n' + (d.date ? (d.n > 0 ? 'Day ' + d.n + ', ' : '') + x.fmtDate(d.date) : 'Any day') + (d.steps.length ? '' : ': free day') + d.steps.map(function (s) {
        return '\n- ' + [ampm(s.time), s.title, s.kind !== 'journey' ? s.place : '', s.detail].filter(Boolean).join(' · '); }).join(''); })).join('\n'); }
  function copy(text, done) { var note = document.getElementById('tb-note');
    var ok = function () { if (note) note.textContent = done; }, bad = function () { if (note) note.textContent = 'Copying was blocked here; select the text below instead.'; var p = document.createElement('pre'); p.className = 'tb-copy'; p.textContent = text; root.appendChild(p); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(ok, bad); else bad(); }
  function card(b) {
    var x = L(), m = metrics(b), t = b.trip, W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; var g = c.getContext('2d');
    var bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#0b3d91'); bg.addColorStop(1, '#a0308f'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,.08)'; for (var i = 0; i < 9; i++) { g.beginPath(); g.arc(W * 0.85, H * 0.12, 120 + i * 70, 0, Math.PI * 2); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.07)'; g.stroke(); }
    var fit = function (txt, size, max, weight) { g.font = (weight || '700') + ' ' + size + 'px Fraunces, Georgia, serif'; while (g.measureText(txt).width > max && size > 28) { size -= 4; g.font = (weight || '700') + ' ' + size + 'px Fraunces, Georgia, serif'; } return size; };
    g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
    var s = fit(t.name, 84, W - 160); g.fillText(t.name, 80, 190);
    g.font = '600 34px Nunito, Segoe UI, sans-serif'; g.fillStyle = 'rgba(255,255,255,.85)';
    g.fillText([x.tripRoute(t).join(' → '), t.start ? x.fmtDate(t.start) + (t.end ? ' – ' + x.fmtDate(t.end) : '') : ''].filter(Boolean).join('  ·  '), 80, 190 + s * 0.7);
    var stats = [[m.days, 'days'], [m.places, 'places'], [Math.round(x.inUnit(m.km)).toLocaleString(), x.unit()], [m.activities + m.food, 'things done'], [x.money(m.mainSpend, m.currency), Object.keys(m.other).length ? 'spent (+ other currencies)' : 'spent'], [m.rating ? m.rating.toFixed(1) + '★' : Object.keys(m.modes).map(function (k) { return x.modeOf(k).icon; }).join(' ') || '–', m.rating ? 'avg rating' : 'travelled by']];
    stats.forEach(function (v, k) { var cx = 80 + (k % 2) * 470, cy = 380 + Math.floor(k / 2) * 230;
      g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); if (g.roundRect) g.roundRect(cx, cy, 440, 200, 28); else g.rect(cx, cy, 440, 200); g.fill();
      g.fillStyle = '#fff'; fit(String(v[0]), 84, 380); g.fillText(String(v[0]), cx + 32, cy + 110);
      g.font = '700 30px Nunito, Segoe UI, sans-serif'; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillText(v[1].toUpperCase(), cx + 34, cy + 160); });
    g.fillStyle = '#fff'; g.font = '700 34px Nunito, Segoe UI, sans-serif'; var y = 1110;
    if (m.top.length) { g.fillText('Top picks', 80, y); g.font = '600 32px Nunito, Segoe UI, sans-serif';
      m.top.slice(0, 2).forEach(function (p, k) { var txt = p.title + '  ' + '★'.repeat(p.rating); while (g.measureText(txt).width > W - 160) txt = txt.slice(0, -4) + '…'; g.fillText(txt, 80, y + 50 + k * 46); }); }
    g.font = '800 30px Nunito, Segoe UI, sans-serif'; g.fillStyle = 'rgba(255,255,255,.9)'; g.fillText('Traveler Ai', 80, H - 60);
    var name = 'traveler-ai-' + tag(t.name).slice(1).toLowerCase().slice(0, 40) + '.png';
    c.toBlob(function (blob) { if (!blob) return; var a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 4000); var note = document.getElementById('tb-note'); if (note) note.textContent = 'Share card saved as ' + name + ' (1080 × 1350, made on this device).'; }, 'image/png');
    return c;
  }

  // ---- wiring: the page by address, a Trip breakdown button on every trip ----------------------------------------
  function route() { var h = location.hash.match(/^#trip\/([^/]+)/); if (h) { kindFilter = 'all'; subFilter = ''; show(decodeURIComponent(h[1])); } }
  window.addEventListener('hashchange', route);
  root.addEventListener('click', function (ev) { var bt = ev.target.closest('button'); if (!bt || !cur) return;
    if (bt.dataset.kind) { kindFilter = bt.dataset.kind; show(cur.trip.id); }
    if (bt.dataset.sub) { subFilter = subFilter === bt.dataset.sub ? '' : bt.dataset.sub; show(cur.trip.id); }
    else if (bt.id === 'tb-card') card(cur);
    else if (bt.id === 'tb-caption') copy(caption(cur), 'Caption copied.');
    else if (bt.id === 'tb-text') copy(itinerary(cur), 'Itinerary copied.');
    else if (bt.id === 'tb-map') { location.hash = '#map'; if (TA.showMap) TA.showMap(cur.trip.id); }
    else if (bt.id === 'tb-edit') { var x = L(); if (x.openTrip) x.openTrip(cur.trip.id); location.hash = '#app'; }
    else if (bt.dataset.play) { location.hash = '#map'; if (TA.playLeg) TA.playLeg(bt.dataset.play); } });
  // a "Trip breakdown" link on each open trip, and the page follows each change to the log
  var det = document.getElementById('trip-detail');
  function addLink() { if (!det || det.hidden) return; var acts = det.querySelector('.detail-head .acts'), b = det.querySelector('#map-this-trip');
    if (!acts || acts.querySelector('.tb-open') || !b) return; var id = L().openTripId && L().openTripId(); if (!id) return;
    var a = document.createElement('a'); a.className = 'btn small tb-open'; a.href = '#trip/' + encodeURIComponent(id); a.textContent = 'Trip breakdown'; acts.insertBefore(a, acts.firstChild); }
  if (det && window.MutationObserver) new MutationObserver(addLink).observe(det, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  var prev = TA.onRender; TA.onRender = function () { if (prev) prev(); addLink(); if (cur && /^#trip\//.test(location.hash)) show(cur.trip.id); };
  TA.breakdown = { of: breakdown, metrics: metrics, caption: caption, itinerary: itinerary, card: card };   // the Windows app and the TA-ALG-12 log use these
  route();
})();
