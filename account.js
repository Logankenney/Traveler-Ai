// Traveler Ai accounts and access reports (Logan 2026-12-04 10:50Z "can we create a log in for tracking and pull acess
// reporting?", 11:05Z "2 for now": a hosted sign-in on the site). Sign-in is optional and the site works the same without
// it. A signed-in traveller's visits are counted: signing in and out, which page they open (Home, Travel Map, the app,
// a trip page, Rova, FAQ) and which feature they use (Share & save, scan, import, add, tour, map look): only the page or
// feature name and the time, never a trip, a place, a journey or a picture. Every row names the travel profile in use.
// Signed in, each travel profile and its log are also kept in the account (cloudsync.js, 2026-12-06 "lets get profiles
// live"), so they follow the traveller to any device and trips can be shared; Only me fields of the Traveler Profile
// still never leave the device. The owner sees the Access report (who signed in, when last seen, the pages and features used,
// by day) and can save it as CSV. The rules that keep each person to their own rows and the report to the owner live in
// the database (docs/traveler-ai/account/supabase.sql). Until account-config.js names the service, nothing here shows
// and nothing is sent. The Windows app does not sign in.
(function () {
  'use strict';
  var C = window.TA_ACCOUNT || {}, TA = window.TravelerAi || {};
  if (!C.url || !C.key || window.TA_HOOK || !/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(:\d{2,5})?$/i.test(C.url)) return;   // any https service address (a custom domain at rollout), no path
  var KEY = 'ta.session', store = window.localStorage, queue = [], flushT = 0, admin = false, btn, dlg;
  var FEATURES = { 'map-poster': 'share-save', 'map-tour': 'tour', 'map-look': 'map-look', 'map-follow': 'follow', 'map-fit': 'whole-route',
    'scan-open': 'scan', 'import-open': 'import', 'add-open': 'add', 'tb-card': 'trip-share-card', 'tb-caption': 'trip-caption', 'tb-text': 'trip-itinerary', 'tb-map': 'trip-on-map' };

  // ---- the account service (Supabase Auth and its REST API; only this host, with the publishable key) -------------
  function call(path, o, token) {
    o = o || {}; var h = { apikey: C.key, 'Content-Type': 'application/json' }; if (token) h.Authorization = 'Bearer ' + token;
    Object.assign(h, o.headers || {});
    return fetch(C.url + path, { method: o.method || 'GET', headers: h, body: o.body ? JSON.stringify(o.body) : undefined, credentials: 'omit',
      referrerPolicy: 'no-referrer', keepalive: !!o.keepalive }).then(function (r) {
      return r.text().then(function (t) { var d = null; try { d = t ? JSON.parse(t) : null; } catch (e) { d = t; }
        if (!r.ok) throw new Error((d && (d.msg || d.error_description || d.message || d.error)) || ('Error ' + r.status)); return d; });
    });
  }
  function session() { try { return JSON.parse(store.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function keep(d) { if (!d || !d.access_token) return null;
    var s = { token: d.access_token, refresh: d.refresh_token, until: Date.now() + (d.expires_in || 3600) * 1000 - 60000, email: (d.user && d.user.email) || (session() || {}).email || '', uid: (d.user && d.user.id) || (session() || {}).uid || '' };
    store.setItem(KEY, JSON.stringify(s)); return s; }
  function fresh() {                                             // a session with a live token, refreshed when it runs out
    var s = session(); if (!s) return Promise.resolve(null);
    if (Date.now() < s.until) return Promise.resolve(s);
    return call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh } }).then(keep, function () { store.removeItem(KEY); paint(); return null; });
  }

  // ---- the access log: page and feature names only, sent in small batches -----------------------------------------
  function page() { var h = (location.hash || '#top').slice(1).split('/')[0] || 'top'; return /^[a-z-]{1,20}$/.test(h) ? h : 'other'; }
  function profile() {                                          // the active travel profile's id (never its name), when profiles are on
    try { var P = TA.profiles, a = P && P.active && P.active(); a = a && typeof a === 'object' ? a.id : a; return /^[\w-]{1,40}$/.test(a || '') ? a : null; } catch (e) { return null; }
  }
  function link(uuid) {                                         // this account goes with the profile in use: the account's id only, no email
    var id = profile(); if (!id || !uuid) return;
    try { if (TA.profiles.link) TA.profiles.link(id, uuid); else { var m = JSON.parse(store.getItem('traveler-ai-accounts') || '{}'); m[id] = uuid; store.setItem('traveler-ai-accounts', JSON.stringify(m)); } } catch (e) { /* profiles not ready */ }
  }
  function log(event, detail) {
    if (!session()) return; queue.push({ event: event, page: page(), detail: String(detail || '').slice(0, 40), profile: profile() || 'me', at: new Date().toISOString() });
    clearTimeout(flushT); flushT = setTimeout(flush, 8000); if (queue.length >= 20) flush();
  }
  function flush(leaving) {
    if (!queue.length) return; var rows = queue.splice(0, 50);
    fresh().then(function (s) { if (s) return call('/rest/v1/ta_access', { method: 'POST', body: rows, headers: { Prefer: 'return=minimal' }, keepalive: !!leaving }, s.token); })
      .catch(function () { if (!leaving && queue.length < 200) queue = rows.concat(queue); });
  }
  window.addEventListener('hashchange', function () { log('page'); });
  document.addEventListener('click', function (ev) { var b = ev.target.closest && ev.target.closest('button[id], a[id], [data-fmt], [data-out]'); if (!b) return;
    var f = FEATURES[b.id] || (b.dataset.fmt ? 'picture-' + b.dataset.fmt : '') || (b.dataset.out && b.dataset.out !== 'close' ? 'output-' + b.dataset.out : ''); if (f) log('feature', f); }, true);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flush(true); });

  // ---- the header button and the dialog ---------------------------------------------------------------------------
  function el(tag, attrs, text) { var e = document.createElement(tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); if (text != null) e.textContent = text; return e; }
  function build() {
    var hdr = document.querySelector('.site-header .hdr-spacer'); if (!hdr) return false;
    btn = el('button', { type: 'button', id: 'acct-btn', class: 'btn small ghost acct-btn' }); hdr.parentNode.insertBefore(btn, hdr.nextSibling);
    dlg = el('dialog', { id: 'acct-dlg', class: 'acct-dlg', 'aria-labelledby': 'acct-h' }); document.body.appendChild(dlg);
    // it opens the Traveler Profile; signing in and out and the account's data are on that page (traveler.js)
    btn.addEventListener('click', function () { if (location.hash === '#traveler') { try { window.dispatchEvent(new Event('hashchange')); } catch (e) { /* old browser */ } } else location.hash = '#traveler'; }); return true;
  }
  function paint() { var s = session(); try { window.dispatchEvent(new CustomEvent('ta:account', { detail: { on: !!s } })); } catch (e) { /* old browser */ }
    // the header button is always Profile (Logan 2026-12-07 06:21Z "Change account to profile", 06:26Z "just make it profile")
    if (!btn) return; btn.textContent = 'Profile'; btn.title = s ? 'Your Traveler Profile (signed in as ' + s.email + ')' : 'Your Traveler Profile'; }
  function open() { var s = session(); if (s) signedIn(s); else signInForm(); if (!dlg.open) dlg.showModal(); }
  function clear() { while (dlg.firstChild) dlg.removeChild(dlg.firstChild); var x = el('button', { type: 'button', class: 'tm-x', 'aria-label': 'Close' }, '×'); x.onclick = function () { dlg.close(); }; dlg.appendChild(x); }
  function say(msg, bad) { var p = dlg.querySelector('.acct-msg'); if (p) { p.textContent = msg; p.classList.toggle('bad', !!bad); } }
  function signInForm(mode) {
    mode = mode || 'in'; clear();
    dlg.appendChild(el('h3', { id: 'acct-h' }, mode === 'up' ? 'Create your account' : mode === 'reset' ? 'Reset your password' : 'Sign in'));
    dlg.appendChild(el('p', { class: 'small' }, 'Optional. Signed in, your travel profiles and log are kept in your Traveler Ai account so they follow you to any device, friends can find you by handle, and you can share a trip. Only me fields never leave this device.'));
    var f = el('form', { class: 'acct-form' }), em = el('input', { type: 'email', name: 'email', required: '', autocomplete: 'email', placeholder: 'you@example.com', 'aria-label': 'Email' }),
        pw = el('input', { type: 'password', name: 'password', minlength: '8', autocomplete: mode === 'up' ? 'new-password' : 'current-password', placeholder: 'Password (8 or more characters)', 'aria-label': 'Password' });
    if (mode === 'up') { var fn = el('input', { type: 'text', name: 'first', autocomplete: 'given-name', maxlength: '60', placeholder: 'First name', 'aria-label': 'First name' }),
      ln = el('input', { type: 'text', name: 'last', autocomplete: 'family-name', maxlength: '60', placeholder: 'Last name', 'aria-label': 'Last name' }); f.appendChild(fn); f.appendChild(ln); }
    f.appendChild(em); if (mode !== 'reset') { pw.required = true; f.appendChild(pw); }
    if (mode === 'up') { var lab = el('label', { class: 'small acct-ok' }), cb = el('input', { type: 'checkbox', required: '' }); lab.appendChild(cb); lab.appendChild(document.createTextNode(' I agree that my travel profiles and log are kept in my account, and that my sign-ins and the pages and features I use are recorded (see "Where is my log kept?" in the FAQ).')); f.appendChild(lab); }
    f.appendChild(el('button', { type: 'submit', class: 'btn' }, mode === 'up' ? 'Create account' : mode === 'reset' ? 'Email me a reset link' : 'Sign in'));
    f.appendChild(el('p', { class: 'small acct-msg', role: 'status' }));
    var alt = el('p', { class: 'small acct-alt' });
    [['in', 'Sign in'], ['up', 'Create an account'], ['reset', 'Forgot password?']].filter(function (m) { return m[0] !== mode; }).forEach(function (m) {
      var a = el('button', { type: 'button', class: 'link' }, m[1]); a.onclick = function () { signInForm(m[0]); }; alt.appendChild(a); alt.appendChild(document.createTextNode(' ')); });
    f.appendChild(alt); dlg.appendChild(f);
    f.onsubmit = function (ev) {
      ev.preventDefault(); var email = em.value.trim().toLowerCase(); say('One moment…');
      var go = mode === 'reset' ? call('/auth/v1/recover', { method: 'POST', body: { email: email } }).then(function () { say('If that email has an account, a reset link is on its way.'); })
        : mode === 'up' ? call('/auth/v1/signup', { method: 'POST', body: { email: email, password: pw.value, data: { consent: 'account-v2', consent_at: new Date().toISOString(), first_name: fn.value.trim().slice(0, 60), last_name: ln.value.trim().slice(0, 60) } } }).then(function (d) {
            if (d && d.access_token) { keep(d); done('sign_up'); } else say('Check your email to confirm the account, then sign in.'); })
        : call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: email, password: pw.value } }).then(function (d) { keep(d); done('sign_in'); });
      go.catch(function (e) { say(e.message, true); });
    };
    em.focus();
  }
  function done(ev) { var s = session(); if (s) link(s.uid); paint(); log(ev); flush(); restoreOffer(); (TA.account ? TA.account.onChange : []).forEach(function (f) { try { f(true); } catch (e) { /* an add-on fault never stops sign-in */ } });
    checkAdmin().then(function () { signedIn(session()); }); }
  function signedIn(s) {
    clear(); dlg.appendChild(el('h3', { id: 'acct-h' }, 'Your account'));
    dlg.appendChild(el('p', {}, 'Signed in as ' + s.email + '.'));
    var cs = TA.cloud && TA.cloud.status ? TA.cloud.status() : null;
    dlg.appendChild(el('p', { class: 'small acct-sync' }, cs ? cs.text : 'Your travel profiles and log are kept in your account.'));
    var row = el('div', { class: 'acct-acts' }), out = el('button', { type: 'button', class: 'btn small ghost' }, 'Sign out');
    row.appendChild(out);
    if (TA.cloud && TA.cloud.syncNow) { var sy = el('button', { type: 'button', class: 'btn small' }, 'Sync now'); row.insertBefore(sy, out);
      sy.onclick = function () { sy.disabled = true; TA.cloud.syncNow().then(function () { signedIn(session()); }, function (e) { say(e.message, true); sy.disabled = false; }); }; }
    var mine = el('p', { class: 'small acct-alt' }), dl = el('button', { type: 'button', class: 'link' }, 'Download my data'), del = el('button', { type: 'button', class: 'link' }, 'Archive my account');
    mine.appendChild(dl); mine.appendChild(document.createTextNode(' · ')); mine.appendChild(del); dlg.appendChild(el('p', { class: 'small acct-msg', role: 'status' }));
    dl.onclick = function () { fresh().then(function (t) { return call('/rest/v1/rpc/ta_export_me', { method: 'POST', body: {} }, t.token); }).then(function (d) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })); a.download = 'traveler-ai-account-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000); }, function (e) { say(e.message, true); }); };
    // nothing is ever deleted (Logan 2026-12-06): archiving hides the account and its profiles from everyone and keeps it all; signing in again offers to restore it
    del.onclick = function () { var w = window.prompt('Archiving hides your account, travel profiles and handle from everyone. Nothing is erased, and signing in again lets you restore it. Type "archive my account" to go ahead.');
      if (w !== 'archive my account') return; fresh().then(function (t) { return call('/rest/v1/rpc/ta_archive_me', { method: 'POST', body: { confirm: w } }, t.token); })
        .then(function () { log('archive'); flush(true); store.removeItem(KEY); if (TA.cloud && TA.cloud.forget) TA.cloud.forget(); admin = false; paint(); dlg.close(); }, function (e) { say(e.message, true); }); };
    if (admin) { var rep = el('button', { type: 'button', class: 'btn small', id: 'acct-report' }, 'Access report'); row.insertBefore(rep, out); rep.onclick = report; }
    dlg.appendChild(row); dlg.appendChild(mine);
    out.onclick = function () { log('sign_out'); flush(true); fresh().then(function (t) { if (t) return call('/auth/v1/logout', { method: 'POST' }, t.token); }).catch(function () {}).then(function () { store.removeItem(KEY); admin = false; paint(); dlg.close(); }); };
  }
  function checkAdmin() { return fresh().then(function (s) { if (!s) return false; return call('/rest/v1/rpc/ta_is_admin', { method: 'POST', body: {} }, s.token); }).then(function (v) { admin = v === true; return admin; }, function () { admin = false; return false; }); }

  // ---- the owner's access report ----------------------------------------------------------------------------------
  function report() {
    clear(); dlg.classList.add('wide'); dlg.appendChild(el('h3', { id: 'acct-h' }, 'Access report'));
    var pick = el('select', { 'aria-label': 'Period' }); [[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days']].forEach(function (o) { pick.appendChild(el('option', { value: o[0] }, o[1])); });
    pick.value = '30'; var csv = el('button', { type: 'button', class: 'btn small ghost' }, 'Save as CSV'), body = el('div', { class: 'acct-report' }, 'Loading…');
    var xl = el('button', { type: 'button', class: 'btn small' }, 'Traveller roster (Excel)'); xl.onclick = function () { xl.disabled = true; roster().then(function () { xl.disabled = false; }, function (e) { body.textContent = e.message; xl.disabled = false; }); };
    // the rewards file for the Master User Profile Details Document (2026-12-08): every traveller's programs, each password
    // still sealed; only the owner's private key, kept off this site and this service, opens one
    var rv = el('button', { type: 'button', class: 'btn small ghost' }, 'Rewards file'); rv.onclick = function () { rv.disabled = true; rewardsFile().then(function () { rv.disabled = false; }, function (e) { body.textContent = e.message; rv.disabled = false; }); };
    var bar = el('div', { class: 'acct-acts' }); bar.appendChild(pick); bar.appendChild(csv); bar.appendChild(xl); bar.appendChild(rv); dlg.appendChild(bar); dlg.appendChild(body);
    var rows = [];
    var load = function () { body.textContent = 'Loading…';
      fresh().then(function (s) { return call('/rest/v1/rpc/ta_access_report', { method: 'POST', body: { days: +pick.value } }, s.token); }).then(function (r) { rows = r || []; draw(body, rows); }, function (e) { body.textContent = e.message; }); };
    pick.onchange = load; csv.onclick = function () { saveCsv(rows); }; load();
    dlg.addEventListener('close', function () { dlg.classList.remove('wide'); }, { once: true });
  }
  function draw(body, rows) {
    while (body.firstChild) body.removeChild(body.firstChild);
    if (!rows.length) { body.textContent = 'No visits in this period yet.'; return; }
    var people = {}, pages = {}, feats = {}, days = {};
    rows.forEach(function (r) { var p = people[r.email] = people[r.email] || { email: r.email, n: 0, last: '', signins: 0 }; p.n += r.n; if (r.last > p.last) p.last = r.last; if (r.event === 'sign_in' || r.event === 'sign_up') p.signins += r.n;
      if (r.event === 'page') pages[r.page] = (pages[r.page] || 0) + r.n; if (r.event === 'feature') feats[r.detail] = (feats[r.detail] || 0) + r.n; days[r.day] = (days[r.day] || 0) + r.n; });
    var tiles = el('div', { class: 'map-stats' }), tile = function (b, l) { var t = el('div', { class: 'tile' }); t.appendChild(el('b', {}, String(b))); t.appendChild(el('span', { class: 'lbl' }, l)); tiles.appendChild(t); };
    tile(Object.keys(people).length, 'people signed in'); tile(rows.reduce(function (a, r) { return a + r.n; }, 0), 'things recorded'); tile(Object.keys(days).length, 'active days'); body.appendChild(tiles);
    var table = function (title, head, list) { body.appendChild(el('h4', {}, title)); var t = el('table', { class: 'acct-table' }), tr = el('tr');
      head.forEach(function (h) { tr.appendChild(el('th', {}, h)); }); t.appendChild(tr);
      list.forEach(function (r) { var row = el('tr'); r.forEach(function (c) { row.appendChild(el('td', {}, String(c))); }); t.appendChild(row); }); body.appendChild(t); };
    table('People', ['Email', 'Sign-ins', 'Recorded', 'Last seen'], Object.keys(people).map(function (k) { return people[k]; }).sort(function (a, z) { return z.last.localeCompare(a.last); })
      .map(function (p) { return [p.email, p.signins, p.n, new Date(p.last).toLocaleString()]; }));
    var top = function (o) { return Object.keys(o).sort(function (a, z) { return o[z] - o[a]; }).map(function (k) { return [k, o[k]]; }); };
    table('Pages opened', ['Page', 'Times'], top(pages)); table('Features used', ['Feature', 'Times'], top(feats));
    table('By day', ['Day', 'Recorded'], Object.keys(days).sort().reverse().map(function (d) { return [d, days[d]]; }));
  }
  function saveCsv(rows) {
    var q = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var text = ['day,email,event,page,detail,times,last'].concat(rows.map(function (r) { return [r.day, r.email, r.event, r.page, r.detail, r.n, r.last].map(q).join(','); })).join('\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = 'traveler-ai-access-' + new Date().toISOString().slice(0, 10) + '.csv'; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }

  // an archived account that signs in again is asked whether to restore it (nothing was erased)
  function restoreOffer() { fresh().then(function (t) { return t && call('/rest/v1/rpc/ta_me', { method: 'POST', body: {} }, t.token); }).then(function (me) {
    if (!me || !me.archived || !window.confirm('This account was archived on ' + new Date(me.archived).toLocaleDateString() + '. Restore it, with its profiles and log?')) return;
    return fresh().then(function (t) { return call('/rest/v1/rpc/ta_restore_me', { method: 'POST', body: {} }, t.token); }).then(function () { log('restore'); });
  }).catch(function () { /* asked again next sign-in */ }); }

  // ---- the owner's traveller roster as an Excel workbook (Logan 2026-12-06: kept offsite as a backup access file) -----
  // Sheet "Travelers": one row per travel profile; sheet "Access log": every sign-in, visit, page and feature. Passwords
  // are not in it: the sign-in provider keeps only a one-way hash, which cannot be turned back into a password.
  function rewardsFile() {
    return fresh().then(function (t) { return call('/rest/v1/rpc/ta_admin_reward_vault', { method: 'POST', body: {} }, t.token); }).then(function (rows) {
      var text = JSON.stringify({ file: 'traveler-ai-rewards', version: 1, made: new Date().toISOString(), rows: rows || [] });
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = 'traveler-ai-rewards-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000); }); }
  function roster() {
    return fresh().then(function (t) { return Promise.all([call('/rest/v1/rpc/ta_admin_roster', { method: 'POST', body: {} }, t.token), call('/rest/v1/rpc/ta_admin_access_log', { method: 'POST', body: { days: 3660 } }, t.token)]); })
      .then(function (r) {
        var soc = function (o) { return Object.keys(o || {}).map(function (k) { return k + ': ' + o[k]; }).join('; '); }, d = function (v) { return v ? new Date(v).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : ''; };
        var a = [['Unique User Key', 'First Name', 'Last Name', 'Email', 'Traveler_ID', 'Profile', 'Profile Name', 'Personal or Professional', 'Trips', 'Social Site Connectors', 'Date Joined', 'Last Sign-in', 'Days Accessed', 'Every Date Accessed', 'Archived']]
          .concat((r[0] || []).map(function (x) { return [x.member_key, x.first_name, x.last_name, x.email, x.traveler_id || '', x.profile || '', x.profile_name || '', x.profile_kind || '', x.trips || 0, soc(x.socials), d(x.joined), d(x.last_sign_in), x.days_accessed || 0, x.dates_accessed || '', d(x.archived)]; }));
        var b = [['Unique User Key', 'Email', 'Profile', 'Event', 'Page', 'Detail', 'When']].concat((r[1] || []).map(function (x) { return [x.member_key, x.email, x.profile, x.event, x.page, x.detail, d(x.at)]; }));
        var blob = xlsx([['Travelers', a], ['Access log', b]]), l = document.createElement('a');
        l.href = URL.createObjectURL(blob); l.download = 'traveler-ai-roster-' + new Date().toISOString().slice(0, 10) + '.xlsx'; l.click(); setTimeout(function () { URL.revokeObjectURL(l.href); }, 4000);
      });
  }
  // a minimal .xlsx writer: inline-string cells, one stored (uncompressed) zip, no library
  function xlsx(sheets) {
    var x = function (v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); };
    var col = function (i) { var s = ''; i++; while (i) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = (i - m - 1) / 26; } return s; };
    var sheet = function (rows) { return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
      rows.map(function (row, ri) { return '<row r="' + (ri + 1) + '">' + row.map(function (v, ci) { var ref = col(ci) + (ri + 1);
        return typeof v === 'number' ? '<c r="' + ref + '"><v>' + v + '</v></c>' : '<c r="' + ref + '" t="inlineStr"' + (ri === 0 ? ' s="1"' : '') + '><is><t xml:space="preserve">' + x(v) + '</t></is></c>'; }).join('') + '</row>'; }).join('') + '</sheetData></worksheet>'; };
    var files = [['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>'],
      ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        sheets.map(function (s, i) { return '<sheet name="' + x(s[0]) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
        '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
      ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font/><font><b/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>']]
      .concat(sheets.map(function (s, i) { return ['xl/worksheets/sheet' + (i + 1) + '.xml', sheet(s[1])]; }));
    var enc = new TextEncoder(), crcT = [], parts = [], dir = [], off = 0;
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
    var crc = function (b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
    var le = function (v, n) { var a = []; for (var i = 0; i < n; i++) a.push((v >>> (8 * i)) & 255); return a; };
    files.forEach(function (f) { var name = enc.encode(f[0]), data = enc.encode(f[1]), c = crc(data);
      var head = [].concat(le(0x04034b50, 4), le(20, 2), le(0x0800, 2), le(0, 2), le(0, 4), le(c, 4), le(data.length, 4), le(data.length, 4), le(name.length, 2), le(0, 2));
      parts.push(new Uint8Array(head), name, data);
      dir.push(new Uint8Array([].concat(le(0x02014b50, 4), le(20, 2), le(20, 2), le(0x0800, 2), le(0, 2), le(0, 4), le(c, 4), le(data.length, 4), le(data.length, 4), le(name.length, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(off, 4))), name);
      off += head.length + name.length + data.length; });
    var size = dir.reduce(function (a, b) { return a + b.length; }, 0);
    var end = new Uint8Array([].concat(le(0x06054b50, 4), le(0, 2), le(0, 2), le(files.length, 2), le(files.length, 2), le(size, 4), le(off, 4), le(0, 2)));
    return new Blob(parts.concat(dir, [end]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // a reset or confirmation link from the email lands here with the session in the address (#access_token=...)
  function fromLink() {
    var h = location.hash; if (!/access_token=/.test(h)) return false;
    var p = {}; h.slice(1).split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) p[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); });
    history.replaceState(null, '', location.pathname + location.search + '#top');
    var s = keep({ access_token: p.access_token, refresh_token: p.refresh_token, expires_in: +p.expires_in || 3600 });
    return call('/auth/v1/user', {}, s.token).then(function (u) { s.email = u.email; s.uid = u.id; store.setItem(KEY, JSON.stringify(s)); if (p.type === 'recovery') newPassword(s); else done('sign_in'); }, function () {});
  }
  function newPassword(s) {
    clear(); dlg.appendChild(el('h3', { id: 'acct-h' }, 'Choose a new password'));
    var f = el('form', { class: 'acct-form' }), pw = el('input', { type: 'password', required: '', minlength: '8', autocomplete: 'new-password', 'aria-label': 'New password' });
    f.appendChild(pw); f.appendChild(el('button', { type: 'submit', class: 'btn' }, 'Save password')); f.appendChild(el('p', { class: 'small acct-msg', role: 'status' })); dlg.appendChild(f);
    f.onsubmit = function (ev) { ev.preventDefault(); call('/auth/v1/user', { method: 'PUT', body: { password: pw.value } }, s.token).then(function () { done('password_reset'); }, function (e) { say(e.message, true); }); };
    if (!dlg.open) dlg.showModal();
  }

  if (!build()) return;
  paint(); fromLink();
  if (session()) { checkAdmin(); log('visit'); }
  TA._account = function () { return { on: true, signedIn: !!session(), admin: admin, queued: queue.length }; };
  // Trip invites sent by Traveler Ai (Logan 2026-12-06 02:06Z): the trip form hands over the friend's address and the
  // trip's name, route and dates; the trip-invite function checks the token and the daily limit and sends the email.
  // The trip goes to the account first (the invite names it), then the function makes the invite and emails the link.
  TA.sendInvite = function (o) { o.profile = profile() || 'me'; return (TA.cloud && TA.cloud.syncNow ? TA.cloud.syncNow() : Promise.resolve()).then(fresh).then(function (s) { if (!s) throw new Error('Sign in to send invites.');
    return call('/functions/v1/trip-invite', { method: 'POST', body: o }, s.token); }); };
  // for cloudsync.js: a live token, and calls to the account service
  TA.account = { fresh: fresh, call: call, signIn: function () { if (!session()) open(); }, open: function () { if (dlg) open(); },
    signUp: function () { if (!dlg || session()) return; signInForm('up'); if (!dlg.open) dlg.showModal(); }, on: function () { return !!session(); }, onChange: [] };
  TA.signedIn = function () { return !!session(); };
})();
