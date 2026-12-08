// Travel papers (Logan 2026-12-07 07:02Z, on a marked-up picture of the open Passport: "passport info - viewable only by
// the user. ties to reminders to renew passport, tsa pre-check, global entry, other transportation clearances and any
// expiring visas (attach all details to the profile details file").
//
// The traveller's own booklet, trusted-traveller programs (TSA PreCheck, Global Entry, NEXUS, SENTRI, CLEAR), entry
// approvals (ESTA, ETA, ETIAS, eTA), visas, permits and licences, each as what it is, a country and its dates. They show
// on the holder page of the Passport and as one private line on the traveller's own profile page: never on a card, never
// to a friend or the public, and "See it as" never shows them. They are kept in the profile's own record
// (TravelerAi.traveler.papers in traveler.js), so, signed in, they stay with the copy of the profile that only its owner
// can read, and follow the traveller to another device.
//
// Dates only. No passport, visa, licence, membership or known-traveller number is asked for, and a name or note that
// holds one is refused. Nothing is deleted: Archive hides a paper and Restore brings it back.
//
// The reminders are worked out from the dates every time they are read, never stored: each paper reminds ahead of its
// expiry (nine months for a passport, a year for Global Entry, NEXUS and SENTRI, six months for TSA PreCheck, three
// months for a visa), the passport's expiry feeds the six-month check of every trip abroad, and a visa or entry approval
// that runs out before a trip to its country ends is flagged. They show in Reminders, on its badge, in its calendar file
// and in Rova's answers. General guidance only: the official source decides.
(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext || !TA.traveler || !TA.traveler.papers) return;
  var DEMO = typeof window.TA_DEMO === 'function', P = window.TA_PLACES || null, S = TA.traveler.papers;
  var X = function () { return TA.ext(); }, esc = function (s) { return X().esc(s); };
  // id, name, icon, days ahead the reminder starts, what the country means ('' for none), the tip shown with the reminder
  var KINDS = [
    ['passport', 'Passport', '🛂', 270, 'Issued by', 'Renew about nine months ahead: many countries ask for six months left on it, and a renewal takes weeks.'],
    ['passport_card', 'Passport card', '🪪', 180, 'Issued by', ''],
    ['tsa', 'TSA PreCheck', '✅', 180, '', 'Renewal opens six months before it expires.'],
    ['global_entry', 'Global Entry', '🌐', 365, '', 'Renewal opens a year before it expires.'],
    ['nexus', 'NEXUS', '🍁', 365, '', 'Renewal opens a year before it expires.'],
    ['sentri', 'SENTRI', '🚘', 365, '', 'Renewal opens a year before it expires.'],
    ['clear', 'CLEAR', '👁️', 30, '', ''],
    ['entry', 'Entry approval (ESTA, ETA, ETIAS, eTA)', '📨', 60, 'For travel to', 'Apply again only on the official government site.'],
    ['visa', 'Visa', '📄', 90, 'For travel to', 'Start a new application early: some visas take months.'],
    ['residence', 'Residence permit', '🏠', 180, 'Issued by', ''],
    ['licence', 'Driving licence or REAL ID', '🚙', 60, 'Issued by', ''],
    ['idp', 'International Driving Permit', '🗺️', 30, '', ''],
    ['other', 'Other clearance', '🎫', 60, 'Country', '']];
  var QUICK = ['passport', 'tsa', 'global_entry', 'visa'], showArch = false;
  function kindOf(id) { return KINDS.filter(function (k) { return k[0] === id; })[0] || KINDS[KINDS.length - 1]; }
  function cname(cc) { var k = P && P.COUNTRY[cc]; return k ? k[0] : cc; }
  function flag(cc) { return P && P.flag ? P.flag(cc) : ''; }
  function addDays(d, n) { var t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() + n); return t.toISOString().slice(0, 10); }
  function short(k) { return k[0] === 'entry' ? 'Entry approval' : k[0] === 'licence' ? 'Driving licence' : k[1]; }
  function name(p) { var k = kindOf(p.kind); return p.label || (short(k) + (p.cc ? ' · ' + cname(p.cc) : '')); }
  // where it stands today, from its date (never stored): expired, due (inside its renewal window), ok, or none (no date)
  function state(p) { var x = X(), td = x.today(), k = kindOf(p.kind); if (!p.expires) return { level: 'none', days: null, from: '' };
    var from = addDays(p.expires, -k[3]), days = x.daysBetween(td, p.expires);
    return { level: days < 0 ? 'expired' : td >= from ? 'due' : 'ok', days: days, from: from }; }
  function line(p) { var x = X(), st = state(p);
    return st.level === 'none' ? 'no expiry date' : (st.level === 'expired' ? 'expired ' : 'expires ') + x.fmtDate(p.expires) + (st.level === 'ok' ? ' · reminds you from ' + x.fmtDate(st.from) : ''); }
  function pill(p) { var st = state(p); return st.level === 'expired' ? ' <span class="pill pa-late">Expired</span>' : st.level === 'due' ? ' <span class="pill pa-due">Renew</span>' : ''; }
  function active() { var order = KINDS.map(function (k) { return k[0]; });
    return S.list().sort(function (a, b) { return (order.indexOf(kindOf(a.kind)[0]) - order.indexOf(kindOf(b.kind)[0])) || String(a.expires || '9').localeCompare(String(b.expires || '9')); }); }

  // ---- on the Passport's holder page -----------------------------------------------------------------------------------
  function html() { var L = active(), arch = S.list(true).filter(function (p) { return p.archived; }), have = {}; L.forEach(function (p) { have[p.kind] = 1; });
    var row = function (p) { var k = kindOf(p.kind), st = state(p);
      return '<div class="pa-row pa-' + st.level + (p.archived ? ' is-arch' : '') + '"><span class="pa-ico" aria-hidden="true">' + k[2] + '</span><div class="pa-what"><b>' + esc(name(p)) + '</b>' + (p.label && p.cc ? ' <span aria-hidden="true">' + flag(p.cc) + '</span>' : '') + (p.archived ? '' : pill(p)) +
        '<br><span class="small" title="' + esc(line(p)) + '">' + esc((st.level === 'none' ? 'no expiry date' : (st.level === 'expired' ? 'expired ' : 'expires ') + X().fmtDate(p.expires)) + (p.note ? ' · ' + p.note : '')) + '</span></div><span class="pa-acts">' +
        (p.archived ? '' : '<button type="button" class="link small" data-pp="paper-edit" data-id="' + esc(p.id) + '" aria-label="Edit ' + esc(name(p)) + '">Edit</button>') +
        '<button type="button" class="link small" data-pp="paper-arch" data-id="' + esc(p.id) + '" data-on="' + (p.archived ? '0' : '1') + '">' + (p.archived ? 'Restore' : 'Archive') + '</button></span></div>'; };
    return '<p class="pp-ph">Travel papers <span class="pa-lock" title="Only you see these. They are never on your card.">🔒 Only you</span></p>' +
      (L.length ? '<div class="pa-list">' + L.map(row).join('') + (showArch ? arch.map(row).join('') : '') + '</div>'
        : '<p class="small">Add when your passport, TSA PreCheck, Global Entry, other clearances and visas expire. Traveler Ai reminds you ahead of each one.</p>' + (showArch && arch.length ? '<div class="pa-list">' + arch.map(row).join('') + '</div>' : '')) +
      '<div class="pa-add">' + QUICK.filter(function (id) { return !have[id] || id === 'visa'; }).map(function (id) { return '<button type="button" class="pa-chip" data-pp="paper-add" data-kind="' + id + '">+ ' + esc(short(kindOf(id))) + '</button>'; }).join('') +
      '<button type="button" class="pa-chip" data-pp="paper-add" data-kind="">+ Another</button></div>' +
      '<p class="small pa-note">Dates only, never a document number. Renewals show in Reminders.' + (arch.length ? ' <button type="button" class="link small" data-pp="paper-show">' + (showArch ? 'Hide' : 'Show') + ' archived (' + arch.length + ')</button>' : '') + '</p>';
  }
  function redraw() { if (TA.passport && TA.passport.refresh) TA.passport.refresh(); X().render(); }   // the booklet's open pages, the profile page and Reminders
  function dialog(p, kind) { var x = X(); p = p || {}; kind = p.kind || kind || 'passport';
    var kinds = KINDS.map(function (k) { return '<option value="' + k[0] + '"' + (k[0] === kind ? ' selected' : '') + '>' + k[2] + ' ' + esc(k[1]) + '</option>'; }).join(''),
        places = '<option value="">(none)</option>' + (P ? Object.keys(P.COUNTRY).sort(function (a, b) { return cname(a).localeCompare(cname(b)); }).map(function (c) { return '<option value="' + c + '"' + (c === p.cc ? ' selected' : '') + '>' + flag(c) + ' ' + esc(cname(c)) + '</option>'; }).join('') : '');
    x.openDialog(p.id ? 'Edit ' + name(p) : 'Add a travel paper',
      x.field('kind', 'What it is', 'select', kinds) + x.field('cc', 'Country (the one that issued it, or the one a visa or approval is for)', 'select', places) +
      x.field('label', 'Name (optional)', 'text', p.label || '', 'maxlength="60" placeholder="e.g. Second passport, Japan work visa" autocomplete="off"') +
      '<div class="two">' + x.field('issued', 'Issued (optional)', 'date', p.issued || '', 'max="' + x.today() + '"') + x.field('expires', 'Expires', 'date', p.expires || '') + '</div>' +
      x.field('note', 'Note (optional, no numbers)', 'text', p.note || '', 'maxlength="200" autocomplete="off"') +
      '<p class="hint">🔒 Only you see this. Dates only: never type the number of a passport, visa, licence or membership. Traveler Ai keeps none, and reminds you ahead of the expiry date.</p>',
      function (o) { if (DEMO) return 'The sample keeps no travel papers.';
        var got = S.put({ id: p.id, kind: o.kind, cc: o.cc, label: o.label, issued: o.issued, expires: o.expires, note: o.note }); if (got.error) return got.error;
        setTimeout(function () { if (TA.passport && TA.passport.refresh) TA.passport.refresh(); }, 0); return null; });
    var b = document.getElementById('dlg-ok'); if (b) b.textContent = 'Save';
  }
  function act(a, d) { d = d || {};
    if (a === 'paper-add') dialog(null, d.kind);
    else if (a === 'paper-edit') { var p = S.list(true).filter(function (x) { return x.id === d.id; })[0]; if (p) dialog(p); }
    else if (a === 'paper-arch') { if (DEMO) return; S.archive(d.id, d.on !== '0'); redraw(); }
    else if (a === 'paper-show') { showArch = !showArch; if (TA.passport && TA.passport.refresh) TA.passport.refresh(); } }

  // ---- one private line on my own profile page (traveler.js adds it under the card; "See it as" never shows it) --------
  function summary() { var L = active();
    return '<div class="tp-papers"><h3>Travel papers <span class="tp-vis" title="Only you see these. They are never on your card.">🔒 Only me</span></h3>' +
      (L.length ? '<p class="small">' + L.slice(0, 6).map(function (p) { return '<span class="pa-item">' + kindOf(p.kind)[2] + ' ' + esc(name(p)) + ': ' + esc(state(p).level === 'none' ? 'no expiry date' : (state(p).level === 'expired' ? 'expired ' : 'expires ') + X().fmtDate(p.expires)) + pill(p) + '</span>'; }).join(' ') + (L.length > 6 ? ' and ' + (L.length - 6) + ' more' : '') + '</p>'
        : '<p class="small">Your passport, TSA PreCheck, Global Entry, other clearances and visas, with a reminder ahead of each expiry.</p>') +
      '<button type="button" class="btn small ghost" data-tp="papers"><span aria-hidden="true">🛂</span> ' + (L.length ? 'Open in Passport' : 'Add travel papers') + '</button></div>'; }

  // ---- reminders, worked out from the dates (docs.js shows them with the log's own) --------------------------------------
  function dates(kind) { return S.list().filter(function (p) { return p.kind === kind && p.expires; }).map(function (p) { return p.expires; }).sort(); }
  function reminders() { var x = X(), td = x.today(), out = [], L = S.list();
    L.forEach(function (p) { if (!p.expires) return; var k = kindOf(p.kind), st = state(p), n = name(p);
      out.push({ auto: true, src: 'profile', act: 'papers', key: 'paper-' + p.id + '-' + p.expires, icon: k[2], kind: { lead: k[3] }, date: p.expires, alertOn: st.from, warn: st.level === 'expired',
        title: st.level === 'expired' ? n + ' has expired' : (p.kind === 'visa' || p.kind === 'entry' ? n + ' expires' : 'Renew: ' + n),
        note: [k[5], p.note].filter(Boolean).join(' ') }); });
    // a visa or entry approval that runs out before a trip to its country ends
    var PL = TA.plan; if (PL && PL.countriesOf) x.db.trips.forEach(function (t) { if (!t.start || t.start < td || x.daysBetween(td, t.start) > 365) return; var ends = t.end || t.start;
      PL.countriesOf(t).forEach(function (c) { var mine = L.filter(function (p) { return (p.kind === 'visa' || p.kind === 'entry') && p.cc === c.code && p.expires; }); if (!mine.length) return;
        var last = mine.map(function (p) { return p.expires; }).sort().pop(); if (last >= ends) return;
        out.push({ auto: true, src: 'profile', act: 'papers', key: 'paper-trip-' + t.id + '-' + c.code + '-' + last, icon: '📄', date: td, trip: t.id, warn: true,
          title: 'Your visa or entry approval for ' + c.country + ' expires ' + x.fmtDate(last) + ', before ' + t.name + ' ends (' + x.fmtDate(ends) + ')', note: 'Renew or apply again before you go, only on the official government site.' }); }); });
    return out; }

  TA.papers = { html: html, summary: summary, act: act, reminders: reminders, dates: dates, list: function () { return active().map(function (p) { return { kind: p.kind, name: name(p), cc: p.cc, expires: p.expires, level: state(p).level, renewFrom: state(p).from }; }); }, KINDS: KINDS };

  // Rova: "when does my passport expire", "is my Global Entry up for renewal", "my visas". From this device only: the papers are never sent with a question.
  if (Array.isArray(TA.rovaHooks)) TA.rovaHooks.unshift(function (q, s) { s = String(s || q || '').toLowerCase();
    if (!/\b(passports?|visas?|pre-?check|tsa|global entry|nexus|sentri|clear(ance|ances)?|travel papers?|esta|etias)\b/.test(s) || !/expir|renew|valid|when|my |papers|due|run out/.test(s)) return null;
    var L = active(); if (!L.length) return null;                                    // nothing kept: Rova's own reminders answer stands
    var want = KINDS.filter(function (k) { return k[0] !== 'other' && (s.indexOf(short(k).toLowerCase()) >= 0 || (k[0] === 'tsa' && /pre-?check|tsa/.test(s)) || (k[0] === 'entry' && /\b(esta|etias)\b/.test(s))); }).map(function (k) { return k[0]; });
    var hit = want.length ? L.filter(function (p) { return want.indexOf(p.kind) >= 0; }) : L; if (!hit.length) return ['You have not added that one to your travel papers yet. Open your Passport and choose + Another on the holder page.', 'point'];
    return ['From your travel papers (only you see these):\n' + hit.slice(0, 8).map(function (p) { var st = state(p); return kindOf(p.kind)[2] + ' ' + name(p) + ': ' + line(p) + (st.level === 'due' ? '. Time to renew' : st.level === 'expired' ? '. Renew it before you travel' : ''); }).join('\n') + '\nGeneral guidance: check the official source.', 'log']; });

  TA.traveler.redraw();                                          // the profile page shows its travel papers line
  if (TA.docs && TA.docs.refresh) TA.docs.refresh();             // Reminders and its badge count the renewals
  if (TA.passport && TA.passport.refresh) TA.passport.refresh();
})();
