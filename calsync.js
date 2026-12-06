// Traveler Ai calendar sync (2026-12-06, Logan: "instead of import calendars, lets add a sync function to popular calendars").
// Google Calendar and Outlook (Microsoft 365, Outlook.com, Hotmail) connect once and sync both ways:
//  - out: a calendar called "Traveler Ai" in the person's own calendar account holds every journey, stay, plan and
//    reminder, with check-in alarms; edits and deletions follow on the next sync (and on their own while connected);
//  - in: flights, trains, ferries and hotels found in their main calendar (the last and next 12 months) are offered as
//    journeys and stays in the usual preview, where they untick anything wrong. Only events that look like travel are read.
// This page talks to Google or Microsoft directly; nothing goes through a Traveler Ai server. The sign-in token stays in
// memory for this tab; only the sync bookkeeping (which event is which, what was already offered) is saved, in
// localStorage "ta.calsync". Apple Calendar has no connection for websites: it gets a calendar file, and a file exported
// from it (or any calendar app) can be read in.
// The site owner turns the two connections on in calendar-config.js (a Google OAuth client id, a Microsoft app id).
(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext) return;
  var CFG = window.TA_CALENDAR || {}, DEMO = typeof window.TA_DEMO === 'function', HOOK = DEMO ? null : (window.TA_HOOK || null);
  var KEY = 'ta.calsync', CAL = 'Traveler Ai', TZ = (function () { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } })();
  var X = function () { return TA.ext(); }, esc = function (s) { return X().esc(s); };
  var TRAVEL = /\b(flight|flights|fly|flying|airline|airport|boarding|layover|train|rail|eurostar|amtrak|shinkansen|ferry|cruise|sailing|hotel|motel|check[\s-]?in|check[\s-]?out|airbnb|vrbo|hostel|ryokan|resort|stay at|lodging|accommodation|car rental|rental car|trip to|vacation|holiday)\b|\b[A-Z]{3}\s*(?:→|->|–|—|-|to)\s*[A-Z]{3}\b|✈/i;
  var tokens = {}, busy = {}, gLoading = null;

  // ---- what is saved: per profile, per calendar ---------------------------------------------------------------------
  var all = (function () { try { var v = JSON.parse(localStorage.getItem(KEY)); if (v && v.byProfile) return v; } catch (e) { /* new */ } return { version: 1, byProfile: {} }; })();
  function pid() { try { var a = TA.profiles && TA.profiles.active(); return typeof a === 'string' && a ? a : 'me'; } catch (e) { return 'me'; } }
  function st(k) { var b = all.byProfile[pid()] || (all.byProfile[pid()] = {}); return b[k] || (b[k] = { on: false, cal: '', map: {}, seen: {}, last: '', n: 0 }); }
  function save() { if (DEMO) return; try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* storage full: sync still works this visit */ } }
  function event(name, d) { if (HOOK && HOOK.event) { try { HOOK.event(name, Object.assign({ profile: pid() }, d || {})); } catch (e) { /* never stops the app */ } } }

  // ---- the events that go out ---------------------------------------------------------------------------------------
  function p2(n) { return String(n).padStart(2, '0'); }
  function loc(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':00'; }
  function when(e) { if (e.time) { var s = new Date(e.date + 'T' + e.time + ':00'); if (!isNaN(s)) return { all: false, s: loc(s), e: loc(new Date(s.getTime() + (e.minutes || 60) * 60000)) }; }
    return { all: true, s: e.date, e: e.end && e.end > e.date ? e.end : TA.plan.addDays(e.date, 1) }; }
  function mins(a) { var m = String(a && a[0] || '').match(/^-P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/); return m ? (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) : null; }
  function outEvents() { var x = X(), ev = [];
    x.db.trips.forEach(function (t) { if (t.start) ev.push({ uid: 'trip-' + t.id, title: '🧭 ' + (t.name || 'Trip'), date: t.start, end: TA.plan.addDays(t.end && t.end >= t.start ? t.end : t.start, 1), where: t.destination || '', note: 'Trip' + ((t.stops || []).length ? ' via ' + t.stops.join(', ') : '') });
      ev = ev.concat(TA.plan.tripEvents(t)); });
    if (TA.docs) ev = ev.concat(TA.docs.events(null));
    var seen = {}; return ev.filter(function (e) { if (!e.date || !/^\d{4}-\d{2}-\d{2}$/.test(e.date) || seen[e.uid]) return false; seen[e.uid] = 1; return true; }); }
  function note(e) { return (e.note ? e.note + '\n\n' : '') + 'Added by Traveler Ai. Change it in Traveler Ai: edits here are replaced on the next sync.'; }
  function hash(o) { var s = JSON.stringify(o), h = 5381; for (var i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function hex(s) { return Array.from(new TextEncoder().encode(s)).map(function (b) { return p2(b.toString(16)); }).join(''); }

  // ---- talking to the calendar ----------------------------------------------------------------------------------------
  function req(t, method, url, body, hdr) { var h = { Authorization: 'Bearer ' + t }; if (body) h['Content-Type'] = 'application/json'; Object.assign(h, hdr || {});
    return fetch(url, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      if (r.status === 204) return {}; return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var er = new Error((j.error && (j.error.message || j.error)) || ('The calendar answered ' + r.status + '.')); er.status = r.status; throw er; } return j; }); }); }
  function b64u(buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function load(src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.async = true; s.onload = ok; s.onerror = function () { no(new Error('The sign-in could not load. Check your connection.')); }; document.head.appendChild(s); }); }

  var GAPI = 'https://www.googleapis.com/calendar/v3', MS = 'https://login.microsoftonline.com/common/oauth2/v2.0', GRAPH = 'https://graph.microsoft.com/v1.0';
  var P = {
    google: { label: 'Google Calendar', icon: '🟦', id: CFG.google,
      // Only two permissions: its own calendars (it cannot touch the others) and reading events, to find travel.
      scope: 'https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.events.readonly',
      prep: function () { if (!this.id || (window.google && google.accounts && google.accounts.oauth2)) return Promise.resolve(); return gLoading || (gLoading = load('https://accounts.google.com/gsi/client').catch(function (e) { gLoading = null; throw e; })); },
      auth: function () { var me = this, tk = tokens.google; if (tk && tk.exp > Date.now() + 60000) return Promise.resolve(tk.t);
        return me.prep().then(function () { return new Promise(function (ok, no) {
          var c = google.accounts.oauth2.initTokenClient({ client_id: me.id, scope: me.scope, callback: function (r) {
            if (r.error) return no(new Error(r.error_description || 'Google did not connect.')); if (google.accounts.oauth2.hasGrantedAllScopes && !google.accounts.oauth2.hasGrantedAllScopes(r, me.scope.split(' ')[0])) return no(new Error('Traveler Ai needs permission to keep its own calendar. Connect again and tick it.'));
            tokens.google = { t: r.access_token, exp: Date.now() + (+r.expires_in || 3600) * 1000 }; ok(r.access_token); },
            error_callback: function (e) { no(new Error(e && e.type === 'popup_closed' ? 'The Google window was closed.' : e && e.type === 'popup_failed_to_open' ? 'Your browser blocked the Google window. Allow pop-ups for this site and try again.' : 'Google did not connect.')); } });
          c.requestAccessToken({ prompt: st('google').on ? '' : 'consent' }); }); }); },
      cal: function (t, s) { var mk = function () { return req(t, 'POST', GAPI + '/calendars', { summary: CAL, description: 'Your trips from Traveler Ai. Traveler Ai keeps this calendar up to date.', timeZone: TZ }).then(function (c) { s.cal = c.id; s.map = {}; return c.id; }); };
        return s.cal ? req(t, 'GET', GAPI + '/calendars/' + encodeURIComponent(s.cal)).then(function () { return s.cal; }, function (e) { if (e.status === 404 || e.status === 410) return mk(); throw e; }) : mk(); },
      body: function (e) { var w = when(e), al = (e.alarms || []).map(mins).filter(function (n) { return n != null && n <= 40320; }).slice(0, 5);
        return { status: 'confirmed', summary: e.title, location: e.where || '', description: note(e), start: w.all ? { date: w.s } : { dateTime: w.s, timeZone: TZ }, end: w.all ? { date: w.e } : { dateTime: w.e, timeZone: TZ },
          reminders: { useDefault: false, overrides: al.map(function (n) { return { method: 'popup', minutes: n }; }) }, extendedProperties: { private: { ta: e.uid } } }; },
      put: function (t, cal, e, b, old) { var base = GAPI + '/calendars/' + encodeURIComponent(cal) + '/events', id = old || 'ta' + hex(e.uid).slice(0, 1000);
        var upd = function (i) { return req(t, 'PUT', base + '/' + i, b).then(function (r) { return r.id; }); }, ins = function () { return req(t, 'POST', base, Object.assign({ id: id }, b)).then(function (r) { return r.id; }, function (er) { if (er.status === 409) return upd(id); throw er; }); };
        return old ? upd(old).catch(function (er) { if (er.status === 404 || er.status === 410) return ins(); throw er; }) : ins(); },
      del: function (t, cal, id) { return req(t, 'DELETE', GAPI + '/calendars/' + encodeURIComponent(cal) + '/events/' + id).catch(function (er) { if (er.status !== 404 && er.status !== 410) throw er; }); },
      pull: function (t, from, to) { var out = [], page = function (tok, n) { return req(t, 'GET', GAPI + '/calendars/primary/events?' + new URLSearchParams(Object.assign({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: 'true', maxResults: '2500', orderBy: 'startTime' }, tok ? { pageToken: tok } : {}))).then(function (j) {
          (j.items || []).forEach(function (i) { if (i.status !== 'cancelled' && !(i.extendedProperties && i.extendedProperties.private && i.extendedProperties.private.ta)) out.push({ id: 'g:' + i.id, title: i.summary || '', note: i.description || '', where: i.location || '', s: i.start || {}, e: i.end || {} }); });
          return j.nextPageToken && n < 4 ? page(j.nextPageToken, n + 1) : out; }); }; return page('', 0); },
      off: function () { var tk = tokens.google; if (tk && window.google && google.accounts) try { google.accounts.oauth2.revoke(tk.t, function () {}); } catch (e) { /* already gone */ } delete tokens.google; } },

    microsoft: { label: 'Outlook calendar', sub: 'Microsoft 365, Outlook.com, Hotmail', icon: '🟧', id: CFG.microsoft, scope: 'openid offline_access Calendars.ReadWrite',
      redir: function () { return new URL('auth.html', location.href.split('#')[0]).href.split('?')[0]; },
      prep: function () { return Promise.resolve(); },
      // Sign-in with a code and PKCE in a small window that comes back to auth.html on this site (no library, no secret).
      auth: function () { var me = this, tk = tokens.microsoft; if (tk && tk.exp > Date.now() + 60000) return Promise.resolve(tk.t);
        if (tk && tk.r) return me.token({ grant_type: 'refresh_token', refresh_token: tk.r }).catch(function () { delete tokens.microsoft; return me.auth(); });
        var ver = b64u(crypto.getRandomValues(new Uint8Array(32))), state = b64u(crypto.getRandomValues(new Uint8Array(16))), redir = me.redir();
        var w = window.open('', 'ta-ms-signin', 'width=520,height=700'); if (!w) return Promise.reject(new Error('Your browser blocked the Microsoft window. Allow pop-ups for this site and try again.'));
        return crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver)).then(function (h) {
          w.location.href = MS + '/authorize?' + new URLSearchParams({ client_id: me.id, response_type: 'code', redirect_uri: redir, scope: me.scope, code_challenge: b64u(h), code_challenge_method: 'S256', state: state, prompt: 'select_account' });
          return new Promise(function (ok, no) { var iv = setInterval(function () { var u = ''; if (w.closed) { clearInterval(iv); return no(new Error('The Microsoft window was closed.')); }
            try { u = w.location.href; } catch (e) { return; } if (u.indexOf(redir) !== 0) return; clearInterval(iv); w.close(); var q = new URL(u).searchParams;
            if (q.get('state') !== state) return no(new Error('The sign-in did not match. Try again.')); if (!q.get('code')) return no(new Error(q.get('error') === 'access_denied' ? 'Microsoft was not allowed to connect.' : 'Microsoft did not connect.')); ok(q.get('code')); }, 250); }); })
          .then(function (code) { return me.token({ grant_type: 'authorization_code', code: code, redirect_uri: redir, code_verifier: ver }); }); },
      token: function (p) { p.client_id = this.id; p.scope = this.scope; return fetch(MS + '/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(p) }).then(function (r) { return r.json(); }).then(function (j) {
        if (!j.access_token) throw new Error('Microsoft did not connect' + (j.error ? ' (' + j.error + ')' : '') + '.'); tokens.microsoft = { t: j.access_token, r: j.refresh_token || '', exp: Date.now() + (j.expires_in || 3600) * 1000 }; return j.access_token; }); },
      cal: function (t, s) { var mk = function () { return req(t, 'POST', GRAPH + '/me/calendars', { name: CAL }).then(function (c) { s.cal = c.id; s.map = {}; return c.id; }, function (e) {
          if (e.status !== 409) throw e; return req(t, 'GET', GRAPH + '/me/calendars?$select=id,name&$top=200').then(function (j) { var c = (j.value || []).filter(function (v) { return v.name === CAL; })[0]; if (!c) throw e; s.cal = c.id; s.map = {}; return c.id; }); }); };
        return s.cal ? req(t, 'GET', GRAPH + '/me/calendars/' + encodeURIComponent(s.cal) + '?$select=id').then(function () { return s.cal; }, function (e) { if (e.status === 404) return mk(); throw e; }) : mk(); },
      body: function (e) { var w = when(e), al = (e.alarms || []).map(mins).filter(function (n) { return n != null; });
        return { subject: e.title, body: { contentType: 'text', content: note(e) }, location: { displayName: e.where || '' }, isAllDay: w.all, start: { dateTime: w.all ? w.s + 'T00:00:00' : w.s, timeZone: TZ }, end: { dateTime: w.all ? w.e + 'T00:00:00' : w.e, timeZone: TZ },
          isReminderOn: al.length > 0, reminderMinutesBeforeStart: al.length ? Math.max.apply(null, al) : 0, showAs: w.all ? 'free' : 'busy' }; },
      put: function (t, cal, e, b, old) { var ins = function () { return req(t, 'POST', GRAPH + '/me/calendars/' + encodeURIComponent(cal) + '/events', b).then(function (r) { return r.id; }); };
        return old ? req(t, 'PATCH', GRAPH + '/me/events/' + encodeURIComponent(old), b).then(function () { return old; }, function (er) { if (er.status === 404) return ins(); throw er; }) : ins(); },
      del: function (t, cal, id) { return req(t, 'DELETE', GRAPH + '/me/events/' + encodeURIComponent(id)).catch(function (er) { if (er.status !== 404) throw er; }); },
      pull: function (t, from, to) { var out = [], page = function (url, n) { return req(t, 'GET', url, null, { Prefer: 'outlook.timezone="UTC"' }).then(function (j) {
          (j.value || []).forEach(function (i) { if (i.isCancelled) return; var tm = function (v) { var d = String(v && v.dateTime || ''); return i.isAllDay ? { date: d.slice(0, 10) } : { dateTime: d.replace(/\.\d+$/, '') + 'Z' }; };
            out.push({ id: 'm:' + i.id, title: i.subject || '', note: i.bodyPreview || '', where: (i.location && i.location.displayName) || '', s: tm(i.start), e: tm(i.end) }); });
          return j['@odata.nextLink'] && n < 4 ? page(j['@odata.nextLink'], n + 1) : out; }); };
        return page(GRAPH + '/me/calendarView?' + new URLSearchParams({ startDateTime: from.toISOString(), endDateTime: to.toISOString(), $top: '500', $select: 'id,subject,bodyPreview,location,start,end,isAllDay,isCancelled' }), 0); },
      off: function () { delete tokens.microsoft; } }
  };

  // ---- one sync: out, then in -----------------------------------------------------------------------------------------
  function icsOf(list) { var e = function (s) { return String(s || '').replace(/\r?\n/g, '\\n').slice(0, 1500); }, d = function (k, v) {
      if (v && v.date) return k + ';VALUE=DATE:' + v.date.replace(/-/g, ''); var t = new Date(v && v.dateTime); return isNaN(t) ? k + ':' : k + ':' + t.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''); };
    var L = ['BEGIN:VCALENDAR']; list.forEach(function (v) { L.push('BEGIN:VEVENT', 'SUMMARY:' + e(v.title), 'DESCRIPTION:' + e(v.note), 'LOCATION:' + e(v.where), d('DTSTART', v.s), d('DTEND', v.e), 'END:VEVENT'); });
    return L.concat('END:VCALENDAR').join('\r\n'); }
  function sync(k, opts) { opts = opts || {}; var p = P[k], s = st(k); if (busy[k]) return busy[k]; var out = { pushed: 0, removed: 0, found: 0 };
    busy[k] = p.auth().then(function (t) { return p.cal(t, s).then(function (cal) {
      var ev = outEvents(), keep = {}, chain = Promise.resolve();
      ev.forEach(function (e) { keep[e.uid] = 1; var b = p.body(e), h = hash(b), m = s.map[e.uid]; if (m && m.h === h) return;
        chain = chain.then(function () { return p.put(t, cal, e, b, m && m.id).then(function (id) { s.map[e.uid] = { id: id, h: h }; out.pushed++; }); }); });
      Object.keys(s.map).forEach(function (u) { if (keep[u]) return; chain = chain.then(function () { return p.del(t, cal, s.map[u].id).then(function () { delete s.map[u]; out.removed++; }); }); });
      return chain.then(function () { s.on = true; s.n = Object.keys(s.map).length; s.last = new Date().toISOString(); save(); if (opts.pushOnly) return;
        var now = new Date(), from = new Date(now.getTime() - 365 * 864e5), to = new Date(now.getTime() + 365 * 864e5);
        return p.pull(t, from, to).then(function (list) { var fresh = list.filter(function (v) { return !s.seen[v.id] && TRAVEL.test(v.title + ' ' + v.where + ' ' + String(v.note).slice(0, 600)); });
          fresh.forEach(function (v) { s.seen[v.id] = 1; }); var ids = Object.keys(s.seen); if (ids.length > 5000) ids.slice(0, ids.length - 5000).forEach(function (i) { delete s.seen[i]; }); save();
          var rows = fresh.length && TA.smart ? TA.smart.readIcs(icsOf(fresh)) : []; out.found = rows.length; out.rows = rows; }); }); }); })
      .then(function () { event('calendar_sync', { calendar: k, pushed: out.pushed, removed: out.removed, found: out.found }); return out; })
      .finally(function () { delete busy[k]; });
    return busy[k]; }

  // ---- the Sync calendars window ------------------------------------------------------------------------------------
  function ago(iso) { var m = Math.round((Date.now() - Date.parse(iso)) / 60000); return !iso ? '' : m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : X().fmtDate(iso.slice(0, 10)); }
  function status(k) { var s = st(k), p = P[k];
    if (!p.id) return 'Coming soon: the site owner turns this on.';
    return s.on ? 'Connected · ' + s.n + ' event' + (s.n === 1 ? '' : 's') + ' in your "' + CAL + '" calendar · synced ' + ago(s.last) : 'Not connected'; }
  function card(k) { var p = P[k], s = st(k), dis = p.id ? '' : ' disabled';
    return '<div class="cal-card" data-cal="' + k + '"><div class="cal-head"><b>' + p.icon + ' ' + esc(p.label) + '</b>' + (p.sub ? '<span class="hint">' + esc(p.sub) + '</span>' : '') + '</div>' +
      '<p class="cal-status" id="cal-st-' + k + '" role="status">' + esc(status(k)) + '</p><div class="cal-acts">' +
      (s.on ? '<button type="button" class="btn small" data-cal-sync="' + k + '"' + dis + '>Sync now</button><button type="button" class="btn small ghost" data-cal-off="' + k + '">Disconnect</button>'
        : '<button type="button" class="btn small" data-cal-sync="' + k + '"' + dis + '>Connect and sync</button>') + '</div></div>'; }
  function body() { return '<p class="hint">Connect your calendar once. Traveler Ai keeps a calendar called "' + CAL + '" in it with every journey, stay, plan and reminder (with check-in alarms), and brings in flights, trains, ferries and hotels it finds in your calendar after you check them.</p>' +
      '<div class="cal-list">' + card('google') + card('microsoft') +
      '<div class="cal-card"><div class="cal-head"><b>🍎 Apple Calendar</b><span class="hint">iPhone, iPad and Mac, or any other calendar app</span></div>' +
      '<p class="cal-status">Apple has no calendar connection for websites, so this one goes by calendar file.</p><div class="cal-acts">' +
      '<button type="button" class="btn small" data-cal-ics>Add my trips (.ics)</button><button type="button" class="btn small ghost" data-cal-file>Read a calendar file</button></div></div></div>' +
      '<p class="hint small">Traveler Ai talks to Google or Microsoft straight from this page, and its sign-in lasts only while the page is open. It reads only events that look like travel, in the last and next 12 months, and adds only the ones you tick. Disconnecting keeps the "' + CAL + '" calendar in your account; delete it there if you no longer want it.</p>'; }
  function open() { var x = X(); x.openDialog('Sync calendars', body(), function () { return null; }); document.getElementById('dlg-ok').textContent = 'Done'; P.google.prep().catch(function () { /* shown on connect */ }); }
  function redraw(k) { var c = document.querySelector('#dlg-body .cal-card[data-cal="' + k + '"]'); if (c) c.outerHTML = card(k); }
  function say(k, msg) { var el = document.getElementById('cal-st-' + k); if (el) el.textContent = msg; }
  function run(k, quiet) { if (!P[k].id) return; say(k, 'Syncing…');
    sync(k).then(function (r) { redraw(k); say(k, status(k) + (r.pushed || r.removed ? ' · ' + r.pushed + ' updated' + (r.removed ? ', ' + r.removed + ' removed' : '') : '') + ' · ' + (r.found ? r.found + ' new from your calendar' : 'nothing new to bring in'));
      if (r.found && TA.smart && TA.smart.preview) setTimeout(function () { TA.smart.preview(r.rows, P[k].label, 'Found ' + r.found + ' journey' + (r.found === 1 ? '' : 's') + ', stay' + (r.found === 1 ? '' : 's') + ' or plan' + (r.found === 1 ? '' : 's') + ' in your ' + P[k].label + ' that Traveler Ai does not have yet.'); }, 900); },
      function (e) { if (!quiet) say(k, e.message || 'The sync did not finish. Try again.'); }); }
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('#cal-sync, [data-cal-sync], [data-cal-off], [data-cal-ics], [data-cal-file]'); if (!b) return;
    if (b.id === 'cal-sync') open();
    else if (b.dataset.calSync) run(b.dataset.calSync);
    else if (b.dataset.calOff) { var k = b.dataset.calOff, s = st(k); P[k].off(); s.on = false; save(); event('calendar_disconnect', { calendar: k }); redraw(k); say(k, 'Disconnected. The "' + CAL + '" calendar stays in your account until you delete it there.'); }
    else if (b.hasAttribute('data-cal-ics')) { var x = X(); x.download('traveler-ai-trips.ics', TA.ics(outEvents(), CAL), 'text/calendar'); b.textContent = 'Saved: open it to add'; }
    else if (b.hasAttribute('data-cal-file')) { var f = document.getElementById('import-ics'); if (f) f.click(); } });
  // while connected, changes go out on their own (no new sign-in window: only while this page's sign-in lasts)
  var t0 = 0; TA.hooks.push(function () { clearTimeout(t0); t0 = setTimeout(function () { ['google', 'microsoft'].forEach(function (k) { var tk = tokens[k]; if (st(k).on && tk && tk.exp > Date.now() + 60000) sync(k, { pushOnly: true }).catch(function () { /* next Sync now shows it */ }); }); }, 8000); });
  TA.calsync = { open: open, sync: sync, outEvents: outEvents, state: st, providers: P, _icsOf: icsOf, _travel: TRAVEL };
})();
