// Traveler Ai documents and reminders (Rev 3, 2026-12-04, "Make Traveler AI 100x better").
// The Reminders tab: dates a traveller must not miss (passport and licence expiry, visas, insurance, vaccinations,
// free-cancellation deadlines, anything else), kept as a title and a date only, never a document number; plus reminders
// Traveler Ai works out from the log (online check-in, a trip a few days off, the passport six-month rule, packing not
// done). They can go to the traveller's own calendar as an .ics file with alarms, and show as a notice on this device
// while the page is open, if the traveller allows it. Nothing is sent anywhere.
// The travel papers on the profile (papers.js: passport, TSA PreCheck, Global Entry, other clearances, visas) join in the
// same way: their renewals are worked out from their dates, and the passport's date feeds the six-month check.
(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext) return;
  function X() { return TA.ext(); }
  function $(s, el) { return (el || document).querySelector(s); }
  var root = $('#reminders'); if (!root) return;
  var KINDS = [{ id: 'passport', label: 'Passport expires', icon: '🛂', lead: 180 }, { id: 'visa', label: 'Visa or entry approval', icon: '📄', lead: 30 },
    { id: 'insurance', label: 'Travel insurance', icon: '🛟', lead: 14 }, { id: 'vaccine', label: 'Vaccination or health check', icon: '💉', lead: 42 },
    { id: 'licence', label: 'Driving licence expires', icon: '🪪', lead: 60 }, { id: 'cancel', label: 'Free cancellation ends', icon: '⏳', lead: 3 },
    { id: 'custom', label: 'Something else', icon: '🔔', lead: 7 }];
  var kindOf = function (id) { return KINDS.filter(function (k) { return k.id === id; })[0] || KINDS[KINDS.length - 1]; };
  // a long run of digits, or a card-like number: Traveler Ai keeps no document or card numbers
  var NUMBERISH = /\d[\d \-]{7,}\d|\b[A-Z]{1,2}\d{6,9}\b/;

  function addDays(d, n) { var t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() + n); return t.toISOString().slice(0, 10); }
  function passportDates() { return X().db.reminders.filter(function (r) { return r.kind === 'passport' && r.date && !r.done; }).map(function (r) { return r.date; })
    .concat(TA.papers && TA.papers.dates ? TA.papers.dates('passport') : []).sort(); }   // a passport reminder, or the passport in the profile's travel papers
  function passportIssues(t) { var x = X(), P = TA.plan, out = []; if (!P || !P.international(t)) return out;
    var ends = t.end || (P.span(t) || {}).to; var ds = passportDates();
    if (!ds.length) out.push('An international trip and no passport date yet: add when your passport expires (your Passport, under Travel papers, or Reminders), so Traveler Ai can check the six-month rule.');
    else if (ends && ds[ds.length - 1] < addDays(ends, 182)) out.push('Your passport expires ' + x.fmtDate(ds[ds.length - 1]) + ', less than six months after this trip ends (' + x.fmtDate(ends) + '). Many countries refuse entry: renew it first.');
    return out; }
  // reminders worked out from the log, never stored
  function derived() { var x = X(), td = x.today(), out = [], P = TA.plan;
    x.db.legs.forEach(function (l) { if (l.mode !== 'flight' || !l.depart || l.depart < td) return; var d = x.daysBetween(td, l.depart); if (d > 30) return;
      out.push({ auto: true, key: 'checkin-' + l.id, icon: '✈', title: 'Online check-in for ' + l.from + ' → ' + l.to + (l.ref ? ' (' + l.ref + ')' : ''), date: addDays(l.depart, -1), note: 'Usually opens 24 hours before departure' + (l.departTime ? ' (' + l.departTime + ')' : '') + '.' }); });
    x.db.trips.forEach(function (t) { if (!t.start || t.start < td) return; var d = x.daysBetween(td, t.start); if (d > 14) return;
      out.push({ auto: true, key: 'start-' + t.id, icon: '🧳', title: t.name + ' starts in ' + d + ' day' + (d === 1 ? '' : 's') + ': run the trip check', date: t.start, trip: t.id, act: 'check' });
      if (P) { var cs = P.checksOf(t), left = cs.filter(function (c) { return !c.done; }).length; if (d <= 4 && (!cs.length || left))
        out.push({ auto: true, key: 'pack-' + t.id, icon: '🎒', title: cs.length ? left + ' thing' + (left === 1 ? '' : 's') + ' still to pack for ' + t.name : 'Make a packing list for ' + t.name, date: addDays(t.start, -1), trip: t.id, act: 'pack' }); }
      passportIssues(t).forEach(function (m) { out.push({ auto: true, key: 'pp-' + t.id, icon: '🛂', title: m, date: td, trip: t.id, warn: true }); }); });
    // Logan 2026-12-06 03:56Z: reminders for check-ins, leave times, visa submissions and the like
    var hm = function (t, m) { var a = String(t || '').split(':'), v = (+a[0]) * 60 + (+a[1] || 0) - m, dd = 0; while (v < 0) { v += 1440; dd--; } return { t: String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'), d: dd }; };
    var tripOf = function (id) { return x.db.trips.filter(function (t) { return t.id === id; })[0]; }, intl = function (t) { return t && P && P.international(t); };
    x.db.legs.forEach(function (l) { if (!l.depart || l.depart < td || !l.departTime || x.daysBetween(td, l.depart) > 30) return; var t = tripOf(l.tripId), r = l.from + ' → ' + l.to + (l.ref ? ' (' + l.ref + ')' : '');
      var lead = l.mode === 'flight' ? (intl(t) ? 180 : 120) + 45 : l.mode === 'boat' ? 90 : l.mode === 'train' || l.mode === 'bus' ? 45 : 0; if (!lead) return; var w = hm(l.departTime, lead);
      out.push({ auto: true, key: 'leave-' + l.id, icon: '🚕', title: 'Leave by ' + w.t + ' for ' + (l.mode === 'flight' ? 'the airport: ' : l.mode === 'boat' ? 'the ferry: ' : 'the station: ') + r, date: addDays(l.depart, w.d), trip: l.tripId,
        note: l.mode === 'flight' ? (intl(t) ? 'Three hours before an international flight' : 'Two hours before a domestic flight') + ', plus 45 minutes to get there. Leaves at ' + l.departTime + '.' : 'Leaves at ' + l.departTime + '.' }); });
    x.db.items.forEach(function (i) { if (i.category !== 'hotel' || !i.date) return; var nm = i.name || 'your stay';
      if (i.date >= td && x.daysBetween(td, i.date) <= 30) out.push({ auto: true, key: 'in-' + i.id, icon: '🛎️', title: 'Check in at ' + nm, date: i.date, trip: i.tripId, note: (i.place ? i.place + ' · ' : '') + 'Check-in is usually from 3 PM; tell the hotel if you arrive late.' });
      if (i.endDate && i.endDate >= td && x.daysBetween(td, i.endDate) <= 30) out.push({ auto: true, key: 'out-' + i.id, icon: '🧳', title: 'Check out of ' + nm, date: i.endDate, trip: i.tripId, note: 'Check-out is usually by 11 AM.' }); });
    // entry permissions to apply for before going: a reminder six weeks ahead, unless a visa reminder for the trip is already in
    var EA = { US: 'an ESTA (or a visa)', GB: 'a UK ETA (or a visa)', CA: 'an eTA if you fly in (or a visa)', AU: 'an ETA or eVisitor visa', NZ: 'an NZeTA (or a visa)', KR: 'a K-ETA (or a visa)', LK: 'an ETA', IN: 'an e-Visa', KH: 'an e-Visa', VN: 'an e-Visa', TR: 'an e-Visa, if your passport needs one', EG: 'an e-Visa', KE: 'an eTA' };
    x.db.trips.forEach(function (t) { if (!t.start || t.start < td || x.daysBetween(td, t.start) > 120 || !intl(t)) return;
      if (x.db.reminders.some(function (r) { return r.kind === 'visa' && r.tripId === t.id; })) return; var home = P.homeCountry(), cs = P.countriesOf(t).filter(function (c) { return c.code !== home; });
      var named = cs.filter(function (c) { return EA[c.code]; }), by = addDays(t.start, -42); if (by < td) by = td;
      out.push({ auto: true, key: 'visa-' + t.id, icon: '📄', title: 'Visa or entry approval for ' + t.name + ': check and apply', date: by, trip: t.id, act: 'check',
        note: (named.length ? named.map(function (c) { return c.country + ' asks many visitors for ' + EA[c.code]; }).join('; ') + '. ' : 'Check ' + cs.map(function (c) { return c.country; }).join(', ') + ' for your passport. ') + 'Apply only on the official government site; approvals can take days or weeks. Add a visa reminder with your own date to replace this one.' }); });
    if (TA.papers && TA.papers.reminders) { try { out = out.concat(TA.papers.reminders()); } catch (e) { /* the log's own reminders still show */ } }
    var gone = {}; x.db.reminders.forEach(function (r) { if (r.autoKey) gone[r.autoKey] = 1; });
    out.forEach(function (r) { if (!r.key) r.key = (r.icon + r.title + (r.trip || '')).replace(/\s+/g, ' ').slice(0, 120); });
    return out.filter(function (r) { return !gone[r.key]; }); }
  function stored() { var x = X(); return x.db.reminders.filter(function (r) { return !r.autoKey; }).map(function (r) { var k = kindOf(r.kind), trip = x.db.trips.filter(function (t) { return t.id === r.tripId; })[0];
    return { id: r.id, icon: k.icon, title: r.title || k.label, kind: k, date: r.date, note: r.notes, done: !!r.done, trip: trip && trip.id, tripName: trip && trip.name, alertOn: r.date ? addDays(r.date, -k.lead) : '' }; }); }
  function all() { return stored().concat(derived()).sort(function (a, b) { return (a.done - b.done) || (a.date || '9').localeCompare(b.date || '9'); }); }
  function due(days) { var x = X(), td = x.today(), lim = addDays(td, days == null ? 14 : days);
    return all().filter(function (r) { return !r.done && r.date && ((r.alertOn && r.alertOn <= lim) || r.date <= lim); }); }
  function when(r) { var x = X(), d = x.daysBetween(x.today(), r.date); return d < 0 ? (-d) + ' day' + (d === -1 ? '' : 's') + ' ago' : d === 0 ? 'today' : d === 1 ? 'tomorrow' : 'in ' + d + ' days'; }

  function render() { var x = X(), esc = x.esc, list = all(), td = x.today();
    root.innerHTML = '<div class="toolbar"><button class="btn" data-act="new">Add a reminder</button><button class="btn ghost" data-act="ics">Add all to my calendar (.ics)</button>' +
      ('Notification' in window && Notification.permission !== 'granted' && Notification.permission !== 'denied' ? '<button class="btn ghost" data-act="notify">Notify me on this device</button>' : '') + '</div>' +
      '<p class="small">Dates only: never type a passport, visa, licence or card number here. Traveler Ai keeps no document numbers.</p>' +
      (list.length ? '<div class="list">' + list.map(function (r) { var soon = !r.done && r.date && (r.date <= addDays(td, 14) || (r.alertOn && r.alertOn <= td)), late = !r.done && r.date && r.date < td;
        return '<div class="row rem' + (r.done ? ' done' : '') + (late ? ' late' : soon ? ' soon' : '') + (r.warn ? ' late' : '') + '"><span class="ico" aria-hidden="true">' + r.icon + '</span><div><span class="title">' + esc(r.title) + '</span>' +
          (r.auto ? ' <span class="pill">' + (r.src === 'profile' ? 'from your travel papers' : 'from your log') + '</span>' : '') + (late ? ' <span class="pill past">passed</span>' : soon ? ' <span class="pill upcoming">soon</span>' : '') + '<br><span class="meta">' +
          esc([r.date ? x.fmtDate(r.date) + ' (' + when(r) + ')' : 'no date', r.tripName ? 'Trip: ' + r.tripName : '', r.kind && r.alertOn && !r.done ? 'reminds you from ' + x.fmtDate(r.alertOn) : ''].filter(Boolean).join(' · ')) + '</span>' +
          (r.note ? '<br><span class="meta">' + esc(r.note) + '</span>' : '') + '</div><span class="acts">' +
          (r.auto ? (r.act === 'papers' ? '<button class="btn small" data-papers="1">Open</button>' : r.act && r.trip ? '<button class="btn small" data-go="' + esc(r.trip) + '" data-sec="' + esc(r.act) + '">Open</button>' : '') + '<button class="btn small ghost" data-auto-done="' + esc(r.key) + '">Done</button>' :
            '<button class="btn small ghost" data-done="' + esc(r.id) + '">' + (r.done ? 'Undo' : 'Done') + '</button><button class="btn small ghost" data-edit="' + esc(r.id) + '">Edit</button><button class="btn small ghost" data-del="' + esc(r.id) + '">Delete</button>') + '</span></div>'; }).join('') + '</div>'
        : '<div class="empty">No reminders yet. Add your passport\'s expiry date to start: Traveler Ai then checks the six-month rule for every trip abroad.</div>'); }

  function dialog(r) { var x = X(), isNew = !r; r = r || { kind: 'passport', title: '', date: '', tripId: '', notes: '' };
    var tripOpts = '<option value="">(any trip)</option>' + x.db.trips.map(function (t) { return '<option value="' + x.esc(t.id) + '"' + (t.id === r.tripId ? ' selected' : '') + '>' + x.esc(t.name) + '</option>'; }).join('');
    x.openDialog(isNew ? 'Add a reminder' : 'Edit reminder',
      '<div class="two">' + x.field('kind', 'What', 'select', x.opts(KINDS, r.kind)) + x.field('date', 'Date', 'date', r.date, 'required') + '</div>' +
      x.field('title', 'Title (optional)', 'text', r.title, 'maxlength="80" placeholder="e.g. My passport, Japan e-visa"') + x.field('tripId', 'Trip', 'select', tripOpts) +
      x.field('notes', 'Notes (no document numbers)', 'textarea', r.notes) + '<p class="hint">The reminder starts ahead of the date: six months for a passport, a month for a visa, two weeks for insurance.</p>',
      function (d) { if (!d.date) return 'Give the date.'; if (NUMBERISH.test(d.title + ' ' + d.notes)) return 'That looks like a document or card number. Leave it out: Traveler Ai keeps dates, not numbers.';
        var rec = { kind: d.kind, title: d.title.slice(0, 80), date: d.date, tripId: d.tripId, notes: d.notes.slice(0, 500) };
        if (isNew) { rec.id = x.uid(); rec.done = false; x.db.reminders.push(rec); } else Object.assign(r, rec); }); }
  function events(t) { var x = X(); return all().filter(function (r) { return r.date && !r.done && (!t || !r.trip || r.trip === t.id) && !(r.auto && (/check-in/i.test(r.title) || /^(in|out)-/.test(r.key || ''))); }).map(function (r, i) {
    var lead = r.kind ? r.kind.lead : 1; return { uid: 'rem-' + (r.id || i + '-' + r.date), title: r.icon + ' ' + r.title, date: r.date, note: r.note || 'Traveler Ai reminder',
      alarms: [['-P' + Math.min(lead, 60) + 'D', r.title], ['-P1D', r.title]] }; }); }
  function notifyDue() { if (!('Notification' in window) || Notification.permission !== 'granted') return; var x = X(), k = 'traveler-ai.notified', td = x.today();
    try { if (localStorage.getItem(k) === td) return; localStorage.setItem(k, td); } catch (e) { return; }
    var d = due(3); if (d.length) try { new Notification('Traveler Ai · ' + d.length + ' reminder' + (d.length === 1 ? '' : 's'), { body: d.slice(0, 3).map(function (r) { return r.title + ' (' + when(r) + ')'; }).join('\n'), icon: 'favicon.svg' }); } catch (e) { /* not allowed here */ } }
  // the badge: reminders due in the next 7 days, or passed and not done (Logan 03:56Z); also on the installed app's icon
  function badge() { var b = document.getElementById('tab-reminders'), n = due(7).length, late = due(0).filter(function (r) { return r.date < X().today(); }).length; if (!b) return;
    b.innerHTML = 'Reminders' + (n ? ' <span class="badge rem-badge' + (late ? ' late' : '') + '" aria-label="' + n + ' due soon">' + (n > 99 ? '99+' : n) + '</span>' : '');
    var nav = document.querySelector('nav.primary a[href="#app/trips"]');   // the header's way into the app (Open the app left it, Logan 09:53Z) if (nav) { var nb = nav.querySelector('.rem-badge'); if (n && !nb) nav.insertAdjacentHTML('beforeend', ' <span class="badge rem-badge" aria-label="' + n + ' reminders due soon"></span>'); else if (!n && nb) nb.remove(); nb = nav.querySelector('.rem-badge'); if (nb) { nb.textContent = n > 99 ? '99+' : n; nb.classList.toggle('late', !!late); } }
    try { if (navigator.setAppBadge) { if (n) navigator.setAppBadge(n); else navigator.clearAppBadge(); } } catch (e) { /* not installed */ } }

  root.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; var x = X(), find = function (id) { return x.db.reminders.filter(function (r) { return r.id === id; })[0]; };
    if (b.dataset.act === 'new') dialog(null);
    else if (b.dataset.act === 'ics') x.download('traveler-ai-reminders.ics', TA.ics ? TA.ics(events(null), 'Traveler Ai reminders') : '', 'text/calendar');
    else if (b.dataset.act === 'notify') Notification.requestPermission().then(function () { render(); notifyDue(); });
    else if (b.dataset.done) { var r = find(b.dataset.done); if (r) { r.done = !r.done; x.save(); x.render(); } }
    else if (b.dataset.autoDone) { var k = b.dataset.autoDone; x.db.reminders.push({ id: x.uid(), kind: 'custom', title: 'Done', date: x.today(), done: true, autoKey: k.slice(0, 200) }); x.save(); x.render(); }
    else if (b.dataset.edit) dialog(find(b.dataset.edit));
    else if (b.dataset.del) { var d = find(b.dataset.del); if (d && confirm('Delete this reminder?')) { x.db.reminders.splice(x.db.reminders.indexOf(d), 1); x.save(); x.render(); } }
    else if (b.dataset.papers) { if (TA.passport) TA.passport.open({ page: 1 }); }
    else if (b.dataset.go && TA.plan) TA.plan.show(b.dataset.go, b.dataset.sec === 'pack' ? 'pack' : 'check'); });

  TA.hooks.push(function () { badge(); if (!$('#view-reminders').hidden) render(); });
  var tb = document.getElementById('tab-reminders'); if (tb) tb.addEventListener('click', render);
  TA.docs = { passportIssues: passportIssues, events: events, due: due, all: all, when: when, KINDS: KINDS, refresh: function () { badge(); if (!$('#view-reminders').hidden) render(); } };
  render(); badge(); notifyDue();
})();
