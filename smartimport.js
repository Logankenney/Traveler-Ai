// Traveler Ai smart import (Rev 3, 2026-12-04, "Make Traveler AI 100x better").
// Paste a booking: the text of a confirmation email (a flight, a train, a ferry, a hotel) is read on the page for its
// routes, dates, times, flight or train numbers, booking reference, stay dates and total, and becomes journeys and stays
// after a preview. Import a calendar: an .ics file (Google, Apple or Outlook calendar, TripIt and the like) becomes
// journeys, stays and plans. Only those fields are kept: the pasted text itself is never saved, and nothing is sent.
// (Boarding pass scanning is a separate feature.)
(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext) return;
  function X() { return TA.ext(); }
  var AIR = window.TA_AIRPORTS || {};
  var MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  var CUR = { '$': 'USD', 'US$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY', 'C$': 'CAD', 'A$': 'AUD', 'CHF': 'CHF' };

  function iso(y, m, d) { if (y < 100) y += 2000; if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y > 1990 && y < 2100)) return ''; return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }
  // every date in a line, in the order written: 2025-05-12, 12 May 2025, May 12 2025, Mon 12 May, 12MAY25, 5/12/2025
  function dates(line, yearHint) { var out = [], m, re;
    re = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g; while ((m = re.exec(line))) out.push([m.index, iso(+m[1], +m[2], +m[3])]);
    re = /\b(\d{1,2})(?:st|nd|rd|th)?[ \-]?(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?,?[ \-]?(\d{2,4})?\b/gi; while ((m = re.exec(line))) out.push([m.index, iso(m[3] ? +m[3] : yearHint, MON[m[2].toLowerCase()], +m[1])]);
    re = /\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?,?(?: (\d{4}))?\b/gi; while ((m = re.exec(line))) out.push([m.index, iso(m[3] ? +m[3] : yearHint, MON[m[1].toLowerCase()], +m[2])]);
    re = /\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/g; while ((m = re.exec(line))) { var a = +m[1], b = +m[2]; out.push([m.index, a > 12 ? iso(+m[3], b, a) : iso(+m[3], a, b)]); }
    return out.filter(function (d) { return d[1]; }).sort(function (a, b) { return a[0] - b[0]; }).map(function (d) { return d[1]; }); }
  function time(line) { var m = line.match(/\b(\d{1,2})[:.h](\d{2})\s*(am|pm|a\.m\.|p\.m\.)?/i); if (!m) return ''; var h = +m[1];
    if (m[3]) { var pm = /p/i.test(m[3]); if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; } return h < 24 ? String(h).padStart(2, '0') + ':' + m[2] : ''; }
  function money(text) { var best = null, re = /(total|amount|grand total|price|paid|charged)[^\n\d$€£¥]{0,30}(US\$|C\$|A\$|[$€£¥]|[A-Z]{3})?\s?([\d.,]+\d)\s?([A-Z]{3})?/gi, m;
    while ((m = re.exec(text))) { var cur = CUR[m[2]] || (m[2] && /^[A-Z]{3}$/.test(m[2]) ? m[2] : '') || m[4] || '', raw = m[3];
      var n = /\d[.,]\d{3}[.,]\d{2}$/.test(raw) || /,\d{2}$/.test(raw) && raw.indexOf('.') >= 0 ? raw.replace(/\./g, '').replace(',', '.') : raw.replace(/,(?=\d{3}\b)/g, '').replace(',', '.');
      var v = parseFloat(n); if (isFinite(v) && v > 0 && (!best || /total/i.test(m[1]))) best = { cost: String(v), currency: cur }; }
    return best; }
  function bookingRef(text) { var m = text.match(/(?:confirmation|booking|reservation|record locator|pnr)(?:\s*(?:code|number|no\.?|reference|ref|#))?\s*[:#]?\s*([A-Z0-9]{5,8})\b/i); return m && /[A-Z]/.test(m[1]) && /\d|[A-Z]{6}/.test(m[1]) ? m[1].toUpperCase() : ''; }
  function guessMode(t) { t = t.toLowerCase(); if (/ferry|cruise|sailing|boat|vessel/.test(t)) return 'boat'; if (/\btrain\b|rail|eurostar|amtrak|shinkansen|coach \d|platform|carriage/.test(t)) return 'train';
    if (/car rental|rent a car|pick-?up location|hertz|avis|sixt|enterprise/.test(t)) return 'car'; if (/flight|airline|boarding|terminal|gate|airport|baggage/.test(t)) return 'flight'; return ''; }
  function cityOf(s) { var x = X(); s = String(s || '').trim(); var code = (s.match(/\(([A-Z]{3})\)/) || s.match(/^([A-Z]{3})$/) || [])[1]; if (code && AIR[code]) return AIR[code];
    var p = x.place(s) || x.place(s.split(',')[0]) || x.place(s.replace(/\s*\(.*?\)\s*/g, ' ').trim()); return p ? p[0] : s.replace(/\s*\(.*?\)\s*/g, ' ').trim().slice(0, 80); }

  // ---- the text of a booking -> journeys and stays ---------------------------------------------------------------
  // future or past (TA-PAGE-10, x.phase, the one rule): an upcoming booking is planned, its price "booked", and the
  // reminders and packing list follow from it; one already travelled is done, its price the actual cost, ready to rate
  function phaseTag(x, d) { var L = TA.lists && TA.lists(); if (d && L && L.phaseHead) return L.phaseHead(d);   // the site's header, the same rule
    var f = (x.phase ? x.phase(d) : (d >= x.today() ? 'future' : 'past')) === 'future';
    return '<span class="pill ' + (f ? 'upcoming' : 'past') + '">' + (f ? 'Upcoming' : 'Past') + '</span> <span class="small">' + (f ? 'check-in reminder and packing' : 'actual cost, rate it after') + '</span>'; }
  function costKind(x, d) { return (x.phase ? x.phase(d) : 'past') === 'future' ? 'booked' : 'actual'; }
  function readBooking(text) { text = String(text || '').replace(/\r/g, '').slice(0, 60000); var lines = text.split('\n'), out = [], seen = {}, yr = new Date().getFullYear();
    var yHint = (text.match(/\b(20\d\d)\b/) || [])[1] ? +text.match(/\b(20\d\d)\b/)[1] : yr, mode = guessMode(text), ref = bookingRef(text);
    function near(i, fn) { for (var k = 0; k <= 4; k++) { var a = lines[i + k] != null ? fn(lines[i + k]) : null; if (a && a.length !== 0) return a; var b = k && lines[i - k] != null ? fn(lines[i - k]) : null; if (b && b.length !== 0) return b; } return null; }
    function flightNo(l) { var m = l.match(/\b([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{1,4})\b(?!\s?(?:kg|km|mi|h\b|min))/); return m && !/^(AM|PM)$/.test(m[1]) && /flight|flug|vol|vuelo|\b[A-Z]{2}\s?\d{2,4}\b/i.test(l) ? m[1] + ' ' + m[2] : ''; }
    function push(leg) { var k = [leg.from, leg.to, leg.depart].join('|').toLowerCase(); if (!leg.from || !leg.to || !leg.depart || seen[k] || leg.from.toLowerCase() === leg.to.toLowerCase()) return; seen[k] = 1; out.push(leg); }
    // routes written as codes: "JFK → LHR", "JFK-LHR", "JFK to LHR"; or two "(XXX)" airport codes in a block
    lines.forEach(function (l, i) { var m, re = /\b([A-Z]{3})\b\s*(?:→|->|–|—|-|>|to)\s*\b([A-Z]{3})\b/g, found = false;
      while ((m = re.exec(l))) { if (!AIR[m[1]] && !AIR[m[2]] && !/flight|airport/i.test(text)) continue; found = true;
        push({ kind: 'leg', mode: mode === 'train' || mode === 'boat' ? mode : 'flight', from: AIR[m[1]] || m[1], to: AIR[m[2]] || m[2], depart: (near(i, function (s) { return dates(s, yHint); }) || [])[0] || '', departTime: near(i, time) || '', ref: near(i, flightNo) || ref, carrier: '' }); }
      if (found) return;
      var codes = []; for (var k = i; k < Math.min(lines.length, i + 4); k++) { var mm, rc = /\(([A-Z]{3})\)/g; while ((mm = rc.exec(lines[k]))) codes.push([k, mm[1]]); }
      var sameLine = codes.length >= 2 && codes[0][0] === i && codes[1][0] === i;
      if (/\(([A-Z]{3})\)/.test(l) && codes.length >= 2 && codes[0][0] === i && (sameLine || /dep|from|origin|leave|depart/i.test(l + (lines[i - 1] || '')))) {
        push({ kind: 'leg', mode: 'flight', from: AIR[codes[0][1]] || codes[0][1], to: AIR[codes[1][1]] || codes[1][1], depart: (near(i, function (s) { return dates(s, yHint); }) || [])[0] || '', departTime: time(l) || near(i, time) || '', ref: near(i, flightNo) || ref, carrier: '' }); } });
    // routes written as places: "from Paris to London", "Paris Gare du Nord → London St Pancras"
    lines.forEach(function (l, i) { var m = l.match(/\bfrom\s+([A-Z][A-Za-zÀ-ÿ .'\-]{1,40}?)\s+to\s+([A-Z][A-Za-zÀ-ÿ .'\-]{1,40}?)(?=\s*[,.;\n(]|\s+(?:on|at|departs?|leaving)\b|\s*$)/) || l.match(/^\s*([A-Z][A-Za-zÀ-ÿ .'\-]{2,40}?)\s*(?:→|->|—)\s*([A-Z][A-Za-zÀ-ÿ .'\-]{2,40}?)\s*$/);
      if (!m || /^[A-Z]{3}$/.test(m[1])) return; var d = (dates(l, yHint)[0]) || (near(i, function (s) { return dates(s, yHint); }) || [])[0] || '';
      push({ kind: 'leg', mode: mode || 'train', from: cityOf(m[1]), to: cityOf(m[2]), depart: d, departTime: time(l) || near(i, time) || '', ref: (mode === 'flight' ? near(i, flightNo) : '') || ref, carrier: '' }); });
    // a stay: check-in and check-out dates, the property's name, the total
    var ci = text.match(/check[\s-]?in(?: date)?\s*[:\-]?\s*([^\n]{4,60})/i), co = text.match(/check[\s-]?out(?: date)?\s*[:\-]?\s*([^\n]{4,60})/i);
    if (ci && co && dates(ci[1], yHint)[0] && dates(co[1], yHint)[0]) {
      var name = (text.match(/(?:hotel|property|accommodation|stay|your stay at|reservation at)\s*[:\-]?\s*([^\n]{3,70})/i) || [])[1] || (lines.filter(function (l) { return /\b(hotel|inn|resort|hostel|ryokan|suites?|lodge|apartments?|guesthouse|b&b)\b/i.test(l) && l.length < 80; })[0] || 'Stay');
      var where = (text.match(/(?:address|location)\s*[:\-]?\s*([^\n]{4,100})/i) || [])[1] || '';
      var price = money(text) || {};
      out.push({ kind: 'hotel', name: name.trim().replace(/^(at|the)\s+/i, 'The ').slice(0, 80), place: where.trim().slice(0, 120), date: dates(ci[1], yHint)[0], endDate: dates(co[1], yHint)[0], cost: price.cost || '', currency: price.currency || '', ref: ref }); }
    var pr = money(text); if (pr && out.length && !out.some(function (o) { return o.cost; })) { var lg = out.filter(function (o) { return o.kind === 'leg'; }); if (lg.length === 1) { lg[0].cost = pr.cost; lg[0].currency = pr.currency; } }
    out.forEach(function (o) { if (ref && o.ref !== ref) o.booking = ref; });
    return out; }

  // ---- a calendar file -> journeys, stays and plans --------------------------------------------------------------
  function readIcs(text) { var raw = String(text || '').replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/), ev = [], cur = null;
    raw.forEach(function (l) { if (l === 'BEGIN:VEVENT') cur = {}; else if (l === 'END:VEVENT') { if (cur) ev.push(cur); cur = null; }
      else if (cur) { var i = l.indexOf(':'); if (i > 0) { var k = l.slice(0, i).split(';')[0].toUpperCase(); cur[k] = l.slice(i + 1).replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1'); } } });
    var day = function (v) { var m = String(v || '').match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?(Z)?/); if (!m) return null;
      if (m[6]) { var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0))); return { date: iso(d.getFullYear(), d.getMonth() + 1, d.getDate()), time: String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') }; }
      return { date: iso(+m[1], +m[2], +m[3]), time: m[4] ? m[4] + ':' + m[5] : '' }; };
    var out = [];
    ev.slice(0, 2000).forEach(function (e) { var s = day(e.DTSTART), en = day(e.DTEND); if (!s || !s.date) return; var sum = String(e.SUMMARY || '').slice(0, 200), all = sum + ' ' + (e.DESCRIPTION || '') + ' ' + (e.LOCATION || '');
      var codes = sum.match(/\b([A-Z]{3})\b\s*(?:→|->|–|—|-|to)\s*\b([A-Z]{3})\b/), route = sum.match(/\b(?:from\s+)?([A-Z][A-Za-zÀ-ÿ .'\-]{1,40}?)\s+(?:to|→|->)\s+([A-Z][A-Za-zÀ-ÿ .'\-]{1,40})\b/), md = guessMode(all);
      if (codes && (AIR[codes[1]] || AIR[codes[2]] || md === 'flight')) out.push({ kind: 'leg', mode: md === 'train' || md === 'boat' ? md : 'flight', from: AIR[codes[1]] || codes[1], to: AIR[codes[2]] || codes[2], depart: s.date, departTime: s.time, ref: (sum.match(/\b([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{1,4})\b/) || [''])[0], carrier: '' });
      else if (md && md !== 'car' && route) { var fr = /^(flight|train|ferry|boat|sailing|drive|trip)$/i.test(route[1].trim()) ? (e.LOCATION ? cityOf(e.LOCATION) : '') : cityOf(route[1].replace(/^(flight|train|ferry)\s+/i, ''));
        if (fr) out.push({ kind: 'leg', mode: md, from: fr, to: cityOf(route[2]), depart: s.date, departTime: s.time, ref: (sum.match(/\b([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{1,4})\b/) || [''])[0], carrier: '' }); }
      else if (/hotel|check[\s-]?in|stay at|airbnb|lodging|accommodation|ryokan|hostel/i.test(all) && en && en.date > s.date) out.push({ kind: 'hotel', name: sum.replace(/^(check[\s-]?in:?|stay at|hotel:?)\s*/i, '').slice(0, 80) || 'Stay', place: String(e.LOCATION || '').slice(0, 120), date: s.date, endDate: en.date, cost: '', currency: '' });
      else out.push({ kind: /restaurant|dinner|lunch|breakfast|reservation at/i.test(all) ? 'restaurant' : /tour|day trip|excursion/i.test(all) ? 'daytrip' : /museum|temple|tower|cathedral|palace|castle|park/i.test(all) ? 'landmark' : 'activity',
        name: sum.slice(0, 80) || 'Plan', place: String(e.LOCATION || '').slice(0, 120), date: s.date, endDate: en && en.date > s.date && !/T/.test(e.DTEND || '') ? '' : '', cost: '', currency: '' }); });
    var seen = {}; return out.filter(function (r) { var k = r.kind === 'leg' ? [r.depart, r.to].join('|') : [r.kind, r.name, r.date].join('|'); if (seen[k]) return false; seen[k] = 1; return true; }); }

  // ---- the preview, then into the log ------------------------------------------------------------------------------
  function preview(rows, source, intro) { var x = X(), esc = x.esc;
    if (!rows.length) { x.openDialog('Nothing found', '<p>Traveler Ai could not find a journey or a stay in ' + esc(source) + '. Try pasting the whole confirmation email, or add it by hand.</p>', function () { return null; }); return; }
    var ds = rows.map(function (r) { return r.depart || r.date; }).filter(Boolean).sort(), dest = (rows.filter(function (r) { return r.kind === 'leg'; })[0] || {}).to || '';
    var match = x.db.trips.filter(function (t) { return t.start && t.end && ds[0] >= TA.plan.addDays(t.start, -3) && ds[0] <= TA.plan.addDays(t.end, 3); })[0];
    var tripOpts = x.db.trips.map(function (t) { return '<option value="' + esc(t.id) + '"' + (match && match.id === t.id ? ' selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '<option value="__new"' + (match ? '' : ' selected') + '>A new trip, named below</option>' + '<option value="">(no trip: journeys only)</option>';
    x.openDialog('Add from ' + source, '<p class="hint">' + esc(intro) + ' Untick anything that is wrong; you can edit each one after.</p><div class="table-wrap"><table><thead><tr><th></th><th>What</th><th>Details</th><th>When</th><th>Upcoming or past</th></tr></thead><tbody>' +
      rows.map(function (r, i) { var m = r.kind === 'leg' ? x.modeOf(r.mode) : x.catOf(r.kind);
        return '<tr><td><input type="checkbox" name="keep' + i + '" value="1" checked aria-label="Add this"></td><td>' + m.icon + ' ' + esc(r.kind === 'leg' ? m.label : m.one) + '</td><td>' +
          esc(r.kind === 'leg' ? r.from + ' → ' + r.to + (r.ref ? ' · ' + r.ref : '') : r.name + (r.place ? ' · ' + r.place : '')) + (r.cost ? ' · ' + esc(x.money(x.num(r.cost), r.currency || 'USD', r.date || r.depart || true)) : '') + '</td><td>' +
          esc(x.fmtDate(r.depart || r.date) + (r.departTime ? ' ' + r.departTime : '') + (r.endDate ? ' to ' + x.fmtDate(r.endDate) : '')) + '</td><td>' + phaseTag(x, r.depart || r.date) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      '<div class="two">' + x.field('trip', 'Put them in', 'select', tripOpts) + x.field('tripName', 'New trip name', 'text', dest ? 'Trip to ' + dest : 'Imported trip', 'maxlength="80"') + '</div>',
      function (f) { var keep = rows.filter(function (r, i) { var el = document.querySelector('#dlg-body [name="keep' + i + '"]'); return el && el.checked; }); if (!keep.length) return 'Tick at least one row.';
        var tid = f.trip; if (tid === '__new') { var ks = keep.map(function (r) { return r.endDate || r.depart || r.date; }).concat(keep.map(function (r) { return r.depart || r.date; })).filter(Boolean).sort();
          tid = x.uid(); x.db.trips.push({ id: tid, name: (f.tripName || 'Imported trip').slice(0, 80), destination: dest, start: ks[0] || '', end: ks[ks.length - 1] || '', currency: 'USD', notes: 'Added from ' + source + '.' }); }
        var trip = x.db.trips.filter(function (t) { return t.id === tid; })[0] || {};
        keep.forEach(function (r) { var cur = (r.currency || trip.currency || 'USD').toUpperCase();
          if (r.kind === 'leg') { var e = x.estimate(r.from, r.to); x.db.legs.push({ id: x.uid(), tripId: tid || '', mode: r.mode, from: r.from, to: r.to, depart: r.depart, departTime: r.departTime || '', arrive: '', carrier: r.carrier || '', ref: r.ref || '',
            distanceKm: e == null ? '' : String(e), distanceEstimated: e != null, cost: r.cost || '', currency: cur, costKind: r.cost ? costKind(x, r.depart) : '', notes: 'Added from ' + source + '.' + (r.booking ? ' Booking ' + r.booking + '.' : '') }); }
          else if (tid) x.db.items.push({ id: x.uid(), tripId: tid, category: r.kind, name: r.name, place: r.place || '', date: r.date || '', endDate: r.endDate || '', cost: r.cost || '', currency: cur, costKind: r.cost ? costKind(x, r.date) : '', rating: '', notes: r.ref ? 'Booking ' + r.ref : '' }); });
        if (tid) setTimeout(function () { x.openTrip(tid); }, 0); });
    document.getElementById('dlg-ok').textContent = 'Add'; }

  function pasteDialog() { var x = X();
    x.openDialog('Paste a booking', '<p class="hint">Copy the text of a confirmation email (a flight, train, ferry or hotel) and paste it here. Traveler Ai reads the route, dates, times, flight or train number, booking reference and total on this page, and keeps only those. The pasted text is not saved or sent anywhere.</p>' +
      '<label class="field">Booking text<textarea name="text" rows="10" placeholder="e.g. Your flight BA 178, New York (JFK) to London (LHR), 12 May 2026 at 19:30 …"></textarea></label>',
      function (f) { var rows = readBooking(f.text); setTimeout(function () { preview(rows, 'the pasted booking', 'Found ' + rows.length + ' thing' + (rows.length === 1 ? '' : 's') + ' in the text.'); }, 60); });
    document.getElementById('dlg-ok').textContent = 'Read it'; }

  document.addEventListener('click', function (e) { var b = e.target.closest('#smart-paste'); if (b) pasteDialog(); });
  var ics = document.getElementById('import-ics');
  if (ics) ics.addEventListener('change', function (e) { var f = e.target.files[0]; if (!f) return; var r = new FileReader();
    r.onload = function () { e.target.value = ''; var rows = readIcs(r.result); preview(rows, f.name, 'Found ' + rows.length + ' event' + (rows.length === 1 ? '' : 's') + ' Traveler Ai can use in ' + f.name + '.'); }; r.readAsText(f); });
  TA.smart = { readBooking: readBooking, readIcs: readIcs, preview: preview, dates: dates, time: time, money: money, bookingRef: bookingRef };
})();
