(function () {
  'use strict';
  var KEY = 'traveler-ai.v1';
  var MODES = [
    { id: 'flight', label: 'Flight', icon: '✈', pack: ['Passport or ID', 'Boarding pass', 'Liquids bag (100 ml rule)', 'Chargers and a power bank', 'Layer for the cabin'] },
    { id: 'train', label: 'Train', icon: '🚆', pack: ['Ticket or pass on your phone', 'Seat reservation', 'Snacks and water', 'Headphones'] },
    { id: 'boat', label: 'Boat', icon: '⛴', pack: ['Ticket and ID', 'Motion sickness remedy', 'Windproof layer', 'Sunscreen and sunglasses'] },
    { id: 'bicycle', label: 'Bicycle', icon: '🚲', pack: ['Helmet', 'Lights front and back', 'Lock', 'Spare tube and pump', 'Water bottle'] },
    { id: 'car', label: 'Car', icon: '🚗', pack: ['Driving licence', 'Insurance and rental papers', 'Offline map', 'Phone mount and charger', 'Toll and parking money'] },
    { id: 'walk', label: 'Walking', icon: '🚶', pack: ['Comfortable shoes', 'Water', 'Rain layer', 'Offline map', 'Sunscreen'] }
  ];
  var CATS = [
    { id: 'hotel', label: 'Hotels', one: 'Hotel', icon: '🏨' },
    { id: 'transport', label: 'Transportation', one: 'Transportation', icon: '🚕' },
    { id: 'activity', label: 'Activities', one: 'Activity', icon: '🎟' },
    { id: 'daytrip', label: 'Day trips', one: 'Day trip', icon: '🧭' },
    { id: 'restaurant', label: 'Restaurants', one: 'Restaurant', icon: '🍽' },
    { id: 'food', label: 'Food', one: 'Food', icon: '🥐' },
    { id: 'drink', label: 'Drinks', one: 'Drink', icon: '☕' },
    { id: 'bar', label: 'Bars', one: 'Bar', icon: '🍸' },
    { id: 'landmark', label: 'Landmarks', one: 'Landmark', icon: '🏛' },
    { id: 'expense', label: 'Other expenses', one: 'Expense', icon: '🧾' }
  ];
  var modeOf = function (id) { return MODES.filter(function (m) { return m.id === id; })[0] || MODES[0]; };
  var catOf = function (id) { return CATS.filter(function (c) { return c.id === id; })[0] || CATS[CATS.length - 1]; };
  var SUB_CATS = ['activity', 'daytrip', 'restaurant', 'food', 'drink', 'bar', 'landmark', 'expense'];
  var SUBS_DEFAULT = '🍳 Breakfast\n🥪 Lunch\n🍝 Dinner\n🍹 Drinks\n🪩 Clubbing\n✨ Misc';
  var SUB_HINTS = [['clubbing', /night ?club|\bclub\b|disco|\brave\b|dance hall/], ['breakfast', /breakfast|brunch|bakery|boulangerie|croissant|past[eé]is|\bnata\b|caf[eé]\b|coffee|espresso|pancake|bagel/],
    ['lunch', /\blunch|\bdeli\b|sandwich|bento/], ['dinner', /dinner|supper|steakhouse|tasting menu|trattoria|izakaya/], ['drinks', /\bbars?\b|\bpub\b|wine|beer|cocktail|brewery|tavern|speakeasy|sake/]];
  function subs() { var raw = (db.settings.filter(function (s) { return s.id === 'subs'; })[0] || {}).value || SUBS_DEFAULT, seen = {}, out = [];
    raw.split('\n').forEach(function (line) { line = line.trim().slice(0, 40); if (!line) return; var m = line.match(/^(\S+)\s+(.+)$/), emo = m && !/[\w]/.test(m[1]);
      var label = emo ? m[2] : line, id = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sub' + out.length;
      if (!seen[id] && out.length < 24) { seen[id] = 1; out.push({ id: id, label: label, icon: emo ? m[1] : '•' }); } });
    if (!seen.misc) out.push({ id: 'misc', label: 'Misc', icon: '✨' }); return out; }
  function subOf(i, list) { if (SUB_CATS.indexOf(i.category) < 0) return null; list = list || subs();
    var by = function (id) { return list.filter(function (s) { return s.id === id; })[0]; }, own = i.sub && by(i.sub);
    if (own) return { id: own.id, label: own.label, icon: own.icon, guessed: false };
    var s = (i.name + ' ' + (i.notes || '')).toLowerCase(), hr = parseInt(i.receiptTime || '', 10), g = SUB_HINTS[0][1].test(s) ? 'clubbing' : '';
    if (!g && !isNaN(hr) && /bar|drink/.test(i.category) && (hr < 5 || hr >= 23)) g = 'clubbing';
    if (!g && !isNaN(hr) && /restaurant|food/.test(i.category)) g = hr < 4 ? 'clubbing' : hr < 11 ? 'breakfast' : hr < 16 ? 'lunch' : 'dinner';
    if (!g) SUB_HINTS.some(function (h) { return h[1].test(s) && (g = h[0]); });
    if (!g) g = i.category === 'restaurant' ? 'dinner' : /drink|bar/.test(i.category) ? 'drinks' : 'misc';
    var hit = by(g) || by('misc'); return { id: hit.id, label: hit.label, icon: hit.icon, guessed: true }; }
  function subsDialog() { var cur = (db.settings.filter(function (s) { return s.id === 'subs'; })[0] || {}).value || SUBS_DEFAULT;
    openDialog('Your sub-categories', '<p class="small">One a line, an emoji first if you like (up to 24). They head the activities, food and nights out in each trip log, and Rova, the receipt agent, the budget and Insights use them. Misc always stays for anything else. Empty it to go back to the starting list.</p>' +
      field('subs', 'Sub-categories', 'textarea', cur),
      function (d) { var v = d.subs.split('\n').map(function (l) { return l.trim().slice(0, 40); }).filter(Boolean).slice(0, 24).join('\n'), r = db.settings.filter(function (s) { return s.id === 'subs'; })[0];
        if (!v || v === SUBS_DEFAULT) { if (r) db.settings.splice(db.settings.indexOf(r), 1); } else if (r) r.value = v; else db.settings.push({ id: 'subs', value: v }); }); }
  function addSub(map, i, list) { var s = subOf(i, list); if (s) { map[s.id] = map[s.id] || {}; addTo(map[s.id], i.currency, num(i.cost), i.date); } }
  function subTotals(map, list, trip) { return (list || subs()).filter(function (s) { return map[s.id]; }).map(function (s) { return '<span>' + esc(s.icon) + ' ' + esc(s.label) + ' <b>' + esc(moneyList(map[s.id], trip)) + '</b></span>'; }).join(''); }

  var EXTRA = ['reminders', 'checks', 'settings', 'wishes', 'settles', 'mapUse', 'dishes', 'archive'];
  function blank() { return { version: 1, trips: [], legs: [], items: [], reminders: [], checks: [], settings: [], wishes: [], settles: [] }; }
  function valid(d) { return d && typeof d === 'object' && Array.isArray(d.trips) && Array.isArray(d.legs) && Array.isArray(d.items); }
  function norm(d) { EXTRA.forEach(function (k) { if (!Array.isArray(d[k])) d[k] = []; }); return d; }
  var PKINDS = [{ id: 'personal', label: 'Personal', icon: '🏠' }, { id: 'professional', label: 'Professional', icon: '💼' }];
  function pKind(k) { return k === 'professional' ? 'professional' : 'personal'; }
  var PKEY = 'traveler-ai-profiles', PID = /^[a-z0-9][a-z0-9-]{0,39}$/;
  var prof = (function () { try { var x = JSON.parse(localStorage.getItem(PKEY)); if (x && Array.isArray(x.profiles) && x.profiles.some(function (p) { return p.id === 'me'; })) {
    if (!x.profiles.some(function (p) { return p.id === x.active; })) x.active = 'me'; return x; } } catch (e) { }
    return { version: 1, active: 'me', profiles: [{ id: 'me', name: 'My travels', emoji: '🧭', homeCity: '', created: '' }] }; })();
  function logKey(id) { return id === 'me' ? KEY : KEY + ':' + id; }
  function loadLog(id) { try { var d = JSON.parse(localStorage.getItem(logKey(id))); return valid(d) ? norm(d) : blank(); } catch (e) { return blank(); } }
  var DEMO = typeof window.TA_DEMO === 'function';
  var db = DEMO ? norm(window.TA_DEMO()) : loadLog(prof.active);
  var CREDITED = ['trips', 'legs', 'items', 'reminders', 'checks', 'wishes', 'settles'], seenRec = {};
  function recKey(r) { var c = {}; Object.keys(r).forEach(function (k) { if (k !== 'updated') c[k] = r[k]; }); return JSON.stringify(c); }
  function remember() { seenRec = {}; CREDITED.forEach(function (k) { (db[k] || []).forEach(function (r) { seenRec[k + ':' + r.id] = recKey(r); }); }); }
  function credit() { var now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), p = prof.profiles.filter(function (q) { return q.id === prof.active; })[0] || {};
    CREDITED.forEach(function (k) { (db[k] || []).forEach(function (r) { var key = k + ':' + r.id;
      if (!r.created) { r.created = r.updated = now; if (!r.by) { r.by = prof.active; r.byName = p.name || ''; } }
      else if (seenRec[key] != null && seenRec[key] !== recKey(r)) r.updated = now;
      seenRec[key] = recKey(r); }); }); }
  remember();
  var storageOk = true;
  var hook = DEMO ? null : (window.TA_HOOK || null);
  function save() { if (DEMO) return; credit(); try { localStorage.setItem(logKey(prof.active), JSON.stringify(db)); storageOk = true; } catch (e) { storageOk = false; }
    $('#saved-note').textContent = hook ? hook.note(storageOk) : (storageOk ? 'Saved on this device only.' : 'Could not save in this browser (private mode or storage full): export a copy.');
    if (hook) { try { hook.saved(db); } catch (e) { } } }
  function tripSnap(t) { var c = {}; Object.keys(t).forEach(function (k) { if (k !== 'saved' && k !== 'updated') c[k] = t[k]; });
    return { trip: c, legs: db.legs.filter(function (l) { return l.tripId === t.id; }), items: db.items.filter(function (i) { return i.tripId === t.id; }) }; }
  function tripHash(t) { var s = JSON.stringify(tripSnap(t)), h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function saveTrip(t, auto) { if (DEMO) return;
    var now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), pp = prof.profiles.filter(function (q) { return q.id === prof.active; })[0] || {};
    t.saved = { v: ((t.saved && t.saved.v) || 0) + 1, at: now, by: prof.active, byName: pp.name || '', auto: !!auto, h: tripHash(t) }; save(); render();
    if (hook && hook.event) { try { hook.event('trip_saved', { trip: t.id, version: t.saved.v }); } catch (e) { } }
    try { window.dispatchEvent(new CustomEvent('ta:trip-saved', { detail: { event: 'trip_saved', profile: prof.active, tripId: t.id, version: t.saved.v, auto: !!auto, at: now, snapshot: JSON.parse(JSON.stringify(tripSnap(t))) } })); } catch (e) { } }
  function autoSave() { if (DEMO || sampleDb) return; autoFinal(); db.trips.forEach(function (t) { if (!t.saved || t.saved.h !== tripHash(t)) saveTrip(t, true); }); }
  function isFinal(t) { return tripStatus(t) !== 'upcoming'; }
  function finalize(t, auto) { if (DEMO || sampleDb) return;
    var pp = prof.profiles.filter(function (q) { return q.id === prof.active; })[0] || {};
    t.finalized = { at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), by: prof.active, byName: pp.name || '', auto: !!auto }; saveTrip(t, !!auto); }
  function autoFinal() { if (DEMO || sampleDb) return; db.trips.forEach(function (t) { if (!(t.finalized && t.finalized.at) && tripStatus(t) === 'current') finalize(t, true); }); }
  if (typeof setTimeout === 'function') setTimeout(autoFinal, 1500);
  function finalNote(t) { if (!(t.finalized && t.finalized.at)) return ''; var d = String(t.finalized.at).slice(0, 10);
    return '<p class="small trip-final">' + (t.finalized.auto ? 'Finalized when the trip started' : 'Finalized ' + esc(fmtDate(d)) + (t.finalized.byName ? ' by ' + esc(t.finalized.byName) : '')) + '</p>'; }
  if (typeof setInterval === 'function') setInterval(autoSave, 5 * 60 * 1000);
  function savedNote(t) { if (!t.saved || !t.saved.v) return ''; var d = new Date(t.saved.at), today = new Date().toDateString() === d.toDateString();
    return '<p class="small trip-saved" title="Version ' + t.saved.v + (t.saved.byName ? ', by ' + esc(t.saved.byName) : '') + '">Saved ' + (isNaN(d) ? '' : today ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : esc(fmtDate(String(t.saved.at).slice(0, 10)))) + ' · version ' + t.saved.v + '</p>'; }
  window.TravelerAi = { replace: function (d) { if (DEMO || !valid(d)) return false; db = norm(d); remember(); if (openTrip && !db.trips.some(function (t) { return t.id === openTrip; })) openTrip = null;
    try { localStorage.setItem(logKey(prof.active), JSON.stringify(db)); } catch (e) { } render(); return true; },
    note: function (text) { $('#saved-note').textContent = text; },
    units: { get: function () { return unit(); }, set: function (u) { return setUnit(u); }, fmt: function (k) { return dist(k); } },
    view: function () { return { db: sampleDb || db, modeOf: modeOf, place: place, estimate: estimate, legWhen: legWhen, fmtDate: fmtDate, totals: mapTotals }; },
    tab: function (id) { var b = document.getElementById(id); if (b) selectTab(b); },
    hooks: [], tripHooks: [], rovaHooks: [], locale: function () { return { country: locale.country(), currency: locale.currency() }; },
    ext: function () { return { db: db, save: save, render: render, uid: uid, esc: esc, today: today, fmtDate: fmtDate, daysBetween: daysBetween,
      num: num, money: money, moneyList: moneyList, addTo: addTo, km: km, dist: dist, unit: unit, inUnit: inUnit, fromUnit: fromUnit, unitWord: unitWord, tripRoute: tripRoute, tripStatus: tripStatus, legWhen: legWhen, tripCosts: tripCosts, totals: totals,
      MODES: MODES, CATS: CATS, modeOf: modeOf, catOf: catOf, place: place, estimate: estimate, haversine: haversine, STATUS: STATUS, isNew: isNew, newTag: newTag,
      openDialog: openDialog, archiveDialog: archiveDialog, archive: function (list, obj) { var i = db[list] ? db[list].indexOf(obj) : -1; if (i < 0) return false; db[list].splice(i, 1); stash(db, list, obj); return true; }, field: field, opts: opts, phase: phase, subs: subs, subOf: subOf, SUB_CATS: SUB_CATS, subsDialog: subsDialog, formData: formData, download: download, say: say, answer: function (q) { return answer(String(q || '').slice(0, 300)); }, openTripId: function () { return openTrip; },
      editLeg: function (id) { var l = find('legs', id); if (l) legDialog(l, null); },
      openTrip: function (id) { openTrip = id; catFilter = 'all'; var b = document.getElementById('tab-trips'); if (b) selectTab(b); renderTrips(); } }; } };
  var sampleDb = null;
  window.TravelerAi.sample = function (on) { if (DEMO || !!on === !!sampleDb || (on && !window.TravelerAiSample)) return false; sampleDb = on ? norm(window.TravelerAiSample()) : null; render(); return true; };
  window.TravelerAi.sampling = function () { return !!sampleDb; };
  window.TravelerAi.autoSave = autoSave;
  var NEW_DAYS = 7;
  function isNew(r) { var c = String(r && r.created || '').slice(0, 10); if (!/^\d{4}-\d\d-\d\d$/.test(c)) return false; var age = daysBetween(c, today()); return age >= -1 && age < NEW_DAYS; }
  function newTag(r) { return isNew(r) ? ' <span class="pill new" title="Added in the last ' + NEW_DAYS + ' days">New</span>' : ''; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  function $(s, el) { return (el || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function fmtDate(s) { if (!s) return ''; var d = new Date(s + 'T12:00:00'); return isNaN(d) ? s : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); }
  function daysBetween(a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5); }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function money(n, cur, when) { cur = (cur || 'USD').toUpperCase(); var s;
    try { s = new Intl.NumberFormat(cur === 'USD' ? 'en-US' : undefined, { style: 'currency', currency: cur, maximumFractionDigits: 2 }).format(n); } catch (e) { s = n.toFixed(2) + ' ' + cur; }
    var F = window.TravelerAiFx; return when == null || when === false || cur === shownCur() || !n || !F ? s : s + ' (' + F.label(n, cur, when === true ? '' : when) + ')'; }
  function shownCur() { var F = window.TravelerAiFx; return F && F.cur ? F.cur() : 'USD'; }
  var UKEY = 'ta.units', KM_MI = 0.621371;
  function unit() { try { return localStorage.getItem(UKEY) === 'km' ? 'km' : 'mi'; } catch (e) { return 'mi'; } }
  function inUnit(k) { return unit() === 'km' ? +k || 0 : (+k || 0) * KM_MI; }
  function fromUnit(v) { return unit() === 'km' ? +v || 0 : (+v || 0) / KM_MI; }
  function dist(k) { return Math.round(inUnit(k)).toLocaleString() + ' ' + unit(); }
  function unitWord() { return unit() === 'km' ? 'kilometres' : 'miles'; }
  function setUnit(u) { u = u === 'km' ? 'km' : 'mi'; if (u === unit()) return u;
    try { if (u === 'mi') localStorage.removeItem(UKEY); else localStorage.setItem(UKEY, u); } catch (e) { }
    render(); return u; }
  if (window.addEventListener) { window.addEventListener('ta:units', function (e) { setUnit(e.detail && e.detail.units); });
    window.addEventListener('storage', function (e) { if (e.key === UKEY) render(); }); }
  function km(n) { return dist(n); }
  function tripStatus(t) { var d = today(); if (t.start && t.start > d) return 'upcoming'; if (t.end && t.end < d) return 'past'; if (!t.start && !t.end) return 'upcoming'; return 'current'; }
  function phase(date, tripId) { if (date) return phaseOf(String(date).slice(0, 10));
    var t = tripId && db.trips.filter(function (x) { return x.id === tripId; })[0]; return t && tripStatus(t) !== 'past' ? 'future' : 'past'; }
  function phaseOf(date) { return (date || '') >= today() ? 'future' : 'past'; }
  function legWhen(l) { return phaseOf(l.depart); }
  var PHASE = { future: { pill: 'Upcoming', head: 'will set reminders', grabs: 'Planned on the map in light blue · cost kept as booked · a check-in reminder before it leaves' },
    past: { pill: 'Past', head: 'actual cost, rate it', grabs: 'Travelled on the map in dark blue · cost kept as what it actually cost · rate it' } };
  function phaseHead(date, id) { var ph = date ? phaseOf(date) : '', P = PHASE[ph];
    return '<div class="phase-head ' + ph + '"' + (id ? ' id="' + id + '"' : '') + ' role="status">' + (P ? '<b>' + P.pill + ' · ' + P.head + '</b><span>' + P.grabs + '</span>' : '<b>Give the date</b><span>Upcoming or done is worked out from it.</span>') + '</div>'; }
  function addDays(d, n) { var t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() + n); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); }
  var RATE = [{ id: '', label: 'Not rated' }, { id: '5', label: '★★★★★' }, { id: '4', label: '★★★★' }, { id: '3', label: '★★★' }, { id: '2', label: '★★' }, { id: '1', label: '★' }];
  var REMIND = [{ id: '1', label: 'The day before' }, { id: '3', label: '3 days before' }, { id: '0', label: 'No reminder' }];
  function applyPhase(l, opt) {
    var ph = phaseOf(l.depart), title = l.from + ' → ' + l.to;
    if (l.cost) l.costKind = ph === 'future' ? 'booked' : 'actual'; else delete l.costKind;
    if (ph === 'future') delete l.rating; else if (!/^[1-5]$/.test(l.rating || '')) delete l.rating;
    if (!Array.isArray(db.reminders)) db.reminders = [];
    db.reminders = db.reminders.filter(function (r) { return r.legId !== l.id || r.done; });
    if (ph === 'future') {
      var before = +(opt.remind == null ? 1 : opt.remind);
      if (before > 0) { var on = addDays(l.depart, -before); if (on >= today()) db.reminders.push({ id: uid(), kind: 'checkin', title: 'Check in: ' + title + (l.ref ? ' (' + l.ref + ')' : ''), date: on, tripId: l.tripId || '', legId: l.id, notes: '', done: false }); }
      if (opt.cancelBy && opt.cancelBy >= today()) db.reminders.push({ id: uid(), kind: 'cancel', title: 'Free cancellation ends: ' + title, date: opt.cancelBy, tripId: l.tripId || '', legId: l.id, notes: '', done: false });
    }
    return ph;
  }
  var STATUS = { upcoming: 'Upcoming', current: 'On now', past: 'Past' };

  var CITY = {}; (window.TA_CITIES || []).forEach(function (c) { CITY[c[0].toLowerCase()] = c; });
  var AIR = window.TA_AIRPORTS || {}, ALIAS = window.TA_ALIASES || {};
  function plain(n) { var s = String(n || '').trim().toLowerCase(); try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { } return s; }
  function place(n) { var s = String(n || '').trim(); if (!s) return null;
    return CITY[s.toLowerCase()] || CITY[plain(s)] || (ALIAS[plain(s)] && CITY[ALIAS[plain(s)].toLowerCase()]) || (/^[A-Z]{3}$/.test(s) && AIR[s] && CITY[AIR[s].toLowerCase()]) || null; }
  function haversine(a, b) { var R = 6371, r = Math.PI / 180, dLa = (b[1] - a[1]) * r, dLo = (b[2] - a[2]) * r;
    var h = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
    return 2 * R * Math.asin(Math.sqrt(h)); }
  function estimate(from, to) { var a = place(from), b = place(to); return a && b ? Math.round(haversine(a, b)) : null; }

  function addTo(map, cur, n, date) { if (!n) return; cur = (cur || 'USD').toUpperCase(); map[cur] = (map[cur] || 0) + n;
    if (!('_usd' in map)) Object.defineProperties(map, { _usd: { value: 0, writable: true }, _wait: { value: {}, writable: true } });
    var F = window.TravelerAiFx, v = cur === shownCur() ? n : F ? F.usd(n, cur, date) : null; if (v == null) map._wait[cur] = (map._wait[cur] || 0) + n; else map._usd += v; }
  function moneyList(map, trip) { var to = shownCur(); map = map || {}; var ks = Object.keys(map); if (!ks.length) return money(0, to);
    if (!('_usd' in map)) { var m = {}; ks.forEach(function (k) { addTo(m, k, map[k]); }); map = m; }
    var usd = money(Math.round(map._usd * 100) / 100, to), wait = Object.keys(map._wait), own = ks.map(function (k) { return money(map[k], k); }).join(' + ');
    if (trip) return ks.length === 1 && ks[0] === to ? own : own + ' (' + (wait.length ? (map._usd ? usd + ' + ' : '') + to + ' pending' : usd) + ')';
    return wait.length ? (map._usd ? usd + ' + ' : '') + wait.map(function (k) { return money(map._wait[k], k); }).join(' + ') + ' (' + to + ' pending)' : usd; }
  function tripCosts(tid) { var by = {}, all = {}, sb = {}, L = subs();
    db.items.filter(function (i) { return i.tripId === tid && i.plan !== 'idea' && !i.archived; }).forEach(function (i) { addSub(sb, i, L); by[i.category] = by[i.category] || {}; addTo(by[i.category], i.currency, num(i.cost), i.date); addTo(all, i.currency, num(i.cost), i.date); });
    db.legs.filter(function (l) { return l.tripId === tid; }).forEach(function (l) { by.transport = by.transport || {}; addTo(by.transport, l.currency, num(l.cost), l.depart); addTo(all, l.currency, num(l.cost), l.depart); });
    return { by: by, all: all, subs: sb }; }

  var dlg = $('#dlg'), onOk = null;
  function field(name, label, type, value, extra) { extra = extra || '';
    if (type === 'select') return '<label class="field">' + esc(label) + '<select name="' + name + '">' + value + '</select></label>';
    if (type === 'textarea') return '<label class="field">' + esc(label) + '<textarea name="' + name + '">' + esc(value) + '</textarea></label>';
    return '<label class="field">' + esc(label) + '<input name="' + name + '" type="' + type + '" value="' + esc(value) + '" ' + extra + '></label>'; }
  function opts(list, cur, labelKey) { return list.map(function (o) { return '<option value="' + esc(o.id) + '"' + (o.id === cur ? ' selected' : '') + '>' + esc((o.icon ? o.icon + ' ' : '') + o[labelKey || 'label']) + '</option>'; }).join(''); }
  function openDialog(title, body, ok) { $('#dlg-title').textContent = title; $('#dlg-body').innerHTML = body; $('#dlg-err').textContent = ''; onOk = ok; $('#dlg-del').hidden = true; delTrip = null;
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); var f = $('#dlg-body input, #dlg-body select'); if (f) f.focus(); }
  function formData() { var o = {}; Array.prototype.forEach.call($('#dlg-form').elements, function (el) { if (el.name) o[el.name] = el.value.trim(); }); return o; }
  $('#dlg-form').addEventListener('submit', function (e) {
    if (e.submitter && e.submitter.value === 'cancel') return;
    var err = onOk ? onOk(formData()) : null; if (err) { e.preventDefault(); $('#dlg-err').textContent = err; return; }
    save(); render(); });
  dlg.addEventListener('close', function () { onOk = null; });
  // Logan 2026-12-11 09:38Z: "add button to delete trip". Nothing is ever deleted: the trip moves to Archived (Profile) and Restore brings it back with its journeys and plans, which keep their link to it.
  var delTrip = null;
  $('#dlg-del').addEventListener('click', function () { var t = delTrip; if (!t || db.trips.indexOf(t) < 0) return;
    if (!confirm('Delete "' + (t.name || 'this trip') + '"? It moves to Archived on your profile, where Restore brings it back.')) return;
    db.trips.splice(db.trips.indexOf(t), 1); stash(db, 'trips', t); if (openTrip === t.id) openTrip = null; delTrip = null; onOk = null; save(); render(); dlg.close(); });

  var MAX_DEST = 50, MAX_INVITES = 50, EMAIL = /^[^\s@<>()"',;]{1,64}@[^\s@<>()"',;]+\.[a-z]{2,}$/i;
  function tripRoute(t) { return [t.origin || ''].concat(t.stops || [], t.destination ? [t.destination] : []).filter(Boolean); }
  function homeCity() { var p = prof.profiles.filter(function (q) { return q.id === prof.active; })[0]; return (p && p.homeCity) || ''; }
  function stopRow(v) { return '<div class="stop-row"><span class="stop-grip" draggable="true" title="Drag to reorder" aria-hidden="true">⠿</span><input name="stop" type="text" list="cities" maxlength="80" aria-label="Transiting city" placeholder="A city on the way" value="' + esc(v) + '">' +
    '<button type="button" class="btn small ghost stop-mv" data-stop-mv="-1" aria-label="Move up" title="Move up">↑</button><button type="button" class="btn small ghost stop-mv" data-stop-mv="1" aria-label="Move down" title="Move down">↓</button>' +
    '<button type="button" class="btn small ghost" data-stop-del aria-label="Remove this location">×</button></div>'; }
  var INV = { waiting: ['Waiting to send', 'upcoming'], sending: ['Sending…', 'upcoming'], sent: ['Sent · not accepted yet', 'upcoming'], failed: ['Not sent', 'cancel'], joined: ['✓ Accepted', 'current'],
    expired: ['Expired · not accepted', 'cancel'], revoked: ['Withdrawn', 'cancel'] };
  function inviteRow(i) { var st = INV[i.status] || INV.waiting, TA = window.TravelerAi, out = !(TA.signedIn && TA.signedIn());
    return '<li data-email="' + esc(i.email || '@' + i.handle) + '"><span>' + (i.handle && !i.email ? esc(i.name ? i.name + ' · ' : '') + '@' + esc(i.handle) : esc(i.email)) + '</span> <span class="pill ' + st[1] + '"' + (i.error ? ' title="' + esc(i.error) + '"' : '') + '>' + st[0] + '</span>' +
      (i.status === 'failed' && i.link ? ' <button type="button" class="link" data-invite-copy>Copy invite link</button>' : '') +
      ((i.status === 'failed' && !i.link) || i.status === 'expired' ? ' <button type="button" class="link" data-invite-retry>' + (i.status === 'expired' ? 'Send again' : 'Try again') + '</button>' : '') +
      (i.status === 'waiting' && out && TA.account && i.email ? ' <button type="button" class="link" data-invite-signin>Sign in to send</button>' : '') +
      ' <button type="button" class="link" data-invite-del>Remove</button></li>'; }
  function profileName() {
    var TV = window.TravelerAi.traveler, me = null; try { me = TV && TV.me ? TV.me() : null; } catch (e) { me = null; }
    if (me && (me.name || me.handle)) return String(me.name || '@' + me.handle).slice(0, 40);
    var p = prof.profiles.filter(function (q) { return q.id === prof.active; })[0]; return p && p.name && p.name !== 'My travels' ? p.name : ''; }
  function sendInvite(t, inv, done) {
    var TA = window.TravelerAi;
    if (!TA.sendInvite || !(TA.signedIn && TA.signedIn())) { inv.status = 'waiting'; if (done) done(); return; }
    inv.status = 'sending'; delete inv.error; if (done) done();
    TA.sendInvite({ email: inv.email, tripId: t.id, trip: t.name || '', route: tripRoute(t), starts: t.start || '', ends: t.end || '', from: profileName() })
      .then(function (r) { if (r && r.id) inv.inviteId = String(r.id);
              if (r && r.sent === false) { inv.status = 'failed'; inv.error = String(r.message || 'The email could not be sent.').slice(0, 120); if (r.link) inv.link = String(r.link).slice(0, 300); }
              else { inv.status = 'sent'; inv.sent = today(); delete inv.link; } },
            function (e) { var m = String((e && e.message) || e); inv.status = /sign in/i.test(m) ? 'waiting' : 'failed'; inv.error = m.slice(0, 120); })
      .then(function () { if (done) done(); }); }
  function invitePill(i) { var st = INV[i.status === 'accepted' ? 'joined' : i.status] || INV.waiting; return '<span class="pill ' + st[1] + '"' + (i.error ? ' title="' + esc(i.error) + '"' : '') + '>' + st[0] + '</span>'; }
  function invitedList(t) { var G = window.TravelerAi.group, inv = G && G.joinedOrder ? G.joinedOrder(t.invites || []) : t.invites || [];
    return inv.slice(0, 6).map(function (i) { return '<li><span class="ti-who">' + esc(String(i.name || i.handle || i.email || '').replace(/^@/, '').slice(0, 60)) + '</span>' + invitePill(i) + '</li>'; }).join('') +
      (inv.length > 6 ? '<li><button type="button" class="link" id="invite-more">' + (inv.length - 6) + ' more</button></li>' : ''); }
  function invitedBox(t) { return '<div class="trip-invite"><span class="trip-acts"><button type="button" class="link small" data-receipts="' + esc(t.id) + '">Add a receipt or booking</button><button type="button" class="btn small" id="invite-trip">Invite</button></span><ul class="trip-invited" id="trip-invited">' + invitedList(t) + '</ul></div>'; }
  function invitedPaint(t) { var ul = $('#trip-invited'); if (ul && openTrip === t.id) ul.innerHTML = invitedList(t); }
  function inviteDialog(t) { if (!t) return; t.invites = t.invites || [];
    openDialog('Invite to ' + (t.name || 'the trip'), '<div class="field"><div class="invite-add"><input id="invite-email" type="email" maxlength="120" placeholder="friend@example.com" aria-label="Friend\'s email">' +
      '<button type="button" class="btn small" id="invite-send">Invite</button></div><ul class="invites" id="invites">' + t.invites.map(inviteRow).join('') + '</ul></div>',
      function () { if ($('#invite-email').value.trim()) { add(); return $('#dlg-err').textContent || null; } });
    function row(inv) { var li = $('#invites') && $('#invites').querySelector('li[data-email="' + inv.email.replace(/["\\]/g, '') + '"]'); if (li && t.invites.indexOf(inv) >= 0) li.outerHTML = inviteRow(inv); }
    function add() { var inp = $('#invite-email'), email = inp.value.trim().toLowerCase(), inv = t.invites.filter(function (i) { return i.email === email; })[0], TV = window.TravelerAi.traveler, sent = null;
      if (!EMAIL.test(email)) { $('#dlg-err').textContent = 'That email address does not look right.'; inp.focus(); return; }
      if (!inv && t.invites.length >= MAX_INVITES) { $('#dlg-err').textContent = 'A trip can have up to ' + MAX_INVITES + ' invites.'; return; }
      $('#dlg-err').textContent = ''; inp.value = '';
      if (!inv) { inv = { email: email, status: 'waiting', invited: today(), profile: '' }; t.invites.push(inv); $('#invites').insertAdjacentHTML('beforeend', inviteRow(inv)); }
      if (TV && TV.invite) { try { sent = TV.invite(t.id, email); } catch (e) { } } if (sent && sent.id) inv.profileInvite = String(sent.id);
      save(); sendInvite(t, inv, function () { row(inv); invitedPaint(t); if (inv.status !== 'sending') save(); }); }
    $('#invite-send').addEventListener('click', add);
    $('#invite-email').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    $('#invites').addEventListener('click', function (e) { var li = e.target.closest('li'), em = li && li.getAttribute('data-email'), inv = t.invites.filter(function (i) { return i.email === em; })[0];
      if (e.target.closest('[data-invite-signin]')) { if (window.TravelerAi.account) window.TravelerAi.account.signIn(); return; }
      if (!inv) return;
      if (e.target.closest('[data-invite-retry]')) { $('#invite-email').value = inv.email; add(); return; }
      if (e.target.closest('[data-invite-copy]') && inv.link) { var cb = navigator.clipboard; (cb ? cb.writeText(inv.link) : Promise.reject()).then(function () { e.target.textContent = 'Copied'; }, function () { window.prompt('Copy the invite link', inv.link); }); return; }
      if (e.target.closest('[data-invite-del]')) { t.invites = t.invites.filter(function (i) { return i !== inv; }); li.remove(); save(); invitedPaint(t); } }); }
  var sendingWaiting = false, invitesAsked = 0;
  function sendWaiting() {
    var TA = window.TravelerAi; if (sendingWaiting || DEMO || !TA.sendInvite || !(TA.signedIn && TA.signedIn())) return;
    var todo = []; db.trips.forEach(function (t) { (t.invites || []).forEach(function (i) { if (i.email && (i.status === 'waiting' || i.status === 'sending')) todo.push([t, i]); }); });
    if (!todo.length) return; sendingWaiting = true;
    (function next() { var o = todo.shift(); if (!o) { sendingWaiting = false; save(); return; } sendInvite(o[0], o[1], function () { if (o[1].status !== 'sending') next(); }); })(); }

  function tripDialog(t) { var isNew = !t; t = t || { id: uid(), name: '', origin: homeCity(), destination: '', stops: [], start: '', end: '', currency: locale.currency(), invites: [], notes: '' };
    var invites = (t.invites || []).map(function (i) { return Object.assign({}, i); });
    openDialog(isNew ? 'New trip' : 'Edit trip',
      field('name', 'Trip name', 'text', t.name, 'required maxlength="80" placeholder="e.g. Spring in Kyoto"') +
      field('origin', 'Start Location', 'text', t.origin || '', 'list="cities" maxlength="80" placeholder="Where the trip sets out from"') +
      '<div class="field" id="stops-field"' + ((t.stops || []).length ? '' : ' hidden') + '>Transiting cities<div id="stops">' + (t.stops || []).map(stopRow).join('') + '</div></div>' +
      field('destination', 'Destination', 'text', t.destination, 'list="cities" maxlength="80" placeholder="Last Stop"') +
      '<div class="loc-act"><span class="hint" id="stop-count"></span><button type="button" class="btn small ghost" id="add-stop">+ Location</button></div>' +
      '<div class="two">' + field('start', 'Starts', 'date', t.start) + field('end', 'Ends', 'date', t.end) + '</div>' +
      // Logan 2026-12-10 02:52Z: find a traveller by name or @handle, email anyone not on Traveler Ai; no note under it
      '<div class="field">Invite friends to the trip<div class="invite-add"><input id="invite-email" type="text" maxlength="120" placeholder="Name, @handle or email" aria-label="Friend\'s name, handle or email" autocomplete="off">' +
        '<button type="button" class="btn small" id="invite-send">Invite</button></div><ul class="invites invite-found" id="invite-found"></ul><ul class="invites" id="invites">' + invites.map(inviteRow).join('') + '</ul></div>' +
      field('notes', 'Notes', 'textarea', t.notes),
      function (d) { if (!d.name) return 'Give the trip a name.'; if (d.start && d.end && d.end < d.start) return 'The trip ends before it starts.';
        var stops = Array.prototype.map.call($('#dlg-body').querySelectorAll('input[name="stop"]'), function (el) { return el.value.trim().slice(0, 80); }).filter(Boolean);
        if (stops.length + (d.destination ? 1 : 0) > MAX_DEST) return 'A trip can have up to ' + MAX_DEST + ' destinations.';
        delete d.stop; d.stops = stops; d.invites = invites;
        if (isNew) { d.id = t.id; d.currency = t.currency; var early = find('trips', t.id); if (early) Object.assign(early, d); else db.trips.push(d); openTrip = d.id; } else Object.assign(t, d); });
    if (!isNew) { delTrip = t; $('#dlg-del').hidden = false; }
    if (!isNew) { delTrip = t; $('#dlg-del').hidden = false; }
    var box = $('#stops'), count = $('#stop-count');
    function recount() { var n = box.children.length + 1; $('#stops-field').hidden = n < 2; $('#add-stop').disabled = n >= MAX_DEST; count.textContent = n > 1 ? n + ' of ' + MAX_DEST + ' destinations' : ''; }
    $('#add-stop').addEventListener('click', function () { if (box.children.length + 1 >= MAX_DEST) return; box.insertAdjacentHTML('beforeend', stopRow('')); recount(); box.lastChild.querySelector('input').focus(); });
    box.addEventListener('click', function (e) { var b = e.target.closest('[data-stop-del]'); if (b) { b.parentNode.remove(); recount(); }
      var mv = e.target.closest('[data-stop-mv]'); if (mv) { moveStop(mv.parentNode, +mv.dataset.stopMv); mv.focus(); } });
    function moveStop(row, by) { var to = by < 0 ? row.previousElementSibling : row.nextElementSibling; if (!to) return; box.insertBefore(row, by < 0 ? to : to.nextSibling); }
    box.addEventListener('keydown', function (e) { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.target.name === 'stop') { e.preventDefault(); moveStop(e.target.parentNode, e.key === 'ArrowUp' ? -1 : 1); e.target.focus(); } });
    var dragRow = null;
    box.addEventListener('dragstart', function (e) { if (!e.target.closest || !e.target.closest('.stop-grip')) return; dragRow = e.target.closest('.stop-row'); dragRow.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', ''); } catch (er) { } });
    box.addEventListener('dragover', function (e) { if (!dragRow) return; e.preventDefault(); var over = e.target.closest('.stop-row'); if (!over || over === dragRow) return; var r = over.getBoundingClientRect(); box.insertBefore(dragRow, e.clientY > r.top + r.height / 2 ? over.nextSibling : over); });
    box.addEventListener('dragend', function () { if (dragRow) dragRow.classList.remove('dragging'); dragRow = null; });
    recount();
    function liveTrip() { var TA = window.TravelerAi; if (!(TA.signedIn && TA.signedIn())) return 'Sign in to add travellers on Traveler Ai.';
      if (find('trips', t.id)) return ''; var nm = $('#dlg-body [name="name"]').value.trim(); if (!nm) return 'Give the trip a name first.';
      var d = { id: t.id, currency: t.currency, notes: $('#dlg-body [name="notes"]').value, name: nm, origin: $('#dlg-body [name="origin"]').value.trim(), destination: $('#dlg-body [name="destination"]').value.trim(), start: $('#dlg-body [name="start"]').value, end: $('#dlg-body [name="end"]').value,
        stops: Array.prototype.map.call(box.querySelectorAll('input'), function (el) { return el.value.trim(); }).filter(Boolean), invites: invites }; db.trips.push(d); save(); return ''; }
    function addHandle(h, name) { if (invites.some(function (i) { return i.handle === h; })) return; var why = liveTrip(); if (why) { $('#dlg-err').textContent = why; return; }
      if (invites.length >= MAX_INVITES) { $('#dlg-err').textContent = 'A trip can have up to ' + MAX_INVITES + ' invites.'; return; }
      var inv = { email: '', handle: h, name: name || '', status: 'sending', invited: today(), profile: '' }; invites.push(inv); $('#invites').insertAdjacentHTML('beforeend', inviteRow(inv)); $('#invite-found').innerHTML = ''; $('#invite-email').value = '';
      var rec = find('trips', t.id); if (rec) rec.invites = invites;
      var paint = function () { var li = $('#invites') && $('#invites').querySelector('li[data-email="@' + h + '"]'); if (li) li.outerHTML = inviteRow(inv); if (find('trips', t.id)) save(); };
      window.TravelerAi.cloud.share(t.id, h, 'viewer').then(function () { inv.status = 'joined'; paint(); }, function (e) { inv.status = 'failed'; inv.error = e && e.message || ''; paint(); }); }
    function findPeople(q) { var TV = window.TravelerAi.traveler, out = $('#invite-found'); q = q.replace(/^@/, '').trim(); out.innerHTML = '';
      if (q.length < 2) { $('#dlg-err').textContent = 'Type a name, @handle or email.'; return; }
      if (!TV || !TV.find) { $('#dlg-err').textContent = 'Enter their email to invite them.'; return; }
      $('#dlg-err').textContent = 'Searching…';
      TV.find(q).then(function (rows) { $('#dlg-err').textContent = rows.length ? '' : 'No traveller found for "' + q + '". Enter their email to invite them to Traveler Ai.';
        out.innerHTML = rows.slice(0, 6).map(function (r) { return '<li><span>' + esc(r.n ? r.n + ' · ' : '') + '@' + esc(r.h) + '</span> <button type="button" class="btn small ghost" data-invite-h="' + esc(r.h) + '" data-invite-n="' + esc(r.n || '') + '">Add</button></li>'; }).join(''); },
        function (e) { $('#dlg-err').textContent = (e && e.message) || 'Search is not on here. Enter their email.'; }); }
    function addInvite() { var inp = $('#invite-email'), email = inp.value.trim().toLowerCase();
      if (!EMAIL.test(email)) { findPeople(inp.value); return; }
      if (invites.length >= MAX_INVITES) { $('#dlg-err').textContent = 'A trip can have up to ' + MAX_INVITES + ' invites.'; return; }
      $('#dlg-err').textContent = '';
      if (!invites.some(function (i) { return i.email === email; })) { invites.push({ email: email, status: 'waiting', invited: today(), profile: '' }); $('#invites').insertAdjacentHTML('beforeend', inviteRow(invites[invites.length - 1])); }
      var draft = { id: t.id, currency: t.currency, notes: $('#dlg-body [name="notes"]').value, name: $('#dlg-body [name="name"]').value.trim(), origin: $('#dlg-body [name="origin"]').value.trim(), destination: $('#dlg-body [name="destination"]').value.trim(), start: $('#dlg-body [name="start"]').value, end: $('#dlg-body [name="end"]').value,
        stops: Array.prototype.map.call(box.querySelectorAll('input'), function (el) { return el.value.trim(); }).filter(Boolean) };
      var TV = window.TravelerAi.traveler, sent = null;
      if (TV && TV.invite) { try { sent = TV.invite(t.id, email); } catch (e) { } }
      var inv = invites.filter(function (i) { return i.email === email; })[0]; if (sent && sent.id && inv) inv.profileInvite = String(sent.id);
      inp.value = '';
      var TA = window.TravelerAi, live = TA.signedIn && TA.signedIn();
      if (live && !find('trips', t.id)) { if (!draft.name) { inv.status = 'waiting'; $('#dlg-err').textContent = 'Give the trip a name and it goes out at once (it names the trip).'; return; }
        draft.invites = invites; db.trips.push(draft); save(); }
      else if (live) { var rec = find('trips', t.id); if (rec) { rec.invites = invites; } }
      sendInvite(draft, inv, function () { var li = $('#invites') && $('#invites').querySelector('li[data-email="' + email.replace(/["\\]/g, '') + '"]');
        if (li) li.outerHTML = inviteRow(inv);
        if (db.trips.some(function (x) { return x.id === t.id && x.invites && x.invites.indexOf(inv) >= 0; })) save(); }); }
    var nameIn = $('#dlg-body [name="name"]');
    if (nameIn) nameIn.addEventListener('change', function () { var TA = window.TravelerAi; if (!nameIn.value.trim() || !(TA.signedIn && TA.signedIn())) return;
      invites.filter(function (i) { return i.status === 'waiting'; }).forEach(function (i) { $('#invite-email').value = i.email; addInvite(); }); });
    $('#invite-send').addEventListener('click', addInvite);
    $('#invite-found').addEventListener('click', function (e) { var b = e.target.closest('[data-invite-h]'); if (b) addHandle(b.getAttribute('data-invite-h'), b.getAttribute('data-invite-n')); });
    $('#invite-email').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addInvite(); } });
    $('#invites').addEventListener('click', function (e) { var li0 = e.target.closest('li'), em0 = li0 && li0.getAttribute('data-email'), i0 = invites.filter(function (i) { return (i.email || '@' + i.handle) === em0; })[0];
      if (e.target.closest('[data-invite-signin]')) { if (window.TravelerAi.account) window.TravelerAi.account.signIn(); return; }
      if (e.target.closest('[data-invite-retry]') && i0) { if (!i0.email && i0.handle) { invites = invites.filter(function (i) { return i !== i0; }); li0.remove(); addHandle(i0.handle, i0.name); return; } $('#invite-email').value = i0.email; addInvite(); return; }
      if (e.target.closest('[data-invite-copy]') && i0 && i0.link) { var cb = navigator.clipboard; (cb ? cb.writeText(i0.link) : Promise.reject()).then(function () { e.target.textContent = 'Copied'; }, function () { window.prompt('Copy the invite link', i0.link); }); return; }
      var b = e.target.closest('[data-invite-del]'); if (!b) return; var li = b.closest('li'), em = li.getAttribute('data-email');
      var gone = invites.filter(function (i) { return (i.email || '@' + i.handle) === em; })[0];
      if (gone && gone.handle && gone.status === 'joined' && window.TravelerAi.cloud && window.TravelerAi.cloud.unshare) window.TravelerAi.cloud.unshare(t.id, gone.handle).then(null, function () { });
      invites = invites.filter(function (i) { return (i.email || '@' + i.handle) !== em; }); li.remove(); }); }

  // Where a trip is made (Logan 01:45Z: "assign Main Currency based on ip location of creation of Trip"). If the person
  var locale = (function () {
    var EUR = 'AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK AD MC SM VA ME XK', cur = {};
    EUR.split(' ').forEach(function (c) { cur[c] = 'EUR'; });
    ('US:USD GB:GBP JP:JPY CN:CNY CA:CAD AU:AUD NZ:NZD CH:CHF LI:CHF SE:SEK NO:NOK DK:DKK IS:ISK PL:PLN CZ:CZK HU:HUF RO:RON BG:BGN RS:RSD BA:BAM ' +
     'MK:MKD AL:ALL MD:MDL UA:UAH TR:TRY GE:GEL AM:AMD AZ:AZN RU:RUB IL:ILS AE:AED SA:SAR QA:QAR KW:KWD BH:BHD OM:OMR JO:JOD LB:LBP EG:EGP MA:MAD ' +
     'TN:TND DZ:DZD ZA:ZAR NG:NGN KE:KES TZ:TZS UG:UGX GH:GHS ET:ETB RW:RWF MU:MUR SC:SCR NA:NAD BW:BWP IN:INR PK:PKR BD:BDT LK:LKR NP:NPR MV:MVR ' +
     'TH:THB VN:VND KH:KHR LA:LAK MM:MMK MY:MYR SG:SGD ID:IDR PH:PHP KR:KRW TW:TWD HK:HKD MO:MOP MN:MNT KZ:KZT UZ:UZS MX:MXN BR:BRL AR:ARS CL:CLP ' +
     'CO:COP PE:PEN UY:UYU PY:PYG BO:BOB EC:USD PA:USD SV:USD CR:CRC GT:GTQ HN:HNL NI:NIO DO:DOP JM:JMD TT:TTD BS:BSD BB:BBD PR:USD FJ:FJD PF:XPF ' +
     'NC:XPF CU:CUP HT:HTG VE:VES SN:XOF CI:XOF CM:XAF').split(' ').forEach(function (p) { cur[p.slice(0, 2)] = p.slice(3); });
    function seen() { return /^[A-Z]{2}$/.test(window.TA_COUNTRY || '') ? window.TA_COUNTRY : ''; }
    function region() { var nv = typeof navigator === 'undefined' ? {} : navigator, ls = nv.languages || [nv.language || ''];
      for (var i = 0; i < ls.length; i++) { var m = /[-_]([A-Za-z]{2})(?![A-Za-z])/.exec(ls[i] || ''); if (m && cur[m[1].toUpperCase()]) return m[1].toUpperCase(); } return ''; }
    return { country: function () { return seen() || region(); }, currency: function () { return cur[seen() || region()] || 'USD'; }, table: cur }; })();

  function tripOptions(sel, withNew) { return '<option value="">(no trip)</option>' + db.trips.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === sel ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') +
    (withNew ? '<option value="__new">A new trip, named below</option>' : ''); }
  function legKey(mode, from, to, date) { var a = place(from), b = place(to); return [mode, a ? a[0] : from, b ? b[0] : to, date].join('|').toLowerCase(); }
  function legKeys() { var seen = {}; db.legs.forEach(function (l) { seen[legKey(l.mode, l.from, l.to, l.depart)] = 1; }); return seen; }
  function tripCurrency(id) { return (db.trips.filter(function (x) { return x.id === id; })[0] || {}).currency || 'USD'; }
  function newTrip(name, dates, notes) { dates = dates.filter(Boolean).sort();
    var t = { id: uid(), name: String(name).slice(0, 80), destination: '', start: dates[0] || '', end: dates[dates.length - 1] || '', currency: locale.currency(), notes: notes || '' }; db.trips.push(t); return t; }
  function addLeg(l, tid) { var e = estimate(l.from, l.to);
    db.legs.push({ id: uid(), tripId: tid || '', mode: l.mode || 'flight', from: l.from, to: l.to, depart: l.depart, departTime: l.departTime || '', arrive: l.arrive && l.arrive >= l.depart ? l.arrive : '',
      carrier: l.carrier || '', ref: l.ref || '', distanceKm: l.distanceKm || (e == null ? '' : String(e)), distanceEstimated: !l.distanceKm && e != null,
      cost: l.cost || '', currency: (l.currency || tripCurrency(tid)).toUpperCase(), notes: l.notes || '' }); return db.legs[db.legs.length - 1]; }
  function noteLater(msg) { setTimeout(function () { $('#saved-note').textContent = msg; }, 0); }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }

  function legDialog(l, tripId) { var isNew = !l; var trip = db.trips.filter(function (x) { return x.id === tripId; })[0];
    l = l || { mode: 'flight', from: '', to: '', depart: (trip && trip.start) || '', departTime: '', arrive: '', carrier: '', ref: '', distanceKm: '', cost: '', currency: (trip && trip.currency) || 'USD', notes: '', tripId: tripId || '' };
    var shownDist = l.distanceKm ? String(Math.round(inUnit(l.distanceKm) * 10) / 10) : '';
    openDialog(isNew ? 'Add a journey' : 'Edit journey',
      '<div class="two">' + field('mode', 'How', 'select', opts(MODES, l.mode)) + field('tripId', 'Trip', 'select', tripOptions(l.tripId)) + '</div>' +
      '<div class="two">' + field('from', 'From', 'text', l.from, 'list="cities" required maxlength="80"') + field('to', 'To', 'text', l.to, 'list="cities" required maxlength="80"') + '</div>' +
      '<div class="three">' + field('depart', 'Departs', 'date', l.depart, 'required') + field('departTime', 'Time', 'time', l.departTime) + field('arrive', 'Arrives', 'date', l.arrive) + '</div>' +
      '<div class="two">' + field('carrier', 'Carrier or route (optional)', 'text', l.carrier, 'maxlength="60" placeholder="e.g. JAL, Eurostar, ferry line"') + field('ref', 'Flight, train or booking no.', 'text', l.ref, 'maxlength="40"') + '</div>' +
      '<div class="three">' + field('distanceKm', 'Distance (' + unit() + ')', 'number', shownDist, 'min="0" step="any" placeholder="auto"') + field('cost', 'Cost', 'number', l.cost, 'min="0" step="0.01"') + field('currency', 'Currency', 'text', l.currency, 'maxlength="3"') + '</div>' +
      '<p class="hint">Leave the distance empty and pick two cities from the list: Traveler Ai fills in a straight-line estimate.</p>' +
      phaseHead(l.depart, 'leg-phase') +
      '<div class="two ph-future">' + field('remind', 'Check-in reminder', 'select', opts(REMIND, isNew || legReminder(l.id) ? String(legReminder(l.id) || 1) : '0')) +
        field('cancelBy', 'Free cancellation until (optional)', 'date', legCancel(l.id)) + '</div>' +
      '<div class="two ph-past">' + field('rating', 'How was it', 'select', opts(RATE, l.rating || '')) + '<p class="hint">Done journeys count in your totals and highlights.</p></div>' +
      field('notes', 'Notes', 'textarea', l.notes),
      function (d) { if (!d.from || !d.to) return 'Say where the journey starts and ends.'; if (!d.depart) return 'Give the departure date (past or future).';
        if (d.arrive && d.arrive < d.depart) return 'It arrives before it departs.';
        if (!d.distanceKm) { var e = estimate(d.from, d.to); d.distanceKm = e == null ? '' : String(e); d.distanceEstimated = e != null; }
        else if (d.distanceKm === shownDist) { d.distanceKm = l.distanceKm; d.distanceEstimated = !!l.distanceEstimated; }
        else { d.distanceKm = String(Math.round(fromUnit(d.distanceKm) * 10) / 10); d.distanceEstimated = false; }
        d.currency = (d.currency || 'USD').toUpperCase();
        var ph = { remind: d.remind, cancelBy: d.cancelBy }; delete d.remind; delete d.cancelBy;
        if (isNew) { d.id = uid(); db.legs.push(d); l = d; } else Object.assign(l, d);
        noteLater(applyPhase(l, ph) === 'future' ? 'Saved as upcoming' + (db.reminders.some(function (r) { return r.legId === l.id && !r.done; }) ? ', with its reminders.' : '.') : 'Saved as past' + (l.rating ? ', rated ' + l.rating + '★.' : '. Rate it any time.')); });
    phaseLive($('#dlg-body'), 'depart', 'leg-phase'); }
  function legReminder(id) { var r = (db.reminders || []).filter(function (x) { return x.legId === id && x.kind === 'checkin' && !x.done; })[0], l = db.legs.filter(function (x) { return x.id === id; })[0];
    return r && l ? daysBetween(r.date, l.depart) : 0; }
  function legCancel(id) { var r = (db.reminders || []).filter(function (x) { return x.legId === id && x.kind === 'cancel'; })[0]; return r ? r.date : ''; }
  function phaseLive(box, dateName, headId) {
    var input = box.querySelector('[name="' + dateName + '"]'); if (!input) return;
    var set = function () { var head = document.getElementById(headId), ph = input.value ? phaseOf(input.value) : '';
      if (head) head.outerHTML = phaseHead(input.value, headId);
      Array.prototype.forEach.call(box.querySelectorAll('.ph-future'), function (e) { e.hidden = ph !== 'future'; });
      Array.prototype.forEach.call(box.querySelectorAll('.ph-past'), function (e) { e.hidden = ph !== 'past'; }); };
    input.addEventListener('input', set); input.addEventListener('change', set); set(); }

  function itemDialog(it, tripId, cat) { var isNew = !it; var trip = db.trips.filter(function (x) { return x.id === tripId; })[0] || {};
    it = it || { category: cat || 'hotel', name: '', place: '', date: trip.start || '', endDate: '', cost: '', currency: trip.currency || 'USD', rating: '', notes: '', tripId: tripId };
    openDialog(isNew ? 'Add to ' + (trip.name || 'trip') : 'Edit item',
      '<div class="field">Kind<input type="hidden" name="category" value="' + esc(it.category) + '"><div class="cats kind-pick" role="radiogroup" aria-label="Kind">' +
        CATS.map(function (k) { return '<button type="button" role="radio" data-kind-pick="' + k.id + '" aria-checked="' + (it.category === k.id) + '" aria-pressed="' + (it.category === k.id) + '">' + k.icon + ' ' + esc(k.label) + '</button>'; }).join('') + '</div></div>' +
      field('name', 'Name', 'text', it.name, 'required maxlength="80" placeholder="e.g. Hotel Granvia, Fushimi Inari"') +
      '<div class="two" id="sub-row"><label class="field">Sub-category<select name="sub"><option value="">Auto: ' + esc((subOf(Object.assign({}, it, { sub: '' })) || { label: 'Misc' }).label) + '</option>' + opts(subs(), it.sub || '') + '</select></label>' +
      '<p class="small">Breakfast, lunch, dinner, drinks, a night out or your own. Your own list: Edit sub-categories in the trip log.</p></div>' +
      field('place', 'Where (address, area or city)', 'text', it.place, 'maxlength="120"') +
      '<div class="two">' + field('date', 'Date (or check-in)', 'date', it.date) + field('endDate', 'Until (check-out, optional)', 'date', it.endDate) + '</div>' +
      '<div class="three">' + field('cost', 'Cost', 'number', it.cost, 'min="0" step="0.01"') + field('currency', 'Currency', 'text', it.currency, 'maxlength="3"') +
      field('rating', 'Rating', 'select', '<option value="">none</option>' + [5, 4, 3, 2, 1].map(function (n) { return '<option value="' + n + '"' + (String(it.rating) === String(n) ? ' selected' : '') + '>' + '★'.repeat(n) + '</option>'; }).join('')) + '</div>' +
      field('notes', 'Notes', 'textarea', it.notes),
      function (d) { if (!d.name) return 'Give it a name.'; if (d.date && d.endDate && d.endDate < d.date) return 'The end date is before the start.';
        d.currency = (d.currency || 'USD').toUpperCase(); d.tripId = it.tripId; if (!d.sub || SUB_CATS.indexOf(d.category) < 0) { delete d.sub; delete it.sub; }
        if (isNew) { d.id = uid(); db.items.push(d); } else Object.assign(it, d); });
    var cat = $('#dlg-body [name="category"]'), row = $('#sub-row'), show = function () { row.hidden = SUB_CATS.indexOf(cat.value) < 0; };
    $('#dlg-body .kind-pick').addEventListener('click', function (e) { var b = e.target.closest('[data-kind-pick]'); if (!b) return; cat.value = b.dataset.kindPick;
      Array.prototype.forEach.call(this.children, function (k) { var on = k === b; k.setAttribute('aria-pressed', on); k.setAttribute('aria-checked', on); }); show(); });
    show(); $('#dlg-body [name="name"]').focus(); }

  // nothing is ever deleted: a removed record moves to db.archive (flat: the record plus archivedFrom and archivedAt) and Restore puts it back
  function stash(d, list, obj, at) { if (!obj) return; var c = JSON.parse(JSON.stringify(obj)); c.archivedFrom = list; c.archivedAt = at || new Date().toISOString(); d.archive = d.archive || []; d.archive.push(c); }
  function remove(list, obj, what) { if (!obj || !confirm('Archive ' + what + '? It leaves your log, and you can bring it back any time from Archived on your Profile.')) return;
    var i = db[list].indexOf(obj); if (i >= 0) { db[list].splice(i, 1); stash(db, list, obj); } save(); render(); }
  var ARCH = { trips: 'Trip', legs: 'Journey', items: 'Trip item', reminders: 'Reminder', checks: 'Check', wishes: 'Wish', settles: 'Settle up' };
  function restore(k) { var a = db.archive[k]; if (!a) return; var list = a.archivedFrom, r = JSON.parse(JSON.stringify(a)); delete r.archivedFrom; delete r.archivedAt;
    if (!Array.isArray(db[list])) return; db.archive.splice(k, 1); if (!db[list].some(function (x) { return x.id === r.id; })) { r.updated = new Date().toISOString(); db[list].push(r); } save(); render(); }
  function archLabel(a) { return a.name || (a.from || a.to ? (a.from || '') + ' → ' + (a.to || '') : '') || a.text || a.title || 'Untitled'; }
  function archiveDialog() { var L = (db.archive || []).map(function (a, k) { return { a: a, k: k }; }).filter(function (o) { return ARCH[o.a.archivedFrom]; }).reverse(),
      gone = prof.archived || [];
    openDialog('Archived', '<p class="small">Traveler Ai never deletes. What you remove waits here, and Restore puts it back where it was.</p>' +
      (L.length ? '<div class="list">' + L.map(function (o) { return '<div class="row"><div><span class="title">' + esc(archLabel(o.a)) + '</span><br><span class="meta">' + esc(ARCH[o.a.archivedFrom]) + ' · archived ' + esc(fmtDate(String(o.a.archivedAt || '').slice(0, 10))) + '</span></div>' +
        '<span class="acts"><button type="button" class="btn small ghost" data-arch-restore="' + o.k + '">Restore</button></span></div>'; }).join('') + '</div>' : '<p class="small">Nothing archived in this profile.</p>') +
      (gone.length ? '<h4>Archived profiles</h4><div class="list">' + gone.map(function (p) { return '<div class="row"><div><span class="title">' + esc((p.emoji || '🧭') + ' ' + p.name) + '</span><br><span class="meta">archived ' + esc(fmtDate(String(p.archivedAt || '').slice(0, 10))) + '</span></div>' +
        '<span class="acts"><button type="button" class="btn small ghost" data-arch-profile="' + esc(p.id) + '">Restore</button></span></div>'; }).join('') + '</div>' : ''), null);
    var ok = $('#dlg-ok'); if (ok) ok.hidden = true; }
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-arch-restore], [data-arch-profile]'); if (!b) return;
    if (b.dataset.archRestore != null) restore(+b.dataset.archRestore); else window.TravelerAi.profiles.restore(b.dataset.archProfile); archiveDialog(); });

  var openTrip = null, catFilter = 'all';
  function render() { renderTrips(); renderLegs(); renderStats(); setTimeout(sendWaiting, 0); if (window.TravelerAi.onRender) window.TravelerAi.onRender();
    window.TravelerAi.hooks.forEach(function (f) { try { f(); } catch (e) { } }); }

  function renderTrips() {
    var f = $('#trip-filter').value, list = $('#trip-list'), det = $('#trip-detail');
    var trip = db.trips.filter(function (t) { return t.id === openTrip; })[0], bar = document.querySelector('#view-trips > .toolbar');
    if (bar) bar.hidden = !!trip;
    if (trip) { list.hidden = true; det.hidden = false; renderTripDetail(trip); return; }
    openTrip = null; list.hidden = false; det.hidden = true;
    var order = { current: 0, upcoming: 1, past: 2 };
    var ts = db.trips.filter(function (t) { return f === 'all' || tripStatus(t) === f; })
      .sort(function (a, b) { var s = order[tripStatus(a)] - order[tripStatus(b)]; if (s) return s; return tripStatus(a) === 'past' ? (b.start || '').localeCompare(a.start || '') : (a.start || '').localeCompare(b.start || ''); });
    if (!ts.length) { list.innerHTML = '<div class="empty">' + (db.trips.length ? 'No trips in this view.' : 'No trips yet. Make your first one, or <button type="button" class="link" data-sample>load the sample trip</button> to look around.') + '</div>'; return; }
    list.innerHTML = ts.map(function (t) { var st = tripStatus(t), c = tripCosts(t.id);
      var n = db.items.filter(function (i) { return i.tripId === t.id && i.plan !== 'idea' && !i.archived; }).length, nl = db.legs.filter(function (l) { return l.tripId === t.id; }).length;
      var when = t.start ? fmtDate(t.start) + (t.end ? ' to ' + fmtDate(t.end) : '') : 'dates not set';
      if (st === 'upcoming' && t.start) when += ' · in ' + daysBetween(today(), t.start) + ' days';
      // Logan 2026-12-11 09:48Z: no Page / Open buttons; a click anywhere on the card opens the trip
      return '<div class="row trip-card" data-open-card="' + esc(t.id) + '"><span class="ico" aria-hidden="true">🧳</span><button class="open" data-open="' + esc(t.id) + '"><span class="title">' + esc(t.name) + '</span><span class="pill ' + st + '">' + STATUS[st] + '</span>' + newTag(t) + '<br>' +
        '<span class="meta">' + esc(tripRoute(t).join(' → ')) + (tripRoute(t).length ? ' · ' : '') + esc(when) + ' · ' + nl + ' journeys · ' + n + ' items · ' + esc(moneyList(c.all, true)) + '</span></button>' +
        (st === 'past' ? pastJourneys(t) : '') + '</div>'; }).join('');
  }

  // Logan 2026-12-09 09:20Z: a past trip's journeys, under it in Past trips
  function pastJourneys(t) { var ls = db.legs.filter(function (l) { return l.tripId === t.id && legWhen(l) === 'past'; }).sort(function (a, b) { return ((a.depart || '') + (a.departTime || '')).localeCompare((b.depart || '') + (b.departTime || '')); });
    if (!ls.length) return ''; return '<details class="tp-jd trip-jd"><summary class="small">' + ls.length + (ls.length === 1 ? ' journey' : ' journeys') + '</summary><ul class="tp-trips tp-journeys">' + ls.map(function (l) {
      var m = modeOf(l.mode), same = String(l.from).trim().toLowerCase() === String(l.to).trim().toLowerCase();
      return '<li><span aria-hidden="true">' + (m.icon || '') + '</span> <a href="#journey/' + encodeURIComponent(l.id) + '"><b>' + (same ? 'Around ' + esc(l.from) : esc(l.from) + ' → ' + esc(l.to)) + '</b></a> <span class="small">' + esc([m.label, l.depart ? fmtDate(l.depart) : ''].filter(Boolean).join(' · ')) + '</span></li>'; }).join('') + '</ul></details>'; }
  function renderTripDetail(t) {
    var det = $('#trip-detail'), st = tripStatus(t), c = tripCosts(t.id);
    var TC = window.TravelerAi.cloud; if (TC && TC.checkInvites && (t.invites || []).length && Date.now() - invitesAsked > 60000) { invitesAsked = Date.now(); TC.checkInvites(); }
    var legs = db.legs.filter(function (l) { return l.tripId === t.id; }).sort(function (a, b) { return (a.depart + a.departTime).localeCompare(b.depart + b.departTime); });
    var items = db.items.filter(function (i) { return i.tripId === t.id && i.plan !== 'idea' && !i.archived && (catFilter === 'all' || i.category === catFilter); }).sort(function (a, b) { return (a.date || '').localeCompare(b.date || ''); });
    var html = '<button class="link" id="back">← All trips</button>' +
      '<div class="detail-head"><div><h3 class="trip-name">' + esc(t.name) + ' <span class="pill ' + st + '">' + STATUS[st] + '</span></h3><div class="meta">' + esc(tripRoute(t).join(' → ')) +
      (t.start ? ' · ' + esc(fmtDate(t.start)) : '') + (t.end ? ' to ' + esc(fmtDate(t.end)) : '') + '</div>' +
      savedNote(t) + finalNote(t) + (t.notes ? '<p class="small">' + esc(t.notes) + '</p>' : '') + '</div>' + invitedBox(t) +
      '<div class="acts">' + (!isFinal(t)
        ? '<button class="btn small" id="map-this-trip" data-plan="1">Plan on the map</button> <button class="btn small ghost" id="preview-trip">Preview route</button>'
        : '<button class="btn small" id="map-this-trip">Play route on map</button>') + ' <button class="btn small ghost" id="edit-trip">Edit trip</button> <button class="btn small ghost" id="save-trip">Save Trip</button></div></div>' +
      '<div class="totals"><span>Total <b>' + esc(moneyList(c.all, true)) + '</b></span>' + CATS.filter(function (k) { return c.by[k.id]; }).map(function (k) { return '<span>' + k.icon + ' ' + esc(k.label) + ' <b>' + esc(moneyList(c.by[k.id], true)) + '</b></span>'; }).join('') + '</div>' +
      (Object.keys(c.subs).length ? '<div class="totals subs" aria-label="Spend by sub-category">' + subTotals(c.subs, null, true) + '</div>' : '') +
      '<div class="sub"><div class="detail-head"><h3>Trip log</h3><button class="btn small" id="add-item">Add</button></div>' +
      // Logan 2026-12-11 09:40Z: the kind chips are hidden here and pick the kind when planning an activity (Add)
      (items.length ? logGroups(items, c) : '<div class="empty">Nothing here yet. Add hotels, transportation, activities, day trips, restaurants, food, drinks, bars, landmarks or other expenses.</div>') + '</div>';
    det.innerHTML = html; icons(det);
    window.TravelerAi.tripHooks.forEach(function (f) { try { f(t, det); } catch (e) { } });
  }
  // the trip log: stays, then getting around, then Activities with a sub header for each sub-category (its count and spend)
  function logGroups(items, c) { var L = subs(), money1 = function (list) { var m = {}; list.forEach(function (i) { addTo(m, i.currency, num(i.cost), i.date); }); return Object.keys(m).length ? ' · ' + moneyList(m, true) : ''; };
    var head = function (tag, cls, icon, label, list) { return '<' + tag + ' class="' + cls + '">' + esc(icon) + ' ' + esc(label) + ' <span>' + list.length + (list.length === 1 ? ' entry' : ' entries') + esc(money1(list)) + '</span></' + tag + '>'; };
    var rows = function (list) { return '<div class="list">' + list.map(itemRow).join('') + '</div>'; }, out = '';
    [['hotel', '🏨', 'Stays'], ['transport', '🚕', 'Getting around']].forEach(function (g) { var l = items.filter(function (i) { return i.category === g[0]; }); if (l.length) out += head('h4', 'log-group', g[1], g[2], l) + rows(l); });
    var acts = items.filter(function (i) { return SUB_CATS.indexOf(i.category) >= 0; });
    if (acts.length) { out += '<div class="detail-head">' + head('h4', 'log-group', '🎟', 'Activities', acts) + '<button type="button" class="btn small ghost" data-subs-edit>Edit sub-categories</button></div>';
      L.forEach(function (s) { var l = acts.filter(function (i) { return subOf(i, L).id === s.id; }); if (l.length) out += '<div class="subgroup" data-sub="' + esc(s.id) + '">' + head('h5', 'subhead', s.icon, s.label, l) + rows(l) + '</div>'; }); }
    return out; }
  function itemRow(i) { var k = catOf(i.category), s = subOf(i);
        return '<div class="row"><span class="ico" aria-hidden="true">' + k.icon + '</span><div><span class="title">' + esc(i.name) + '</span>' + newTag(i) + ' <span class="meta">' + esc(k.one) + (s ? ' · ' + esc(s.label) + (s.guessed ? ' (guess)' : '') : '') + '</span>' +
          (i.rating ? ' <span class="stars" aria-label="' + esc(i.rating) + ' stars">' + '★'.repeat(+i.rating) + '</span>' : '') + '<br><span class="meta">' +
          [i.place, i.date ? fmtDate(i.date) + (i.endDate ? ' to ' + fmtDate(i.endDate) : '') : '', num(i.cost) ? money(num(i.cost), i.currency, i.date || true) : ''].filter(Boolean).map(esc).join(' · ') + '</span>' +
          (i.notes ? '<br><span class="meta">' + esc(i.notes) + '</span>' : '') + '</div><span class="acts"><button class="btn small ghost" data-edit-item="' + esc(i.id) + '">Edit</button><button class="btn small ghost" data-del-item="' + esc(i.id) + '">Archive</button></span></div>'; }

  function legRows(legs, inTrip) {
    if (!legs.length) return '<div class="empty">No journeys yet. Add a flight, train, boat, bike ride, drive or walk, past or planned.</div>';
    return '<div class="list">' + legs.map(function (l) { var m = modeOf(l.mode), w = legWhen(l), trip = db.trips.filter(function (t) { return t.id === l.tripId; })[0];
      var bits = [fmtDate(l.depart) + (l.departTime ? ' ' + l.departTime : '') + (l.arrive && l.arrive !== l.depart ? ' to ' + fmtDate(l.arrive) : ''), [l.carrier, l.ref].filter(Boolean).join(' '),
        l.distanceKm ? km(num(l.distanceKm)) + (l.distanceEstimated ? ' (est.)' : '') : '', num(l.cost) ? money(num(l.cost), l.currency, l.depart || true) : '', !inTrip && trip ? 'Trip: ' + trip.name : ''].filter(Boolean);
      return '<div class="row"><span class="ico" role="img" aria-label="' + esc(m.label) + '"><canvas class="mi" data-mode="' + esc(l.mode) + '" width="34" height="34" aria-hidden="true"></canvas></span><div><span class="title">' + (String(l.from).trim().toLowerCase() === String(l.to).trim().toLowerCase() ? 'Around ' + esc(l.from) : esc(l.from) + ' → ' + esc(l.to)) + '</span><span class="pill ' + (w === 'future' ? 'upcoming' : 'past') + '">' + (w === 'future' ? 'Upcoming' : 'Past') + '</span>' + newTag(l) + '<br>' +
        '<span class="meta">' + esc(m.label) + ' · ' + bits.map(esc).join(' · ') + '</span>' + (l.notes ? '<br><span class="meta">' + esc(l.notes) + '</span>' : '') + '</div>' +
        '<span class="acts"><a class="btn small ghost" href="#journey/' + encodeURIComponent(l.id) + '">Page</a><button class="btn small" data-map-leg="' + esc(l.id) + '">Show on map</button><button class="btn small ghost" data-edit-leg="' + esc(l.id) + '">Edit</button><button class="btn small ghost" data-del-leg="' + esc(l.id) + '">Archive</button></span></div>'; }).join('') + '</div>';
  }

  function renderLegs() {
    var tf = $('#leg-trip-filter'), cur = tf.value || 'all';
    tf.innerHTML = '<option value="all">all trips</option><option value="none">no trip</option>' + db.trips.map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.name) + '</option>'; }).join('');
    tf.value = cur === 'all' || cur === 'none' || db.trips.some(function (x) { return x.id === cur; }) ? cur : 'all';
    var mf = $('#leg-mode-filter').value, wf = $('#leg-when-filter').value, trf = tf.value || 'all';
    var legs = db.legs.filter(function (l) { return (mf === 'all' || l.mode === mf) && (wf === 'all' || legWhen(l) === wf) &&
      (trf === 'all' || (trf === 'none' ? !l.tripId : l.tripId === trf)); });
    $('#log-summary').innerHTML = logSummary(legs);
    if (!legs.length) { $('#leg-list').innerHTML = db.legs.length ? '<div class="empty">No journeys in this view.</div>' : legRows([], false); return; }
    var key = function (l) { return (l.depart || '') + (l.departTime || ''); };
    var planned = legs.filter(function (l) { return legWhen(l) === 'future'; }).sort(function (a, b) { return key(a).localeCompare(key(b)); });
    var years = {}; legs.filter(function (l) { return legWhen(l) === 'past'; }).forEach(function (l) { var y = (l.depart || '').slice(0, 4) || 'Undated'; (years[y] = years[y] || []).push(l); });
    var groups = (planned.length ? [['Planned', planned]] : []).concat(Object.keys(years).sort().reverse().map(function (y) {
      return [y, years[y].sort(function (a, b) { return key(b).localeCompare(key(a)); })]; }));
    $('#leg-list').innerHTML = groups.map(function (g) { var d = g[1].reduce(function (n, l) { return n + num(l.distanceKm); }, 0);
      return '<h4 class="log-group">' + esc(g[0]) + ' <span>' + g[1].length + ' journey' + (g[1].length === 1 ? '' : 's') + (d ? ' · ' + esc(km(d)) : '') + '</span></h4>' + legRows(g[1], false); }).join('');
    icons($('#leg-list'));
  }
  function logSummary(legs) {
    var done = legs.filter(function (l) { return legWhen(l) === 'past'; }), plan = legs.length - done.length, places = {}, distKm = 0;
    done.forEach(function (l) { distKm += num(l.distanceKm); [l.from, l.to].forEach(function (p) { if (p) places[p.trim()] = 1; }); });
    var by = MODES.map(function (m) { var n = legs.filter(function (l) { return l.mode === m.id; }).length; return n ? '<span>' + m.icon + ' ' + n + ' ' + esc(m.label.toLowerCase()) + '</span>' : ''; }).join('');
    return '<span><b>' + done.length + '</b> done</span><span><b>' + plan + '</b> planned</span><span><b>' + esc(dist(distKm)) + '</b> travelled</span>' +
      '<span><b>' + Object.keys(places).length + '</b> places reached</span>' + by;
  }
  function mapTotals(legs, day) { day = day || today();
    var t = { journeys: 0, planned: 0, km: 0, places: {}, modes: {}, longest: null, years: {} };
    legs.forEach(function (l) { if (!l.depart || l.depart >= day) { t.planned++; return; }
      var k = num(l.distanceKm) || estimate(l.from, l.to) || 0, m = t.modes[l.mode] || (t.modes[l.mode] = { journeys: 0, km: 0 });
      t.journeys++; t.km += k; m.journeys++; m.km += k; t.years[l.depart.slice(0, 4)] = 1;
      [l.from, l.to].forEach(function (p) { var q = place(p); if (p) t.places[q ? q[0] : String(p).trim()] = 1; });
      if (!t.longest || k > t.longest.km) t.longest = { from: l.from, to: l.to, mode: l.mode, depart: l.depart, km: Math.round(k) }; });
    Object.keys(t.modes).forEach(function (m) { t.modes[m].km = Math.round(t.modes[m].km); });
    return { journeys: t.journeys, planned: t.planned, km: Math.round(t.km), miles: Math.round(t.km * 0.621371), aroundEarth: Math.round(t.km / 40075 * 100) / 100,
      places: Object.keys(t.places).length, modes: t.modes, longest: t.longest, years: Object.keys(t.years).sort() }; }
  function icons(root) { if (window.TravelerAi.drawIcons) window.TravelerAi.drawIcons(root); }
  window.TravelerAi.lists = function () { return { db: db, dist: dist, unit: unit, inUnit: inUnit, unitWord: unitWord, tripRoute: tripRoute, phase: phase, CATS: CATS, subs: subs, subOf: subOf, SUB_CATS: SUB_CATS, MODES: MODES, catOf: catOf, modeOf: modeOf, STATUS: STATUS, tripStatus: tripStatus, esc: esc, num: num,
    money: money, moneyList: moneyList, addTo: addTo, today: today, phaseOf: phaseOf, phaseHead: phaseHead, fmtDate: fmtDate, daysBetween: daysBetween, estimate: estimate, cleanPlace: cleanPlace,
    same: function (a, b) { return String(a).trim().toLowerCase() === String(b).trim().toLowerCase(); }, openTripId: function () { return openTrip; },
    openTrip: function (id) { openTrip = id; catFilter = 'all'; var b = document.getElementById('tab-trips'); if (b) selectTab(b); renderTrips(); } }; };

  var pClean = function (v, n) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n); };
  function pFind(id) { return prof.profiles.filter(function (p) { return p.id === id; })[0]; }
  function pSave() { if (DEMO) return; try { localStorage.setItem(PKEY, JSON.stringify(prof)); } catch (e) { }
    if (hook && hook.profiles) { try { hook.profiles(JSON.parse(JSON.stringify(prof))); } catch (e) { } } }
  function useProfile(id) { if (!pFind(id)) return false; if (id === prof.active) return true;
    save(); if (hook && hook.profile) { try { hook.profile(id); } catch (e) { } }
    prof.active = id; pSave(); db = loadLog(id); remember(); openTrip = null; catFilter = 'all'; render(); profileChip();
    try { window.dispatchEvent(new CustomEvent('ta:profile', { detail: { id: id } })); } catch (e) { } return true; }
  window.TravelerAi.profiles = {
    list: function () { return JSON.parse(JSON.stringify(prof.profiles)); },
    active: function () { return prof.active; },
    current: function () { return JSON.parse(JSON.stringify(pFind(prof.active))); },
    use: useProfile,
    add: function (name, emoji, homeCity, kind) { name = pClean(name, 40); if (!name) return null; if (prof.profiles.length >= 50) return null;
      var id = uid(); prof.profiles.push({ id: id, name: name, emoji: pClean(emoji, 8) || (pKind(kind) === 'professional' ? '💼' : '🙂'), homeCity: pClean(homeCity, 80), kind: pKind(kind), created: new Date().toISOString().slice(0, 10) }); pSave(); profileChip(); return id; },
    rename: function (id, name, emoji, homeCity, kind) { var p = pFind(id); if (!p) return false; if (pClean(name, 40)) p.name = pClean(name, 40); if (emoji != null) p.emoji = pClean(emoji, 8) || p.emoji;
      if (homeCity != null) p.homeCity = pClean(homeCity, 80); if (kind != null) p.kind = pKind(kind); pSave(); profileChip(); return true; },
    kind: function (id) { var p = pFind(id || prof.active); return pKind(p && p.kind); },
    remove: function (id) { var p = pFind(id); if (id === 'me' || !p) return false; if (prof.active === id) useProfile('me');
      prof.profiles = prof.profiles.filter(function (q) { return q.id !== id; }); p.archivedAt = new Date().toISOString(); prof.archived = (prof.archived || []).concat([p]); pSave(); profileChip(); return true; },
    restore: function (id) { var L = prof.archived || [], p = L.filter(function (q) { return q.id === id; })[0]; if (!p || prof.profiles.length >= 50) return false;
      prof.archived = L.filter(function (q) { return q !== p; }); delete p.archivedAt; if (!pFind(p.id)) prof.profiles.push(p); pSave(); profileChip(); return true; },
    link: function (id, uuid) { var p = pFind(id); if (!p) return false; uuid = String(uuid || '');
      if (uuid && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uuid)) return false; if (uuid) p.account = uuid.toLowerCase(); else delete p.account; pSave(); return true; },
    replace: function (idx) { if (DEMO || !idx || !Array.isArray(idx.profiles) || !idx.profiles.some(function (p) { return p.id === 'me'; })) return false;
      var keep = prof.active; prof = { version: 1, active: idx.profiles.some(function (p) { return p.id === keep; }) ? keep : 'me', profiles: idx.profiles.filter(function (p) { return p && PID.test(p.id); }) };
      try { localStorage.setItem(PKEY, JSON.stringify(prof)); } catch (e) { } profileChip(); return true; } };
  function profileChip() { var h = $('.app-head'), b = $('#profile-chip'); if (!h) return; var p = pFind(prof.active) || prof.profiles[0];
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.id = 'profile-chip'; b.className = 'profile-chip'; b.setAttribute('aria-haspopup', 'dialog'); h.insertBefore(b, h.querySelector('.tabs')); }
    b.innerHTML = '<span aria-hidden="true">' + esc(p.emoji || '🧭') + '</span> ' + esc(p.name) + (prof.profiles.length > 1 ? ' <small>· ' + prof.profiles.length + ' profiles</small>' : '') + ' <span aria-hidden="true">▾</span>';
    b.title = 'Whose travel log this is. Switch or add a profile.'; }
  function profilesDialog() { var P = window.TravelerAi.profiles;
    openDialog('Profiles', '<p class="small">Each profile has its own trips, journeys and log. No sign-in is needed: profiles stay on this device' + (hook ? ' and sync to the Windows app' : '') + '.</p>' +
      '<div class="list">' + prof.profiles.map(function (p) { var on = p.id === prof.active, n = p.id === prof.active ? db : loadLog(p.id);
        return '<div class="row"><span class="ico" aria-hidden="true">' + esc(p.emoji || '🧭') + '</span><div><span class="title">' + esc(p.name) + '</span>' + (on ? ' <span class="pill current">Showing</span>' : '') +
          (p.kind === 'professional' ? ' <span class="pill">💼 Professional</span>' : ' <span class="pill">🏠 Personal</span>') + '<br><span class="meta">' + n.trips.length + (n.trips.length === 1 ? ' trip · ' : ' trips · ') + n.legs.length + (n.legs.length === 1 ? ' journey' : ' journeys') + (p.homeCity ? ' · home ' + esc(p.homeCity) : '') + (p.account ? ' · signed in' : '') + '</span></div>' +
          '<span class="acts">' + (on ? '' : '<button type="button" class="btn small" data-profile-use="' + esc(p.id) + '">Show</button>') +
          '<button type="button" class="btn small ghost" data-profile-edit="' + esc(p.id) + '">Rename</button>' + (p.id === 'me' ? '' : '<button type="button" class="btn small ghost" data-profile-del="' + esc(p.id) + '">Archive</button>') + '</span></div>'; }).join('') + '</div>' +
      '<h4>Add a profile</h4><div class="three">' + field('emoji', 'Emoji', 'text', '🙂', 'maxlength="8"') + field('name', 'Name', 'text', '', 'maxlength="40" placeholder="e.g. Sam, Family, Work trips"') + field('homeCity', 'Home city (optional)', 'text', '', 'list="cities" maxlength="80"') + '</div>' +
      '<div class="three">' + field('kind', 'Personal or professional', 'select', opts(PKINDS, prof.profiles.some(function (p) { return p.kind === 'professional'; }) ? 'personal' : 'professional')) + '</div>',
      function (d) { if (!d.name) return null; var id = P.add(d.name, d.emoji, d.homeCity, d.kind); if (!id) return 'That profile could not be added (at most 50).'; useProfile(id); return null; });
    $('#dlg-ok').textContent = 'Add and show'; }
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('#profile-chip, [data-profile-use], [data-profile-edit], [data-profile-del]'); if (!b) return;
    var P = window.TravelerAi.profiles;
    if (b.id === 'profile-chip') return profilesDialog();
    if (b.dataset.profileUse) { dlg.close(); return useProfile(b.dataset.profileUse); }
    if (b.dataset.profileEdit) { var p = pFind(b.dataset.profileEdit); dlg.close();
      return openDialog('Rename ' + p.name, '<div class="three">' + field('emoji', 'Emoji', 'text', p.emoji || '', 'maxlength="8"') + field('name', 'Name', 'text', p.name, 'required maxlength="40"') + field('homeCity', 'Home city', 'text', p.homeCity || '', 'list="cities" maxlength="80"') + '</div>' +
        '<div class="three">' + field('kind', 'Personal or professional', 'select', opts(PKINDS, pKind(p.kind))) + '</div>',
        function (d) { if (!d.name) return 'Give it a name.'; P.rename(p.id, d.name, d.emoji, d.homeCity, d.kind); return null; }); }
    if (b.dataset.profileDel) { var q = pFind(b.dataset.profileDel); if (q && confirm('Archive the profile "' + q.name + '"? Its log is kept, and you can bring it back from Archived on your Profile.' + (hook ? ' Its copy in the Windows app is kept.' : ''))) { P.remove(q.id); dlg.close(); profilesDialog(); } } });

  function totals() { var t = { modes: {}, places: {}, spend: {}, cats: {}, subs: {} }, L = subs();
    MODES.forEach(function (m) { t.modes[m.id] = { past: 0, future: 0, kmPast: 0, kmFuture: 0 }; });
    db.legs.forEach(function (l) { var s = t.modes[l.mode] || (t.modes[l.mode] = { past: 0, future: 0, kmPast: 0, kmFuture: 0 }), w = legWhen(l),
        k = num(l.distanceKm) || (l.from !== l.to && estimate(l.from, l.to)) || 0;
      if (w === 'past') { s.past++; s.kmPast += k; [l.from, l.to].forEach(function (p) { if (p) t.places[p.trim()] = 1; }); } else { s.future++; s.kmFuture += k; }
      addTo(t.spend, l.currency, num(l.cost), l.depart); t.cats.transport = t.cats.transport || {}; addTo(t.cats.transport, l.currency, num(l.cost), l.depart); });
    db.items.forEach(function (i) { addSub(t.subs, i, L); addTo(t.spend, i.currency, num(i.cost), i.date); t.cats[i.category] = t.cats[i.category] || {}; addTo(t.cats[i.category], i.currency, num(i.cost), i.date); });
    return t; }

  function renderStats() {
    var t = totals(), kmPast = 0, kmFuture = 0, past = 0, future = 0;
    MODES.forEach(function (m) { var s = t.modes[m.id]; kmPast += s.kmPast; kmFuture += s.kmFuture; past += s.past; future += s.future; });
    var max = Math.max.apply(null, MODES.map(function (m) { return t.modes[m.id].kmPast + t.modes[m.id].kmFuture; }).concat([1]));
    var html = '<div class="stat-grid">' +
      stat(db.trips.length, 'trips (' + db.trips.filter(function (x) { return tripStatus(x) === 'upcoming'; }).length + ' upcoming)') +
      stat(past, 'journeys done') + stat(future, 'journeys planned') + stat(esc(dist(kmPast)), unitWord() + ' travelled') +
      stat(Object.keys(t.places).length, 'places reached') + stat(esc(moneyList(t.spend)), 'logged spend') + '</div>' +
      '<h3>Distance by how you travel</h3><div class="bars">' + MODES.map(function (m) { var s = t.modes[m.id], v = s.kmPast + s.kmFuture;
        return '<div class="bar"><span>' + m.icon + ' ' + m.label + '</span><span class="track"><span class="fill" style="width:' + (100 * v / max).toFixed(1) + '%"></span></span><span class="v">' + dist(s.kmPast) + ' done' + (s.kmFuture ? ', ' + dist(s.kmFuture) + ' planned' : '') + '</span></div>'; }).join('') + '</div>' +
      '<h3>Spend by kind</h3><div class="totals">' + (CATS.filter(function (k) { return t.cats[k.id]; }).map(function (k) { return '<span>' + k.icon + ' ' + esc(k.label) + ' <b>' + esc(moneyList(t.cats[k.id])) + '</b></span>'; }).join('') || '<span>Nothing logged yet.</span>') + '</div>' +
      '<p class="small">Spend is summed per currency, never converted. Distances marked (est.) are straight-line estimates between known cities.</p>';
    $('#stats').innerHTML = html;
  }
  function stat(n, l) { return '<div class="stat"><div class="n">' + n + '</div><div class="l">' + esc(l) + '</div></div>'; }

  var rovaPose = { right: null, until: 0, alert: false };
  function say(who, text) { var log = $('#chat-log'), d = document.createElement('div'); d.className = 'msg' + (who === 'me' ? ' me' : '');
    d.innerHTML = '<span class="who">' + (who === 'me' ? 'You' : 'Rova · AI agent') + '</span><p>' + esc(text) + '</p>'; log.appendChild(d); log.scrollTop = log.scrollHeight; return d; }
  function nextTrip() { return db.trips.filter(function (t) { return tripStatus(t) !== 'past'; }).sort(function (a, b) { return (a.start || '9').localeCompare(b.start || '9'); })[0]; }
  function nextLegs(n) { return db.legs.filter(function (l) { return legWhen(l) === 'future'; }).sort(function (a, b) { return (a.depart + a.departTime).localeCompare(b.depart + b.departTime); }).slice(0, n); }
  function legLine(l) { var m = modeOf(l.mode); var d = daysBetween(today(), l.depart); return m.icon + ' ' + m.label + ' ' + l.from + ' → ' + l.to + ', ' + fmtDate(l.depart) + (l.departTime ? ' ' + l.departTime : '') + (d === 0 ? ' (today)' : d === 1 ? ' (tomorrow)' : ' (in ' + d + ' days)'); }
  function answer(q) {
    var s = q.toLowerCase(), t = totals();
    if (!db.trips.length && !db.legs.length) return ['I only know what is in your log, and it is empty so far. Make a trip or add a journey to try me.', 'point'];
    for (var h = 0; h < window.TravelerAi.rovaHooks.length; h++) { try { var got = window.TravelerAi.rovaHooks[h](q, s); if (got) return typeof got === 'string' ? [got, 'point'] : got; } catch (e) { } }
    var mode = MODES.filter(function (m) { return s.indexOf(m.id) >= 0 || s.indexOf(m.label.toLowerCase()) >= 0 || (m.id === 'flight' && /\bfl(y|ew|ights?)\b|plane/.test(s)) || (m.id === 'boat' && /ferry|ship|cruise/.test(s)) || (m.id === 'bicycle' && /\bbike|cycl/.test(s)) || (m.id === 'car' && /drive|driving|road trip/.test(s)) || (m.id === 'walk' && /walk|hike|foot/.test(s)); })[0];
    if (/pack|bring|checklist/.test(s)) { var legs = nextLegs(20), nt = nextTrip(); if (nt) legs = legs.filter(function (l) { return l.tripId === nt.id; }).concat(legs.filter(function (l) { return l.tripId !== nt.id; })).slice(0, 20);
      var ms = mode ? [mode.id] : legs.map(function (l) { return l.mode; }).filter(function (m, i, a) { return a.indexOf(m) === i; });
      if (!ms.length) return ['You have no upcoming journeys in the log, so I have nothing to pack for. Add one and ask again.', 'compass'];
      return ['A starting list for your upcoming ' + ms.map(function (m) { return modeOf(m).label.toLowerCase(); }).join(', ') + ' journeys (a general list, check your carrier\'s own rules):\n' +
        ms.map(function (m) { var x = modeOf(m); return x.icon + ' ' + x.label + ': ' + x.pack.join(', '); }).join('\n'), 'log']; }
    if (/spen|cost|budget|money|expens|how much/.test(s)) { var tr = db.trips.filter(function (x) { return s.indexOf(x.name.toLowerCase()) >= 0; })[0];
      var L = subs(), sb = L.filter(function (x) { return x.id !== 'misc' && new RegExp('\\b' + x.label.toLowerCase().replace(/[^a-z0-9 ]/g, '') + '|\\b' + x.id).test(s); })[0];
      if (sb) { var hits = db.items.filter(function (i) { return (!tr || i.tripId === tr.id) && (subOf(i, L) || {}).id === sb.id; }), m = {}; hits.forEach(function (i) { addTo(m, i.currency, num(i.cost), i.date); });
        return [sb.icon + ' ' + sb.label + (tr ? ' on ' + tr.name : '') + ': ' + hits.length + ' logged, ' + moneyList(m, !!tr) + '.' + (hits.length ? '\n' + hits.slice(0, 6).map(function (i) { return '· ' + i.name + (num(i.cost) ? ' ' + money(num(i.cost), i.currency, i.date || true) : ''); }).join('\n') : ''), 'thumb']; }
      var subLines = function (map) { return L.filter(function (x) { return map[x.id]; }).map(function (x) { return x.icon + ' ' + x.label + ': ' + moneyList(map[x.id], true); }).join('\n'); };
      if (tr) { var c = tripCosts(tr.id); return [tr.name + ' so far: ' + moneyList(c.all, true) + '.\n' + CATS.filter(function (k) { return c.by[k.id]; }).map(function (k) { return k.icon + ' ' + k.label + ': ' + moneyList(c.by[k.id], true); }).join('\n') + (Object.keys(c.subs).length ? '\nActivities by sub-category:\n' + subLines(c.subs) : ''), 'thumb']; }
      return ['Everything logged: ' + moneyList(t.spend) + ' (in ' + (shownCur() === 'USD' ? 'US dollars' : shownCur()) + ', each cost at the rate of its own day).\n' + CATS.filter(function (k) { return t.cats[k.id]; }).map(function (k) { return k.icon + ' ' + k.label + ': ' + moneyList(t.cats[k.id]); }).join('\n'), 'thumb']; }
    if (/far|distance|km|mile/.test(s) || (mode && /how many|count|times/.test(s))) { var list = mode ? [mode] : MODES;
      return [list.map(function (m) { var x = t.modes[m.id]; return m.icon + ' ' + m.label + ': ' + x.past + ' done, ' + dist(x.kmPast) + (x.future ? '; ' + x.future + ' planned, ' + dist(x.kmFuture) : ''); }).join('\n') +
        '\nDistances you did not type are straight-line estimates.', 'compass']; }
    if (/where have|been to|visited|places|countries|cities/.test(s)) { var p = Object.keys(t.places).sort();
      return [p.length ? 'From your finished journeys you have been to ' + p.length + ' places: ' + p.join(', ') + '.' : 'No finished journeys in the log yet.', 'compass']; }
    if (/next|upcoming|soon|coming|when/.test(s) || mode) { var nl = nextLegs(mode ? 50 : 3).filter(function (l) { return !mode || l.mode === mode.id; }).slice(0, 3), ntp = nextTrip(), out = [];
      if (ntp && !mode) out.push('Next trip: ' + ntp.name + (ntp.destination ? ' to ' + ntp.destination : '') + (ntp.start ? ', ' + (tripStatus(ntp) === 'current' ? 'on now' : 'starts ' + fmtDate(ntp.start) + ' (in ' + daysBetween(today(), ntp.start) + ' days)') : ', no dates yet') + '.');
      if (nl.length) out.push('Next journeys:\n' + nl.map(legLine).join('\n')); else out.push('No upcoming ' + (mode ? mode.label.toLowerCase() + ' ' : '') + 'journeys in the log.');
      return [out.join('\n'), 'ticket']; }
    if (/hello|hi\b|hey|who are you|what are you/.test(s)) return ['Hi, I am Rova, the Traveler Ai agent. I am an AI, not a person. I answer from the trips and journeys saved in this browser, and I never book, pay or send anything.', 'wave'];
    return ['I can only answer from your log. Try: what is next, how much have I spent, how far have I gone by train, where have I been, what should I pack, which countries have I been to, or check my trip.', 'point', true];
  }
  function rate(d, meta) { if (!meta || !meta.id) return; var r = document.createElement('div'); r.className = 'rate';
    r.innerHTML = '<button type="button" data-v="1" aria-label="Good answer">👍</button><button type="button" data-v="-1" aria-label="Not helpful">👎</button>';
    r.addEventListener('click', function (e) { var v = e.target.getAttribute('data-v'); if (!v) return; r.innerHTML = '<span class="small">' + (v === '1' ? 'Thanks, Rova will keep answers like this.' : 'Thanks, Rova will learn from that.') + '</span>';
      if (hook && hook.event) { try { hook.event('rova_vote', { answer: meta.id, vote: +v }); } catch (er) { } }
      else if (window.TravelerAi.rovaLive && window.TravelerAi.rovaLive.rate) window.TravelerAi.rovaLive.rate(meta.id, +v); });
    d.appendChild(r); }
  function ask(q) { q = String(q || '').trim().slice(0, 300); if (!q) return; say('me', q); var a = answer(q);
    var live = hook && hook.ask ? hook.ask : (!DEMO && window.TravelerAi.rovaLive && window.TravelerAi.rovaLive.ready() ? window.TravelerAi.rovaLive.ask : null);
    if (a[2] && live) { say('rova', hook ? 'Let me think about that with the Windows app\'s local model…' : 'Let me think about that…'); rovaPose = { right: 'compass', until: performance.now() / 1000 + 20 };
      live(q, function (text, meta) { rate(say('rova', text || a[0]), text ? meta : null); rovaPose = { right: text ? 'thumb' : a[1], until: performance.now() / 1000 + 6 }; }); return; }
    say('rova', a[0]); rovaPose = { right: a[1], until: performance.now() / 1000 + 6 }; }
  var CHIPS = ['What is next?', 'How much have I spent?', 'How far by train?', 'Where have I been?', 'What should I pack?'];
  $('#chips').innerHTML = CHIPS.map(function (c) { return '<button type="button">' + esc(c) + '</button>'; }).join('');
  $('#chips').addEventListener('click', function (e) { if (e.target.tagName === 'BUTTON') ask(e.target.textContent); });
  $('#chat-form').addEventListener('submit', function (e) { e.preventDefault(); ask($('#chat-q').value); $('#chat-q').value = ''; });
  say('rova', 'Hi, I am Rova · AI agent, not a person. I answer from the trips and journeys saved in this browser only, and say so when I do not know.');

  function parseCSV(text) {
    text = String(text || '').replace(/^\uFEFF/, '');
    var first = text.split(/\r?\n/)[0] || '', d = [',', ';', '\t'].sort(function (a, b) { return first.split(b).length - first.split(a).length; })[0];
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) { var c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
      if (c === '"') q = true; else if (c === d) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c; }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim(); }); })
      .map(function (r) { return r.map(function (x) { return String(x).replace(/^'(?=[=+\-@])/, ''); }); });
  }
  var CSV_FIELDS = [['from', 'From', /^(from|origin|departure airport|dep(arture)?( city| station| place)?|from (airport|city|station)|start( place| city)?|leaving from)$/],
    ['to', 'To', /^(to|destination|arrival airport|arr(ival)?( city| station| place)?|to (airport|city|station)|end( place| city)?|going to)$/],
    ['date', 'Date', /^(date|departure date|dep(arture)? ?date|depart(s|ure)?|start date|travel date|date \(.*\)|flight date|day)$/],
    ['mode', 'How (mode)', /^(mode|type|transport( type)?|travel mode|how|kind|vehicle)$/],
    ['carrier', 'Carrier or route', /^(airline|carrier|operator|company|route|line|provider)$/],
    ['ref', 'Flight, train or booking no.', /^(flight( number| no\.?| #)?|train( number| no\.?)?|booking( ref(erence)?)?|confirmation( code| number)?|pnr|ref(erence)?)$/],
    ['time', 'Departure time', /^(dep(arture)? ?time|time|start time)$/],
    ['arrive', 'Arrival date', /^(arrival date|arr(ival)? ?date|arrives|end date)$/],
    ['distance', 'Distance', /^(distance( \(km\)| km| \(mi\)| miles| mi)?|km|miles|mileage)$/],
    ['cost', 'Cost', /^(cost|price|amount|fare|total|paid)$/], ['currency', 'Currency', /^(currency|cur)$/], ['notes', 'Notes', /^(notes?|comments?|memo|description)$/]];
  function guessColumns(head) { var m = {}, used = {};
    CSV_FIELDS.forEach(function (f) { head.forEach(function (h, i) { if (m[f[0]] == null && !used[i] && f[2].test(String(h).trim().toLowerCase())) { m[f[0]] = i; used[i] = 1; } }); });
    return m; }
  function guessMode(v, dflt) { var s = String(v || '').toLowerCase();
    if (/fl(y|ight)|air|plane|\u2708/.test(s)) return 'flight'; if (/train|rail|amtrak|eurostar|shinkansen|metro|tram/.test(s)) return 'train';
    if (/boat|ferry|ship|cruise|sail/.test(s)) return 'boat'; if (/bike|bicycle|cycl/.test(s)) return 'bicycle';
    if (/walk|hike|foot|trek/.test(s)) return 'walk'; if (/car|driv|taxi|uber|lyft|bus|coach|road|rental/.test(s)) return 'car';
    var hit = MODES.filter(function (x) { return x.id === s; })[0]; return hit ? hit.id : dflt; }
  function cleanPlace(v) {
    var s = String(v || '').trim(); if (!s) return '';
    var code = (s.match(/\(([A-Z]{3})(?:\/[A-Z]{4})?\)/) || s.match(/^([A-Za-z]{3})$/) || [])[1];
    var tries = [s, s.split(' / ')[0], s.replace(/\s*\(.*?\)\s*/g, ' ').trim(), s.split(',')[0], s.split(' - ')[0], (code || '').toUpperCase()];
    for (var i = 0; i < tries.length; i++) { var p = place(tries[i].trim()); if (p) return p[0]; }
    return s.replace(/\s*\(.*?\)\s*/g, ' ').split(' / ')[0].trim().slice(0, 80); }
  function toISO(v, dayFirst) { var s = String(v || '').trim(), m;
    if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) return iso(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/))) { var y = +m[3]; if (y < 100) y += y < 70 ? 2000 : 1900;
      return dayFirst ? iso(y, +m[2], +m[1]) : iso(y, +m[1], +m[2]); }
    var t = Date.parse(s); if (!isNaN(t)) { var dt = new Date(t); return iso(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()); }
    return ''; }
  function iso(y, mo, d) { if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return ''; return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }
  function timeOf(v) { var m = String(v || '').match(/\b(\d{1,2}):(\d{2})/); return m && +m[1] < 24 ? String(+m[1]).padStart(2, '0') + ':' + m[2] : ''; }
  function guessDayFirst(rows, col) { var day = false;
    rows.forEach(function (r) { var m = String(r[col] || '').trim().match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.]\d{2,4}/); if (m && +m[1] > 12) day = true; });
    return day; }
  function ownExport(head) { var h = head.map(function (x) { return String(x).trim().toLowerCase(); }); return h.join(',') === 'trip,kind,name,place,date,until,cost,currency,rating,notes'; }

  function csvLegs(rows, o) {
    var out = [], skipped = [], seen = legKeys();
    rows.forEach(function (r, n) { var g = function (k) { var i = o.map[k]; return i == null || i === '' ? '' : String(r[i] == null ? '' : r[i]).trim(); }, l;
      if (o.own) { if (!/^journey:/i.test(r[1] || '')) return; var ft = String(r[2] || '').split(' to ');
        l = { mode: guessMode(String(r[1]).replace(/^journey:\s*/i, ''), o.mode), from: cleanPlace(ft[0]), to: cleanPlace(ft.slice(1).join(' to ')), depart: toISO(r[4], false),
          arrive: toISO(r[5], false), carrier: String(r[3] || '').slice(0, 60), ref: '', cost: String(r[6] || ''), currency: String(r[7] || ''), notes: String(r[9] || ''), tripName: String(r[0] || '') }; }
      else { var dv = g('date');
        l = { mode: o.map.mode != null && o.map.mode !== '' ? guessMode(g('mode'), o.mode) : o.mode, from: cleanPlace(g('from')), to: cleanPlace(g('to')), depart: toISO(dv, o.dayFirst),
          departTime: timeOf(g('time')) || (/\d:\d\d/.test(dv) ? timeOf(dv) : ''), arrive: toISO(g('arrive'), o.dayFirst), carrier: g('carrier').replace(/\s*\([A-Z0-9]{2}\/[A-Z]{3}\)\s*$/, '').slice(0, 60), ref: g('ref').slice(0, 40),
          cost: String(parseFloat(String(g('cost')).replace(/[^0-9.\-]/g, '')) || ''), currency: g('currency').slice(0, 3), notes: g('notes').slice(0, 500) };
        var dist = parseFloat(String(g('distance')).replace(/[^0-9.]/g, ''));
        if (dist) { var h = o.map.distance != null ? String(o.head[o.map.distance]).toLowerCase() : ''; l.distanceKm = String(Math.round(/mi/.test(h) && !/km/.test(h) ? dist * 1.609344 : dist)); } }
      if (!l.from || !l.to) { skipped.push('row ' + (n + 2) + ': no from or to'); return; }
      if (!l.depart) { skipped.push('row ' + (n + 2) + ': no date it could read'); return; }
      var k = [l.mode, l.from, l.to, l.depart].join('|').toLowerCase();
      if (seen[k]) { skipped.push('row ' + (n + 2) + ': already in the log'); return; } seen[k] = 1;
      out.push(l); });
    return { legs: out, skipped: skipped };
  }

  function importCsvDialog(name, text) {
    var rows = parseCSV(text); if (rows.length < 2) { alert('That file has no rows to import.'); return; }
    var head = rows[0], body = rows.slice(1), own = ownExport(head), map = guessColumns(head);
    var dayFirst = map.date != null && guessDayFirst(body, map.date), hasAir = head.some(function (h) { return /airline|flight|aircraft|airport/i.test(h); });
    var colOpts = function (k) { return '<option value="">(none)</option>' + head.map(function (h, i) { return '<option value="' + i + '"' + (map[k] === i ? ' selected' : '') + '>' + esc(h || 'column ' + (i + 1)) + '</option>'; }).join(''); };
    var html = '<p class="hint">' + esc(name) + ': ' + body.length + ' row' + (body.length === 1 ? '' : 's') + '. ' + (own ? 'This is a Traveler Ai export: its journeys are read as they were saved.' :
      'Check which column is which. Airport codes and "City / Airport (LIS)" are matched to known places so they show on the map.') + '</p>' +
      (own ? '' : '<div class="three">' + CSV_FIELDS.map(function (f) { return field('col-' + f[0], f[1] + (/^(from|to|date)$/.test(f[0]) ? ' *' : ''), 'select', colOpts(f[0])); }).join('') + '</div>') +
      '<div class="three">' + field('mode', own ? 'If a row has no mode' : 'How, when there is no mode column', 'select', opts(MODES, hasAir || own ? 'flight' : 'car')) +
      (own ? '' : field('dates', 'Dates are written', 'select', '<option value="md"' + (dayFirst ? '' : ' selected') + '>month first (3/14/2024)</option><option value="dm"' + (dayFirst ? ' selected' : '') + '>day first (14/3/2024)</option>')) +
      field('trip', 'Put them in', 'select', tripOptions('', true)) + '</div>' +
      field('tripName', 'New trip name (if a new trip)', 'text', name.replace(/\.csv$/i, ''), 'maxlength="80"') +
      '<div id="csv-preview" class="csv-preview" aria-live="polite"></div>';
    var state = { rows: body, head: head, own: own, result: null };
    function opt() { var f = formData(), m = {}; CSV_FIELDS.forEach(function (x) { var v = f['col-' + x[0]]; if (v !== '' && v != null) m[x[0]] = +v; });
      return { map: own ? {} : m, mode: f.mode || 'flight', dayFirst: f.dates === 'dm', own: own, head: head }; }
    function preview() { var r = csvLegs(state.rows, opt()); state.result = r; var p = $('#csv-preview'); if (!p) return;
      p.innerHTML = '<p><b>' + r.legs.length + '</b> journey' + (r.legs.length === 1 ? '' : 's') + ' ready to add' + (r.skipped.length ? ', ' + r.skipped.length + ' row' + (r.skipped.length === 1 ? '' : 's') + ' left out' : '') + '.</p>' +
        (r.legs.length ? '<div class="table-wrap"><table><thead><tr><th>How</th><th>From</th><th>To</th><th>Date</th><th>On the map</th></tr></thead><tbody>' + r.legs.slice(0, 6).map(function (l) {
          return '<tr><td>' + modeOf(l.mode).icon + ' ' + esc(modeOf(l.mode).label) + '</td><td>' + esc(l.from) + '</td><td>' + esc(l.to) + '</td><td>' + esc(fmtDate(l.depart)) + '</td><td>' + (place(l.from) && place(l.to) ? 'yes' : 'no, place not known') + '</td></tr>'; }).join('') +
          '</tbody></table></div>' + (r.legs.length > 6 ? '<p class="hint">and ' + (r.legs.length - 6) + ' more.</p>' : '') : '') +
        (r.skipped.length ? '<details class="hint"><summary>Rows left out</summary><p>' + r.skipped.slice(0, 40).map(esc).join('<br>') + (r.skipped.length > 40 ? '<br>...' : '') + '</p></details>' : ''); }
    openDialog('Import journeys from a CSV', html, function (f) {
      var r = csvLegs(state.rows, opt()); if (!r.legs.length) return 'Nothing to import: pick the From, To and Date columns.';
      var tripId = f.trip, trips = {}, from = 'Imported from ' + name + '.';
      if (tripId === '__new') tripId = newTrip((f.tripName || '').trim() || name.replace(/\.csv$/i, ''), r.legs.map(function (l) { return l.depart; }), from).id;
      r.legs.forEach(function (l) { var tid = tripId || '';
        if (own && !tid && l.tripName) tid = (db.trips.filter(function (x) { return x.name === l.tripName; })[0] || trips[l.tripName] || (trips[l.tripName] = newTrip(l.tripName, [], from))).id;
        addLeg(l, tid); });
      noteLater('Imported ' + plural(r.legs.length, 'journey') + ' from ' + name + '.');
      csvPreview = null;
    });
    $('#dlg-ok').textContent = 'Import'; csvPreview = preview; preview();
  }
  var csvPreview = null;
  $('#dlg-body').addEventListener('change', function () { if (csvPreview && $('#csv-preview')) csvPreview(); });
  dlg.addEventListener('close', function () { csvPreview = null; $('#dlg-ok').textContent = 'Save'; $('#dlg-ok').hidden = false; });
  window.TravelerAiImport = { parse: parseCSV, legs: csvLegs, guess: guessColumns, mode: guessMode, dayFirst: guessDayFirst, place: cleanPlace, date: toISO, key: legKey, open: importCsvDialog };

  var scanBusy = false;
  function scanDialog(files, opt) {
    opt = opt || {};
    files = Array.prototype.filter.call(files || [], function (f) { return /^image\//.test(f.type) || /\.(png|jpe?g|webp|heic|gif|bmp|pkpass|pkpasses)$/i.test(f.name || '') || /apple\.pkpass/.test(f.type || ''); });
    if (!files.length) return; if (!window.TravelerAiScan) { alert('The boarding pass reader did not load.'); return; }
    openDialog(opt.title || 'Read boarding passes', (opt.intro ? '<p class="hint">' + esc(opt.intro) + '</p>' : '') + '<p class="hint" id="scan-status" aria-live="polite">Reading ' + files.length + ' picture' + (files.length === 1 ? '' : 's') + ' on this device...</p>' +
      '<div id="scan-list" class="scan-list"></div><div class="two">' + field('trip', 'Put them in', 'select', tripOptions('', true)) + field('tripName', 'New trip name (if a new trip)', 'text', 'Boarding passes', 'maxlength="80"') + '</div>',
      function (f) {
        if (scanBusy) return 'Still reading the pictures: a moment.';
        var legs = [], seen = legKeys();
        Object.keys(f).forEach(function (k) { var m = k.match(/^s-add-(\d+)$/); if (!m || f[k] !== 'yes') return; var i = m[1], g = function (x) { return (f['s-' + x + '-' + i] || '').trim(); };
          var l = { mode: MODES.some(function (x) { return x.id === g('mode'); }) ? g('mode') : 'flight', from: cleanPlace(g('from')), to: cleanPlace(g('to')), depart: g('date'), departTime: g('time'), ref: g('ref').slice(0, 40), seat: g('seat').slice(0, 6) }, key = legKey(l.mode, l.from, l.to, l.depart);
          if (l.from && l.to && l.depart && !seen[key]) { seen[key] = 1; l.carrier = AIRLINES[(l.ref.split(' ')[0] || '').toUpperCase()] || g('carrier').slice(0, 60);
            l.notes = (l.seat ? 'Seat ' + l.seat + '. ' : '') + (g('how') === 'wallet' ? 'Read from a Wallet pass.' : 'Read from a boarding pass.');
            l._ph = { remind: g('remind'), rating: g('rating') }; legs.push(l); } });
        if (!legs.length) return 'Nothing new to add: each journey needs From, To and a date (or it is already in the log).';
        var tid = f.trip;
        if (tid === '__new') tid = newTrip((f.tripName || '').trim() || 'Boarding passes', legs.map(function (l) { return l.depart; }), 'Read from boarding passes.').id;
        var up = 0; legs.forEach(function (l) { var ph = l._ph; delete l._ph; var leg = addLeg(l, tid); if (ph.rating) leg.rating = ph.rating; if (applyPhase(leg, { remind: ph.remind }) === 'future') up++; });
        if (opt.added) opt.added(legs.length);
        noteLater('Added ' + plural(legs.length, 'journey') + ' from boarding passes' + (up ? ': ' + up + ' upcoming with check-in reminders, ' + (legs.length - up) + ' past.' : ', all past.'));
      });
    $('#dlg-ok').textContent = 'Add';
    var list = $('#scan-list'), n = 0, done = 0, found = 0; scanBusy = true;
    function show(file, r) {
      var box = document.createElement('div'); box.className = 'scan-item';
      var head = '<p class="scan-file"><b>' + esc(file.name || 'Pasted picture') + '</b>: ' + (r.legs.length ? ({ barcode: 'read from the barcode', wallet: 'read from the Wallet pass' }[r.how] || 'read from the printed text, please check it') : esc(r.note || 'nothing found')) + '</p>';
      box.innerHTML = head + r.legs.map(function (l) { var i = n++; found++;
        var from = place(l.from) ? place(l.from)[0] : (AIRPORT_CITY(l.from) || l.from), to = place(l.to) ? place(l.to)[0] : (AIRPORT_CITY(l.to) || l.to);
        return '<div class="three scan-leg"><input type="hidden" name="s-how-' + i + '" value="' + esc(r.how) + '"><input type="hidden" name="s-carrier-' + i + '" value="' + esc(l.carrier || '') + '">' +
          field('s-mode-' + i, 'How', 'select', opts(MODES, l.mode || 'flight')) + field('s-from-' + i, 'From', 'text', from, 'maxlength="80"') + field('s-to-' + i, 'To', 'text', to, 'maxlength="80"') +
          field('s-date-' + i, 'Date', 'date', l.depart) + field('s-time-' + i, 'Departs', 'time', l.departTime || '') + field('s-ref-' + i, 'Flight or train', 'text', l.ref, 'maxlength="40"') +
          field('s-seat-' + i, 'Seat', 'text', l.seat || '', 'maxlength="6"') + field('s-add-' + i, 'Add it', 'select', '<option value="yes" selected>yes</option><option value="no">no</option>') + '</div>' +
          '<div class="scan-phase" data-i="' + i + '">' + phaseHead(l.depart, 'scan-phase-' + i) + '<div class="two ph-future">' + field('s-remind-' + i, 'Check-in reminder', 'select', opts(REMIND, '1')) + '</div>' +
          '<div class="two ph-past">' + field('s-rating-' + i, 'How was it', 'select', opts(RATE, '')) + '</div></div>'; }).join('');
      list.appendChild(box);
      Array.prototype.forEach.call(box.querySelectorAll('.scan-phase'), function (ph) { var i = ph.getAttribute('data-i');
        phaseLive({ querySelector: function (q) { return q === '[name="s-date-' + i + '"]' ? box.querySelector(q) : null; }, querySelectorAll: function (q) { return ph.querySelectorAll(q); } }, 's-date-' + i, 'scan-phase-' + i); });
    }
    files.reduce(function (p, file) { return p.then(function () { return TravelerAiScan.read(file, { barcodeOnly: !!opt.barcodeOnly }).then(function (r) { show(file, r); }); })
      .then(function () { done++; var st = $('#scan-status'); if (st) st.textContent = done < files.length ? 'Read ' + done + ' of ' + files.length + '...' :
        (found ? 'Found ' + plural(found, 'journey') + '. Check them, then Add.' : 'No boarding pass could be read. Try a sharper picture with the whole barcode in it.'); }); }, Promise.resolve())
      .then(function () { scanBusy = false; }, function () { scanBusy = false; });
  }
  function AIRPORT_CITY(code) { var c = (window.TA_AIRPORTS || {})[String(code || '').toUpperCase()]; return c || ''; }
  var AIRLINES = { AA: 'American Airlines', AC: 'Air Canada', AF: 'Air France', AS: 'Alaska Airlines', AY: 'Finnair', AZ: 'ITA Airways', B6: 'JetBlue', BA: 'British Airways',
    CX: 'Cathay Pacific', DL: 'Delta Air Lines', EI: 'Aer Lingus', EK: 'Emirates', EY: 'Etihad', F9: 'Frontier', FR: 'Ryanair', IB: 'Iberia', JL: 'Japan Airlines', KE: 'Korean Air',
    KL: 'KLM', LH: 'Lufthansa', LX: 'Swiss', NH: 'ANA', NK: 'Spirit', QF: 'Qantas', QR: 'Qatar Airways', SK: 'SAS', SQ: 'Singapore Airlines', TK: 'Turkish Airlines',
    TP: 'TAP Air Portugal', U2: 'easyJet', UA: 'United Airlines', VS: 'Virgin Atlantic', VY: 'Vueling', W6: 'Wizz Air', WN: 'Southwest', AM: 'Aeromexico', LA: 'LATAM' };
  window.TravelerAiImport.scan = scanDialog;
  window.TravelerAiImport.dialog = openDialog;

  function find(list, id) { return db[list].filter(function (x) { return x.id === id; })[0]; }
  document.addEventListener('click', function (e) {
    var card = e.target.closest('[data-open-card]');
    if (card && !e.target.closest('button, a, summary, details, input, select, label')) { openTrip = card.dataset.openCard; catFilter = 'all'; renderTrips(); window.scrollTo({ top: $('#app').offsetTop - 60 }); return; }
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.open) { openTrip = b.dataset.open; catFilter = 'all'; renderTrips(); window.scrollTo({ top: $('#app').offsetTop - 60 }); }
    else if (b.id === 'back') { openTrip = null; renderTrips(); }
    else if (b.id === 'new-trip') tripDialog(null);
    else if (b.id === 'edit-trip') tripDialog(find('trips', openTrip));
    else if (b.id === 'invite-trip' || b.id === 'invite-more') inviteDialog(find('trips', openTrip));
    else if (b.id === 'map-this-trip') { var TM = window.TravelerAi; if (b.dataset.plan && TM.planOnMap) TM.planOnMap(openTrip); else if (TM.showMap) TM.showMap(openTrip); }
    else if (b.id === 'preview-trip') { var TP = window.TravelerAi; if (TP.showMap) TP.showMap(openTrip); }
    else if (b.id === 'save-trip') { var t = find('trips', openTrip); if (!t) return; saveTrip(t, false);
      var sb = $('#save-trip'); if (sb) { sb.textContent = 'Saved · version ' + t.saved.v; sb.disabled = true; setTimeout(function () { var x = $('#save-trip'); if (x) { x.textContent = 'Save Trip'; x.disabled = false; } }, 2500); } }
    else if (b.hasAttribute('data-subs-edit')) subsDialog();
    else if (b.id === 'add-leg') legDialog(null, openTrip);
    else if (b.id === 'new-leg') legDialog(null, '');
    else if (b.id === 'add-item') itemDialog(null, openTrip, 'activity');
    else if (b.dataset.cat) { catFilter = b.dataset.cat; renderTrips(); }
    else if (b.dataset.mapLeg) { if (window.TravelerAi.playLeg) window.TravelerAi.playLeg(b.dataset.mapLeg); }
    else if (b.dataset.editLeg) legDialog(find('legs', b.dataset.editLeg), null);
    else if (b.dataset.delLeg) remove('legs', find('legs', b.dataset.delLeg), 'this journey');
    else if (b.dataset.editItem) itemDialog(find('items', b.dataset.editItem), openTrip);
    else if (b.dataset.delItem) remove('items', find('items', b.dataset.delItem), 'this item');
    else if (b.dataset.pause != null) { paused = !paused; document.querySelectorAll('[data-pause]').forEach(function (x) { x.setAttribute('aria-pressed', String(paused)); x.textContent = paused ? 'Play animation' : 'Pause animation'; }); }
  });
  $('#trip-filter').addEventListener('change', renderTrips);
  $('#leg-mode-filter').innerHTML += MODES.map(function (m) { return '<option value="' + m.id + '">' + m.icon + ' ' + m.label + '</option>'; }).join('');
  $('#leg-mode-filter').addEventListener('change', renderLegs);
  $('#leg-when-filter').addEventListener('change', renderLegs);
  $('#leg-trip-filter').addEventListener('change', renderLegs);
  $('#cities').innerHTML = (window.TA_CITIES || []).map(function (c) { return '<option value="' + esc(c[0]) + '">'; }).join('');

  var tabs = Array.prototype.slice.call(document.querySelectorAll('#app [role="tab"]'));
  function selectTab(tab) { tabs.forEach(function (t) { var on = t === tab; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; $('#' + t.getAttribute('aria-controls')).hidden = !on; });
    if (window.TravelerAi.onTab) window.TravelerAi.onTab(tab.id); }
  // Logan 2026-12-11 09:47Z: "when i click on the trips tab, it should go back to the trips travel log page"
  document.addEventListener('click', function (e) { var a = e.target.closest('a[href="#app/trips"], #tab-trips'); if (!a || !openTrip) return; openTrip = null; catFilter = 'all'; renderTrips(); });
  tabs.forEach(function (t, i) { t.addEventListener('click', function () { selectTab(t); });
    t.addEventListener('keydown', function (e) { var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { var n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); selectTab(n); } }); });

  function download(name, text, type) { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
  $('#export-json').addEventListener('click', function () { download('traveler-ai-' + today() + '.json', JSON.stringify(db, null, 1), 'application/json'); });
  $('#export-csv').addEventListener('click', function () {
    var q = function (v) { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    var rows = [['trip', 'kind', 'sub-category', 'name', 'place', 'date', 'until', 'cost', 'currency', 'rating', 'notes']];
    db.items.forEach(function (i) { var t = find('trips', i.tripId) || {}; rows.push([t.name, catOf(i.category).one, (subOf(i) || { label: '' }).label, i.name, i.place, i.date, i.endDate, i.cost, i.currency, i.rating, i.notes]); });
    db.legs.forEach(function (l) { var t = find('trips', l.tripId) || {}; rows.push([t.name, 'Journey: ' + modeOf(l.mode).label, '', l.from + ' to ' + l.to, l.carrier, l.depart, l.arrive, l.cost, l.currency, '', l.notes]); });
    download('traveler-ai-items-' + today() + '.csv', rows.map(function (r) { return r.map(q).join(','); }).join('\r\n'), 'text/csv'); });
  $('#export-open').addEventListener('click', function () { var TA = window.TravelerAi, hasIcs = !!(TA.ics && TA.plan && TA.plan.tripEvents);
    var opt = function (k, title, what) { return '<button type="button" class="export-opt" data-export="' + k + '"><b>' + title + '</b><span>' + what + '</span></button>'; };
    openDialog('Export', '<div class="export-opts">' + opt('json', 'Everything (JSON)', 'Your whole log: a backup, or to move it to another device with Import (JSON).') +
      opt('csv', 'Trip items (CSV)', 'Every journey, stay, meal, activity and cost, for a spreadsheet.') +
      (hasIcs ? opt('ics', 'All trips to a calendar (.ics)', 'Every journey, stay and plan with check-in alarms, for Google, Apple or Outlook calendar.') : '') + '</div>', function () { return null; });
    $('#dlg-ok').textContent = 'Done'; });
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-export]'); if (!b) return; var k = b.dataset.export, TA = window.TravelerAi;
    if (k === 'json' || k === 'csv') $('#export-' + k).click();
    else if (k === 'ics') { var ev = []; db.trips.forEach(function (t) { ev = ev.concat(TA.plan.tripEvents(t)); }); if (TA.docs) ev = ev.concat(TA.docs.events(null)); download('traveler-ai-trips-' + today() + '.ics', TA.ics(ev.filter(function (x) { return x.date; }), 'Traveler Ai trips'), 'text/calendar'); }
    b.classList.add('done'); });
  $('#scan-pass').addEventListener('change', function (e) { var fs = Array.prototype.slice.call(e.target.files || []); e.target.value = ''; scanDialog(fs); });
  document.addEventListener('paste', function (e) {
    if (location.hash !== '#map' || dlg.open) return; var items = (e.clipboardData && e.clipboardData.files) || [];
    if (items.length) { e.preventDefault(); scanDialog(items); } });
  (function () {
    var page = document.getElementById('map'), over = $('#map-drop'), depth = 0; if (!page || !page.addEventListener) return;
    function files(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0; }
    page.addEventListener('dragenter', function (e) { if (!files(e)) return; e.preventDefault(); depth++; if (over) over.hidden = false; });
    page.addEventListener('dragover', function (e) { if (files(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    page.addEventListener('dragleave', function () { if (--depth <= 0) { depth = 0; if (over) over.hidden = true; } });
    page.addEventListener('drop', function (e) {
      if (!files(e)) return; e.preventDefault(); depth = 0; if (over) over.hidden = true;
      var fs = Array.prototype.slice.call(e.dataTransfer.files || []), csv = fs.filter(function (f) { return /\.(csv|tsv|txt)$/i.test(f.name) || /csv/.test(f.type); })[0];
      if (csv) { var r = new FileReader(); r.onload = function () { importCsvDialog(csv.name, r.result); }; r.readAsText(csv); } else scanDialog(fs);
    });
  })();
  var addMenu = $('#add-menu');
  if (addMenu && addMenu.addEventListener) {
    addMenu.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[role="menuitem"]')) setTimeout(function () { addMenu.open = false; }, 0); });
    document.addEventListener('click', function (e) { if (addMenu.open && e.target.closest && !e.target.closest('#add-menu')) addMenu.open = false; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && addMenu.open) { addMenu.open = false; var s = addMenu.querySelector('summary'); if (s) s.focus(); } });
  }
  $('#import-csv').addEventListener('change', function (e) { var f = e.target.files[0]; if (!f) return; var r = new FileReader();
    r.onload = function () { e.target.value = ''; importCsvDialog(f.name, r.result); }; r.readAsText(f); });
  $('#import-json').addEventListener('change', function (e) { var f = e.target.files[0]; if (!f) return; var r = new FileReader();
    r.onload = function () { try { var d = JSON.parse(r.result); if (!valid(d)) throw new Error('not a Traveler Ai export');
        if (!confirm('Replace the log on this device with "' + f.name + '"? What is there now moves to Archived on your Profile.')) return;
        var at = new Date().toISOString(), old = db; d = norm(d); d.archive = (old.archive || []).concat(d.archive || []); Object.keys(ARCH).forEach(function (k) { (old[k] || []).forEach(function (r) { stash(d, k, r, at); }); }); db = d; openTrip = null; save(); render(); } catch (err) { alert('That file could not be read as a Traveler Ai export.'); } e.target.value = ''; };
    r.readAsText(f); });
  $('#clear-all').addEventListener('click', function () { if (confirm('Archive every trip, journey and item in this profile? You can bring them back from Archived on your Profile.')) { var at = new Date().toISOString();
      Object.keys(ARCH).forEach(function (k) { (db[k] || []).forEach(function (r) { stash(db, k, r, at); }); }); var nb = norm(blank()); nb.archive = db.archive; db = nb; openTrip = null; save(); render(); } });
  document.addEventListener('click', function (e) { if (e.target.closest('[data-sample]')) $('#load-sample').click(); });
  $('#load-sample').addEventListener('click', function () {
    var y = new Date().getFullYear(), past = (y - 1) + '-', fut = (y + 1) + '-', t1 = uid(), t2 = uid();
    db.trips.push({ id: t1, name: 'Sample: Lisbon and Porto', destination: 'Lisbon', start: past + '05-10', end: past + '05-17', currency: 'EUR', notes: 'A sample trip to look around; delete it any time.' },
                  { id: t2, name: 'Sample: Spring in Kyoto', destination: 'Kyoto', start: fut + '04-02', end: fut + '04-09', currency: 'JPY', notes: 'A sample planned trip.' });
    db.legs.push({ id: uid(), tripId: t1, mode: 'flight', from: 'New York', to: 'Lisbon', depart: past + '05-10', departTime: '19:05', arrive: past + '05-11', carrier: 'Sample Air', ref: 'SA 123', distanceKm: String(estimate('New York', 'Lisbon')), distanceEstimated: true, cost: '640', currency: 'USD', notes: '' },
                 { id: uid(), tripId: t1, mode: 'train', from: 'Lisbon', to: 'Porto', depart: past + '05-14', departTime: '09:00', arrive: '', carrier: 'Intercity', ref: '', distanceKm: '274', distanceEstimated: false, cost: '35', currency: 'EUR', notes: '' },
                 { id: uid(), tripId: t1, mode: 'walk', from: 'Porto', to: 'Porto', depart: past + '05-15', departTime: '', arrive: '', carrier: 'Ribeira riverside walk', ref: '', distanceKm: '6', distanceEstimated: false, cost: '', currency: 'EUR', notes: '' },
                 { id: uid(), tripId: t2, mode: 'flight', from: 'New York', to: 'Osaka', depart: fut + '04-02', departTime: '12:30', arrive: fut + '04-03', carrier: 'Sample Air', ref: 'SA 88', distanceKm: String(estimate('New York', 'Osaka')), distanceEstimated: true, cost: '', currency: 'USD', notes: '' },
                 { id: uid(), tripId: t2, mode: 'train', from: 'Osaka', to: 'Kyoto', depart: fut + '04-03', departTime: '', arrive: '', carrier: 'JR line', ref: '', distanceKm: '', distanceEstimated: false, cost: '', currency: 'JPY', notes: '' },
                 { id: uid(), tripId: t2, mode: 'bicycle', from: 'Kyoto', to: 'Kyoto', depart: fut + '04-05', departTime: '', arrive: '', carrier: 'Canal ride', ref: '', distanceKm: '18', distanceEstimated: false, cost: '', currency: 'JPY', notes: '' },
                 { id: uid(), tripId: t2, mode: 'boat', from: 'Kyoto', to: 'Kyoto', depart: fut + '04-06', departTime: '', arrive: '', carrier: 'River boat', ref: '', distanceKm: '', distanceEstimated: false, cost: '', currency: 'JPY', notes: '' });
    db.legs[db.legs.length - 3].distanceKm = String(estimate('Osaka', 'Kyoto')); db.legs[db.legs.length - 3].distanceEstimated = true;
    var it = function (trip, category, name, place, date, cost, currency, rating, endDate) { db.items.push({ id: uid(), tripId: trip, category: category, name: name, place: place, date: date, endDate: endDate || '', cost: cost, currency: currency, rating: rating, notes: '' }); };
    it(t1, 'hotel', 'Sample guesthouse in Alfama', 'Lisbon', past + '05-11', '540', 'EUR', '4', past + '05-14'); it(t1, 'landmark', 'Belém Tower', 'Lisbon', past + '05-12', '10', 'EUR', '5');
    it(t1, 'restaurant', 'Seafood dinner', 'Lisbon', past + '05-12', '62', 'EUR', '5'); it(t1, 'food', 'Pastéis de nata', 'Belém', past + '05-12', '6', 'EUR', '5');
    it(t1, 'bar', 'Rooftop bar', 'Bairro Alto', past + '05-13', '24', 'EUR', '4'); it(t1, 'daytrip', 'Sintra day trip', 'Sintra', past + '05-13', '45', 'EUR', '5');
    it(t1, 'drink', 'Port tasting', 'Vila Nova de Gaia', past + '05-15', '20', 'EUR', '4'); it(t1, 'transport', 'Metro passes', 'Lisbon', past + '05-11', '18', 'EUR', '');
    it(t2, 'hotel', 'Sample ryokan', 'Kyoto', fut + '04-03', '120000', 'JPY', '', fut + '04-09'); it(t2, 'landmark', 'Fushimi Inari', 'Kyoto', fut + '04-04', '', 'JPY', '');
    it(t2, 'activity', 'Tea ceremony', 'Gion', fut + '04-05', '6000', 'JPY', ''); it(t2, 'daytrip', 'Nara day trip', 'Nara', fut + '04-07', '', 'JPY', '');
    save(); render(); });

  var paused = false, still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function setup(id) { var c = document.getElementById(id); if (!c || !window.MeeRova) return null; var w = c.width, h = c.height, r = Math.min(2, window.devicePixelRatio || 1);
    c.style.width = w + 'px'; c.style.height = h + 'px'; c.width = w * r; c.height = h * r; return { c: c, ctx: c.getContext('2d'), w: w, h: h, r: r }; }
  var hero = setup('rova-hero'), chat = setup('rova-chat'), t0 = performance.now(), frozen = 3.2, heroAct = { until: 0 };
  window.TravelerAiRovaHero = function (pose) { heroAct = { pose: pose, until: performance.now() + 6000 }; };
  function drawOne(v, t, scale, ox, oy, opts) { if (!v) return; var ctx = v.ctx; ctx.setTransform(v.r, 0, 0, v.r, 0, 0); ctx.clearRect(0, 0, v.w, v.h);
    ctx.save(); ctx.translate(ox, oy); ctx.scale(scale, scale); try { window.MeeRova.draw(ctx, t, 1, opts); } catch (e) { } ctx.restore(); }
  function frame(now) {
    var t = still ? frozen : (paused ? frozen : (now - t0) / 1000); if (!paused && !still) frozen = t;
    drawOne(hero, t, 1.22, 172, 400, now < heroAct.until ? { right: heroAct.pose } : {});
    if (chat && !$('#view-rova').hidden) { var sec = now / 1000, pose = sec < rovaPose.until ? rovaPose.right : 'ticket';
      drawOne(chat, t, .7, 92, 228, { right: pose, bubble: false, load: sec < rovaPose.until - 4 ? .7 : .1 }); }
    if (!still) requestAnimationFrame(frame); }
  var rc = document.getElementById('rova-chat'); if (rc) { rc.style.cursor = 'pointer'; rc.title = 'Press to pause or play Rova'; rc.addEventListener('click', function () { paused = !paused; }); }
  if (hero || chat) { if (still) { frame(performance.now()); document.addEventListener('click', function () { setTimeout(function () { frame(performance.now()); }, 0); }); } else requestAnimationFrame(frame); }

  save(); render(); profileChip();
})();
