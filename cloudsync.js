// Cloud profiles and trip storage (2026-12-06, Logan: "lets build out the database for profiles and trip storage", "lets
// get profiles live", "allow unique profile builds and assignments to be made", "all saves and actions will be tied to
// a profile").
//
// Signed in (account.js), each travel profile on this device is kept in the account under the same id ("me" and the
// rest), with its own log: trips, journeys, items, reminders, checks, wishes and settings, one record each. Nothing new
// is asked of the traveller: the log saves here as before, and a few seconds later the changes go up; on sign-in and
// on each visit the account's newer copies come down, so a log follows its traveller to any device. A newer edit wins,
// a delete reaches every device, and the database refuses passport, ID and card numbers. A trip's own invite list
// (email addresses) stays on the device; the account keeps its invites separately, seen only by the trip's owner.
//
// Trips shared with one of my profiles (by an invite or by handle) and records assigned to it ("who is on this
// journey", "who paid") come down too, read-only here, and show under "Shared with you" on the trips page. An invite
// link (#invite/<token>) shows who asked and where, and joins the trip once signed in.
//
// Off in the demo, in the Windows app (it keeps its own copy) and until account-config.js names the service.
// localStorage `ta.cloud`: per profile, when the last pull ran and which version of each record went up.
(function () {
  'use strict';
  var TA = window.TravelerAi, C = window.TA_ACCOUNT || {};
  if (!TA || !TA.ext || !TA.account || !C.url || typeof window.TA_DEMO === 'function' || window.TA_HOOK) return;
  var KEY = 'ta.cloud', KINDS = ['trips', 'legs', 'items', 'reminders', 'checks', 'wishes', 'settings', 'settles'], PID = /^[a-z0-9][a-z0-9-]{0,39}$/;
  var X = function () { return TA.ext(); }, A = TA.account, busy = null, again = false, timer = 0, last = { at: '', text: '', err: '' };
  var st = (function () { try { var x = JSON.parse(localStorage.getItem(KEY)); if (x && x.v === 1) return x; } catch (e) { /* a new store */ } return { v: 1, by: {}, shared: [] }; })();
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* full: the next sync starts over */ } }
  function pid() { try { var a = TA.profiles && TA.profiles.active(); a = a && typeof a === 'object' ? a.id : a; return PID.test(a || '') ? a : 'me'; } catch (e) { return 'me'; } }
  function current() { try { return (TA.profiles && TA.profiles.current && TA.profiles.current()) || {}; } catch (e) { return {}; } }
  function signedIn() { return !!(TA.signedIn && TA.signedIn()); }
  function rpc(name, body) { return A.fresh().then(function (s) { if (!s) throw new Error('Sign in first.'); return A.call('/rest/v1/rpc/' + name, { method: 'POST', body: body || {} }, s.token); }); }

  // what goes up: the record as the log keeps it, less a trip's invite list
  function out(kind, r) { var c = {}; Object.keys(r).forEach(function (k) { if (!(kind === 'trips' && k === 'invites')) c[k] = r[k]; }); return c; }
  function stamp(kind, r) { var c = out(kind, r); return r.updated ? String(r.updated) : 'h' + hash(JSON.stringify(c)); }
  function hash(t) { var h = 5381; for (var i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }

  // ---- pull: newer copies come into this profile's log; shared and assigned records are kept aside -------------------
  function pull(p) {
    var me = st.by[p] = st.by[p] || { since: null, sent: {} };
    return rpc('ta_sync_pull', { p_since: me.since || '-infinity', p_profile: p }).then(function (rows) {
      if (!Array.isArray(rows) || !rows.length) return 0;
      var db = JSON.parse(JSON.stringify(X().db)), n = 0, shared = {};
      st.shared.forEach(function (s) { shared[s.owner + '|' + s.profile_id + '|' + s.kind + '|' + s.id] = s; });
      rows.forEach(function (r) {
        if (r.server_at > (me.since || '')) me.since = r.server_at;
        if (!r.mine) { var k = r.owner + '|' + r.profile_id + '|' + r.kind + '|' + r.id; if (r.deleted) delete shared[k]; else shared[k] = { owner: r.owner, profile_id: r.profile_id, kind: r.kind, id: r.id, rec: r.rec, role: r.role }; return; }
        if (r.profile_id !== p || KINDS.indexOf(r.kind) < 0 || !Array.isArray(db[r.kind])) return;
        var list = db[r.kind], i = -1; list.some(function (x, j) { if (x.id === r.id) { i = j; return true; } return false; });
        if (r.deleted) { if (i >= 0) { list.splice(i, 1); n++; } delete me.sent[r.kind + ':' + r.id]; return; }
        var local = i >= 0 ? list[i] : null;
        if (local && local.updated && r.rec.updated && String(local.updated) > String(r.rec.updated)) return;   // mine is newer: it goes up next
        var rec = r.rec; if (local && r.kind === 'trips' && local.invites) rec.invites = local.invites;       // the device keeps its invite list
        if (local && JSON.stringify(local) === JSON.stringify(rec)) { me.sent[r.kind + ':' + r.id] = stamp(r.kind, rec); return; }
        if (i >= 0) list[i] = rec; else list.push(rec); me.sent[r.kind + ':' + r.id] = stamp(r.kind, rec); n++;
      });
      st.shared = Object.keys(shared).map(function (k) { return shared[k]; }).slice(0, 2000); keep();
      if (n && pid() === p) TA.replace(db);                                // shows the merged log without new credit stamps
      return n;
    });
  }

  // ---- push: what changed since it last went up, and tombstones for what was removed -------------------------------
  function push(p) {
    var me = st.by[p] = st.by[p] || { since: null, sent: {} }, db = X().db, rows = [], seen = {};
    KINDS.forEach(function (k) { (db[k] || []).forEach(function (r) { if (!r || !r.id || !/^[A-Za-z0-9_-]{1,40}$/.test(r.id)) return;
      var key = k + ':' + r.id, s = stamp(k, r); seen[key] = 1; if (me.sent[key] !== s) rows.push({ kind: k, id: r.id, rec: out(k, r), s: s }); }); });
    Object.keys(me.sent).forEach(function (key) { if (!seen[key]) { var i = key.indexOf(':');
      rows.push({ kind: key.slice(0, i), id: key.slice(i + 1), rec: { id: key.slice(i + 1), updated: new Date().toISOString() }, deleted: true, s: null }); } });
    if (!rows.length) return Promise.resolve({ taken: 0, kept: 0, refused: [] });
    var batches = []; for (var i = 0; i < rows.length; i += 400) batches.push(rows.slice(i, i + 400));
    var total = { taken: 0, kept: 0, refused: [] };
    return batches.reduce(function (pr, b) { return pr.then(function () {
      return rpc('ta_sync_push', { p_profile: p, rows: b.map(function (r) { return { kind: r.kind, id: r.id, rec: r.rec, deleted: !!r.deleted }; }) }).then(function (res) {
        var bad = {}; (res.refused || []).forEach(function (x) { bad[x.kind + ':' + x.id] = x.why; });
        b.forEach(function (r) { var key = r.kind + ':' + r.id; if (bad[key]) return; if (r.deleted) delete me.sent[key]; else me.sent[key] = r.s; });
        total.taken += res.taken || 0; total.kept += res.kept || 0; total.refused = total.refused.concat(res.refused || []); keep(); }); }); }, Promise.resolve()).then(function () { return total; });
  }

  // ---- has each invite been accepted? (Logan 2026-12-07 10:54Z: "show if someone accepted the trip invitation") -------
  // The account keeps each invite's state (pending, accepted, revoked, and when it runs out); only the trip's owner can read
  // it. After each sync the trip's own invite list on this device takes it on: Accepted, Not accepted yet or Expired.
  function checkInvites() { var p = pid(), x = X();
    if (!x.db.trips.some(function (t) { return (t.invites || []).some(function (i) { return i.status === 'sent' || i.status === 'expired' || i.status === 'failed'; }); })) return Promise.resolve(0);
    return A.fresh().then(function (s) { if (!s) return 0;
      return A.call('/rest/v1/ta_trip_invites?select=id,trip_id,email,status,expires&profile_id=eq.' + encodeURIComponent(p) + '&order=created.desc&limit=1000', {}, s.token).then(function (rows) {
        if (!Array.isArray(rows) || pid() !== p) return 0; var n = 0, now = Date.now(), db = X().db;
        db.trips.forEach(function (t) { (t.invites || []).forEach(function (i) {
          var mine = rows.filter(function (r) { return r.id === i.inviteId || (r.trip_id === t.id && String(r.email).toLowerCase() === String(i.email).toLowerCase()); });
          if (!mine.length) return;
          var r = mine.filter(function (q) { return q.status === 'accepted'; })[0] || mine[0];      // newest first; any accepted one counts
          var to = r.status === 'accepted' ? 'joined' : r.status === 'revoked' ? 'revoked' : Date.parse(r.expires) < now ? 'expired' : 'sent';
          if (i.status !== to && (i.status !== 'failed' || to === 'joined')) { i.status = to; if (to === 'joined' && !i.joined) i.joined = X().today(); n++; } }); });
        if (n) { X().save(); X().render(); } return n; }); }).catch(function () { return 0; }); }

  function profileUp(p) { var c = current(); return rpc('ta_profile_ensure', { p_profile: p, p_name: c.name || null, p_emoji: c.emoji || null, p_home: c.homeCity || null, p_kind: c.kind === 'professional' ? 'professional' : 'personal' }); }

  // one full round for the profile in use: make sure it exists, pull, then push
  function syncNow() {
    if (!signedIn()) return Promise.reject(new Error('Sign in to keep your log in your account.'));
    if (busy) { again = true; return busy; }
    var p = pid();
    busy = profileUp(p).then(function () { return pull(p); }).then(function (got) { return push(p).then(function (res) {
      var n = res.refused.length;
      last = { at: new Date().toISOString(), err: n ? n + (n === 1 ? ' record was' : ' records were') + ' not kept: ' + res.refused[0].why : '',
        text: 'Kept in your account' + (got ? ', ' + got + ' newer from another device' : '') + '. Last synced ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '.' };
      note(); paintShared(); checkInvites(); return res; }); })
      .catch(function (e) { last = { at: new Date().toISOString(), text: 'Not synced: ' + e.message, err: e.message }; note(); throw e; })
      .then(function (r) { busy = null; if (again) { again = false; later(); } return r; }, function (e) { busy = null; throw e; });
    return busy;
  }
  function later(ms) { clearTimeout(timer); if (signedIn()) timer = setTimeout(function () { syncNow().catch(function () { /* tried again on the next change */ }); }, ms || 4000); }
  function note() { var n = document.getElementById('saved-note'); if (n && last.text) n.textContent = last.err ? last.text + (last.err !== last.text ? ' ' + last.err : '') : last.text; }

  // ---- "Shared with you" on the trips page ---------------------------------------------------------------------------
  function esc(s) { return X().esc(s); }
  function paintShared() {
    var list = document.getElementById('trip-list'); if (!list) return;
    var box = document.getElementById('cloud-shared'); if (box) box.remove();
    var trips = st.shared.filter(function (s) { return s.kind === 'trips'; }), loose = st.shared.filter(function (s) { return s.kind !== 'trips' && !trips.some(function (t) { return t.owner === s.owner && t.profile_id === s.profile_id && t.id === s.rec.tripId; }); });
    if (!trips.length && !loose.length) return;
    box = document.createElement('div'); box.id = 'cloud-shared'; box.className = 'cloud-shared';
    box.innerHTML = '<h4>Shared with you</h4>' + trips.map(function (t) {
      var parts = st.shared.filter(function (s) { return s.owner === t.owner && s.profile_id === t.profile_id && s.rec && s.rec.tripId === t.id; });
      var legs = parts.filter(function (s) { return s.kind === 'legs'; }).length, items = parts.filter(function (s) { return s.kind === 'items'; }).length;
      return '<div class="item cloud-trip"><b>' + esc(t.rec.name || 'A trip') + '</b> <span class="pill">' + esc(t.role === 'editor' ? 'Can edit' : t.role === 'assigned' ? 'You are on it' : 'Can view') + '</span><br><span class="meta">' +
        esc([t.rec.destination, [t.rec.start, t.rec.end].filter(Boolean).join(' to ')].filter(Boolean).join(' · ')) + ' · ' + legs + ' journeys · ' + items + ' items' + (t.rec.byName ? ' · by ' + esc(t.rec.byName) : '') + '</span></div>'; }).join('') +
      (loose.length ? '<div class="item"><span class="meta">' + loose.length + ' more journeys or items have you on them.</span></div>' : '');
    list.parentNode.insertBefore(box, list);
  }

  // ---- invite links: #invite/<token> ----------------------------------------------------------------------------------
  function inviteFromLink() {
    var m = /^#invite\/([0-9a-f]{48})$/.exec(location.hash); var tok = m ? m[1] : sessionStorage.getItem('ta.invite');
    if (!tok) return; if (m) { sessionStorage.setItem('ta.invite', tok); history.replaceState(null, '', location.pathname + location.search + '#app/trips'); }
    A.call('/rest/v1/rpc/ta_invite_peek', { method: 'POST', body: { token: tok } }).then(function (d) {
      if (!d) { sessionStorage.removeItem('ta.invite'); return; }
      var body = '<p>' + esc(d.from) + (d.handle ? ' (@' + esc(d.handle) + ')' : '') + ' invited you to <b>' + esc(d.trip || 'a trip') + '</b>' + (d.destination ? ' in ' + esc(d.destination) : '') + (d.month ? ', ' + esc(d.month) : '') + '.</p>' +
        (d.status !== 'pending' ? '<p class="small">This invite is ' + esc(d.status) + '.</p>' : signedIn() ? '<p class="small">Joining adds the trip to "Shared with you" for your profile in use, and makes you friends with ' + esc(d.from) + '.</p>' : '<p class="small">Sign in or create a free account to join. The invite waits for you.</p>');
      X().openDialog('Trip invite', body, function () {
        if (d.status !== 'pending') { sessionStorage.removeItem('ta.invite'); return; }
        if (!signedIn()) { A.signIn(); return; }
        rpc('ta_invite_accept', { token: tok, p_profile: pid() }).then(function () { sessionStorage.removeItem('ta.invite'); X().say && X().say('You joined the trip.'); return syncNow(); }, function (e) { X().say && X().say(e.message); });
      });
    }, function () { /* offline: the link is kept for later */ });
  }

  // ---- wiring --------------------------------------------------------------------------------------------------------
  TA.cloud = { syncNow: syncNow, status: function () { return { on: signedIn(), at: last.at, text: last.text || (signedIn() ? 'Your travel profiles and log are kept in your account.' : 'Sign in to keep your log in your account.'), error: last.err }; },
    shared: function () { return st.shared.slice(); }, checkInvites: checkInvites, assign: function (kind, id, who, role, on) { return rpc('ta_assign', { p_profile: pid(), p_kind: kind, p_id: id, who: who, p_role: role || 'traveler', p_on: on !== false }); },
    share: function (tripId, handle, role) { return syncNow().then(function () { return rpc('ta_trip_share', { p_profile: pid(), p_trip: tripId, h: String(handle).replace(/^@/, ''), p_role: role || 'viewer' }); }); },
    sharedWithMe: function () { return rpc('ta_shared_with_me', { p_profile: pid() }); },
    // Rova's tip from the advanced profile (coordinator 13:32Z contract): at most one row {id, tip, places, made}, and how it went
    tip: function () { return rpc('ta_my_tip', { p_profile: pid() }).then(function (r) { return Array.isArray(r) && r[0] && r[0].tip ? r[0] : null; }); },
    tipMark: function (id, what) { if (!/^(shown|opened|planned|dismissed)$/.test(what) || !/^\d{1,18}$/.test(String(id))) return Promise.resolve(null);
      var b = {}; b[what] = new Date().toISOString();
      return A.fresh().then(function (s) { if (!s) return null; return A.call('/rest/v1/ta_profile_tips?id=eq.' + id, { method: 'PATCH', body: b, headers: { Prefer: 'return=minimal' } }, s.token); }); },
    // activity voting and expense splitting on a trip (mine, or one shared with me: o = {owner, profile} from shared())
    vote: function (tripId, itemId, vote, note, o) { o = o || {}; return rpc('ta_vote', { p_profile: o.profile || pid(), p_trip: tripId, p_item: itemId, p_vote: vote == null ? null : vote, p_note: note || '', p_as: pid(), p_owner: o.owner || null }); },
    votes: function (tripId, o) { o = o || {}; return rpc('ta_trip_votes', { p_profile: o.profile || pid(), p_trip: tripId, p_owner: o.owner || null }); },
    balances: function (tripId, o) { o = o || {}; return syncNow().catch(function () {}).then(function () { return rpc('ta_trip_balances', { p_profile: o.profile || pid(), p_trip: tripId, p_owner: o.owner || null }); }); },
    forget: function () { st = { v: 1, by: {}, shared: [] }; try { localStorage.removeItem(KEY); } catch (e) { /* nothing kept */ } paintShared(); } };
  TA.hooks.push(function () { paintShared(); later(); });                  // every render follows a save or a profile switch
  A.onChange.push(function (on) { if (on) { syncNow().catch(function () {}); inviteFromLink(); } });
  window.addEventListener('hashchange', inviteFromLink);
  window.addEventListener('online', function () { later(500); });
  window.addEventListener('ta:trip-saved', function () { later(200); });   // Save Trip goes up at once
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') later(800); });
  if (signedIn()) later(300); paintShared(); inviteFromLink();
})();
