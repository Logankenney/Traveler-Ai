(function () {
  'use strict';
  var TA = window.TravelerAi, C = window.TA_ACCOUNT || {};
  if (!TA || !TA.ext || !TA.account || !C.url || typeof window.TA_DEMO === 'function' || window.TA_HOOK) return;
  var KEY = 'ta.cloud', KINDS = ['trips', 'legs', 'items', 'reminders', 'checks', 'wishes', 'settings', 'settles'], PID = /^[a-z0-9][a-z0-9-]{0,39}$/;
  var X = function () { return TA.ext(); }, A = TA.account, busy = null, again = false, timer = 0, last = { at: '', text: '', err: '' };
  var st = (function () { try { var x = JSON.parse(localStorage.getItem(KEY)); if (x && x.v === 1) return x; } catch (e) { } return { v: 1, by: {}, shared: [] }; })();
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { } }
  function pid() { try { var a = TA.profiles && TA.profiles.active(); a = a && typeof a === 'object' ? a.id : a; return PID.test(a || '') ? a : 'me'; } catch (e) { return 'me'; } }
  function current() { try { return (TA.profiles && TA.profiles.current && TA.profiles.current()) || {}; } catch (e) { return {}; } }
  function signedIn() { return !!(TA.signedIn && TA.signedIn()); }
  function rpc(name, body) { return A.fresh().then(function (s) { if (!s) throw new Error('Sign in first.'); return A.call('/rest/v1/rpc/' + name, { method: 'POST', body: body || {} }, s.token); }); }

  function out(kind, r) { var c = {}; Object.keys(r).forEach(function (k) { if (!(kind === 'trips' && k === 'invites')) c[k] = r[k]; }); return c; }
  function stamp(kind, r) { var c = out(kind, r); return r.updated ? String(r.updated) : 'h' + hash(JSON.stringify(c)); }
  function hash(t) { var h = 5381; for (var i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }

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
        if (r.deleted) { if (i >= 0) { list.splice(i, 1); n++; } delete me.sent[r.kind + ':' + r.id];
          db.archive = db.archive || []; if (r.rec && r.kind !== 'settings' && !db.archive.some(function (a) { return a.archivedFrom === r.kind && a.id === r.id; })) { var c = JSON.parse(JSON.stringify(r.rec)); c.archivedFrom = r.kind; c.archivedAt = r.updated || new Date().toISOString(); db.archive.push(c); n++; } return; }
        var local = i >= 0 ? list[i] : null;
        if (local && local.updated && r.rec.updated && String(local.updated) > String(r.rec.updated)) return;
        var rec = r.rec; if (local && r.kind === 'trips' && local.invites) rec.invites = local.invites;
        if (local && JSON.stringify(local) === JSON.stringify(rec)) { me.sent[r.kind + ':' + r.id] = stamp(r.kind, rec); return; }
        if (i >= 0) list[i] = rec; else list.push(rec); me.sent[r.kind + ':' + r.id] = stamp(r.kind, rec); n++;
      });
      st.shared = Object.keys(shared).map(function (k) { return shared[k]; }).slice(0, 2000); keep(); alertAsks(); pushOn();
      if (n && pid() === p) TA.replace(db);
      return n;
    });
  }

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

  function checkInvites() { var p = pid(), x = X();
    if (!x.db.trips.some(function (t) { return (t.invites || []).some(function (i) { return i.status === 'sent' || i.status === 'expired' || i.status === 'failed'; }); })) return Promise.resolve(0);
    return A.fresh().then(function (s) { if (!s) return 0;
      return A.call('/rest/v1/ta_trip_invites?select=id,trip_id,email,status,expires&profile_id=eq.' + encodeURIComponent(p) + '&order=created.desc&limit=1000', {}, s.token).then(function (rows) {
        if (!Array.isArray(rows) || pid() !== p) return 0; var n = 0, now = Date.now(), db = X().db;
        db.trips.forEach(function (t) { (t.invites || []).forEach(function (i) {
          var mine = rows.filter(function (r) { return r.id === i.inviteId || (r.trip_id === t.id && String(r.email).toLowerCase() === String(i.email).toLowerCase()); });
          if (!mine.length) return;
          var r = mine.filter(function (q) { return q.status === 'accepted'; })[0] || mine[0];
          var to = r.status === 'accepted' ? 'joined' : r.status === 'revoked' ? 'revoked' : Date.parse(r.expires) < now ? 'expired' : 'sent';
          if (i.status !== to && (i.status !== 'failed' || to === 'joined')) { i.status = to; if (to === 'joined' && !i.joined) i.joined = X().today(); if (to === 'joined' && !i.joinedAt) i.joinedAt = new Date().toISOString(); n++; } }); });
        if (n) { X().save(); X().render(); } return n; }); }).catch(function () { return 0; }); }

  function profileUp(p) { var c = current(); return rpc('ta_profile_ensure', { p_profile: p, p_name: c.name || null, p_emoji: c.emoji || null, p_home: c.homeCity || null, p_kind: c.kind === 'professional' ? 'professional' : 'personal' }); }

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
  function later(ms) { clearTimeout(timer); if (signedIn()) timer = setTimeout(function () { syncNow().catch(function () { }); }, ms || 4000); }
  function note() { var n = document.getElementById('saved-note'); if (n && last.text) n.textContent = last.err ? last.text + (last.err !== last.text ? ' ' + last.err : '') : last.text; }

  function esc(s) { return X().esc(s); }
  var SEEN = 'ta.voteseen', MINE = 'ta.cvmine';
  function jget(k) { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } }
  function jset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function asks() { var now = new Date().toISOString(); return st.shared.filter(function (s) { var r = s.rec; return s.kind === 'items' && r && r.voteAsk && r.plan === 'idea' && !r.archived && /^\d{4}-/.test(String(r.voteBy || '')) && r.voteBy > now; }); }
  function tripOf(s) { return st.shared.filter(function (q) { return q.kind === 'trips' && q.owner === s.owner && q.profile_id === s.profile_id && q.id === s.rec.tripId; })[0]; }
  function when(iso) { try { return new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return String(iso).slice(0, 10); } }
  function kindOf(s) { return s.rec.category === 'hotel' ? 'a stay' : /^(restaurant|food|drink|bar)$/.test(s.rec.category) ? 'a place to eat' : 'a plan'; }
  function askKey(s) { return s.owner + '|' + s.profile_id + '|' + s.id + '|' + s.rec.voteAt; }
  function alertAsks() { var seen = jget(SEEN + ':' + pid()) || [], fresh = asks().filter(function (s) { return seen.indexOf(askKey(s)) < 0; }); if (!fresh.length) return;
    jset(SEEN + ':' + pid(), seen.concat(fresh.map(askKey)).slice(-300));
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    fresh.slice(0, 3).forEach(function (s) { var t = tripOf(s); try { new Notification('Traveler Ai · vote on ' + kindOf(s), { body: (s.rec.byName || 'Someone') + ' asks you to vote on ' + (s.rec.name || kindOf(s)) + (t ? ' for ' + (t.rec.name || 'the trip') : '') + ' by ' + when(s.rec.voteBy) + '.', tag: 'ta-vote-' + s.id }); } catch (e) { } }); }
  function voteBox() { var a = asks(); if (!a.length) return ''; var mine = jget(MINE + ':' + pid()) || {};
    return '<div class="cloud-votes"><h4>Votes for you</h4>' + (('Notification' in window) && Notification.permission === 'default' ? '<button type="button" class="link small" data-cv-alerts>Alert me when I am asked</button>' : '') + a.map(function (s, n) { var t = tripOf(s), m = mine[askKey(s)];
      return '<div class="item" data-cv="' + n + '"><b>' + esc(s.rec.name || 'A stay') + '</b><br><span class="meta">' + esc([t && t.rec.name, s.rec.byName ? 'asked by ' + s.rec.byName : '', 'vote by ' + when(s.rec.voteBy)].filter(Boolean).join(' · ')) + '</span>' +
        '<div class="sp-votes" role="group" aria-label="Votes">' + [[1, '👍'], [0, '🤔'], [-1, '👎']].map(function (q) { return '<button type="button" class="pill' + (m && m.v === q[0] ? ' current' : '') + '" aria-pressed="' + !!(m && m.v === q[0]) + '" data-cv-vote="' + q[0] + '">' + q[1] + '</button>'; }).join('') + '</div>' +
        '<form class="cloud-alt" data-cv-alt><input name="alt" maxlength="80" placeholder="Suggest another ' + kindOf(s).replace(/^an? /, '') + '" aria-label="Suggest another ' + kindOf(s).replace(/^an? /, '') + '" value="' + esc(m && m.alt || '') + '"><button class="btn small ghost">Suggest</button></form><span class="small" aria-live="polite" data-cv-msg></span></div>'; }).join('') + '</div>'; }
  function castVote(box, el, alt) { var it = el.closest('[data-cv]'), s = it && asks()[+it.dataset.cv], msg = it && it.querySelector('[data-cv-msg]'); if (!s) return; var mine = jget(MINE + ':' + pid()) || {}, k = askKey(s), m = mine[k] || {};
    if (alt != null) { alt = String(alt).trim().slice(0, 80); if (!alt) return;
      var dup = st.shared.some(function (q) { return q.kind === 'items' && q.owner === s.owner && q.profile_id === s.profile_id && q.rec && q.rec.tripId === s.rec.tripId && q.rec.category === s.rec.category && !q.rec.archived && String(q.rec.name || '').toLowerCase() === alt.toLowerCase(); });
      if (dup) { if (msg) msg.textContent = alt + ' is already an option.'; return; } m.alt = alt; if (m.v == null) m.v = 0; }
    else m.v = +el.dataset.cvVote;
    rpc('ta_vote', { p_profile: s.profile_id, p_trip: s.rec.tripId, p_item: s.id, p_vote: m.v, p_note: m.alt ? 'Instead: ' + m.alt : '', p_as: pid(), p_owner: s.owner }).then(function () {
      mine[k] = m; jset(MINE + ':' + pid(), mine); paintShared(); var b2 = document.querySelector('[data-cv="' + it.dataset.cv + '"] [data-cv-msg]'); if (b2) b2.textContent = alt != null ? 'Sent your suggestion.' : 'Your vote is in.'; }, function (e) { if (msg) msg.textContent = e.message; }); }
  function canPush() { return signedIn() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && Notification.permission === 'granted' && location.protocol === 'https:'; }
  function keyBytes(k) { var t = atob(String(k).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(k).length + 3) % 4)), u = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; }
  function pushFn(method, body) { return A.fresh().then(function (s) { if (!s) throw new Error('Sign in first.'); return A.call('/functions/v1/vote-push', { method: method, body: body }, s.token); }); }
  function pushOn() { if (!canPush()) return Promise.resolve(false); var me = pid();
    return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription().then(function (sub) { return sub || pushFn('GET').then(function (d) {
      if (!d || !d.publicKey) throw new Error('Alerts are not ready yet.'); return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(d.publicKey) }); }); }); })
      .then(function (sub) { var j = sub.toJSON(), k = j.endpoint + '|' + me; if (st.push === k) return true;
        return rpc('ta_push_subscribe', { p_profile: me, p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }).then(function () { st.push = k; keep(); return true; }); })
      .catch(function () { return false; }); }
  function askPush(tripId, itemId) { if (!signedIn()) return Promise.resolve(null); return syncNow().catch(function () { }).then(function () { return pushFn('POST', { profile: pid(), tripId: tripId, itemId: itemId }); }).catch(function () { return null; }); }
  function paintShared() {
    var list = document.getElementById('trip-list'); if (!list) return;
    var box = document.getElementById('cloud-shared'); if (box) box.remove();
    var trips = st.shared.filter(function (s) { return s.kind === 'trips'; }), loose = st.shared.filter(function (s) { return s.kind !== 'trips' && !trips.some(function (t) { return t.owner === s.owner && t.profile_id === s.profile_id && t.id === s.rec.tripId; }); });
    var vb = voteBox(); if (!trips.length && !loose.length && !vb) return;
    box = document.createElement('div'); box.id = 'cloud-shared'; box.className = 'cloud-shared';
    box.addEventListener('click', function (ev) { var b = ev.target.closest('[data-cv-vote], [data-cv-alerts]'); if (!b) return;
      if (b.hasAttribute('data-cv-alerts')) { Notification.requestPermission().then(function () { paintShared(); return pushOn(); }, function () { }); return; } castVote(box, b); });
    box.addEventListener('submit', function (ev) { var f = ev.target.closest('[data-cv-alt]'); if (!f) return; ev.preventDefault(); castVote(box, f, f.elements.namedItem('alt').value); });
    box.innerHTML = vb + (trips.length || loose.length ? '<h4>Shared with you</h4>' : '') + trips.map(function (t) {
      var parts = st.shared.filter(function (s) { return s.owner === t.owner && s.profile_id === t.profile_id && s.rec && s.rec.tripId === t.id; });
      var legs = parts.filter(function (s) { return s.kind === 'legs'; }).length, items = parts.filter(function (s) { return s.kind === 'items'; }).length;
      return '<div class="item cloud-trip"><b>' + esc(t.rec.name || 'A trip') + '</b> <span class="pill">' + esc(t.role === 'editor' ? 'Can edit' : t.role === 'assigned' ? 'You are on it' : 'Can view') + '</span><br><span class="meta">' +
        esc([t.rec.destination, [t.rec.start, t.rec.end].filter(Boolean).join(' to ')].filter(Boolean).join(' · ')) + ' · ' + legs + ' journeys · ' + items + ' items' + (t.rec.byName ? ' · by ' + esc(t.rec.byName) : '') + '</span></div>'; }).join('') +
      (loose.length ? '<div class="item"><span class="meta">' + loose.length + ' more journeys or items have you on them.</span></div>' : '');
    list.parentNode.insertBefore(box, list);
  }

  // "Stop these emails" in an invite: puts the address on the do-not-email list, no sign-in needed
  function stopFromLink() { var m = /^#invite-stop\/([0-9a-f]{48})$/.exec(location.hash); if (!m) return;
    history.replaceState(null, '', location.pathname + location.search + '#features'); window.dispatchEvent(new Event('hashchange'));
    var x = X(), tell = function (t) { x.openDialog('Invite emails', '<p>' + x.esc(t) + '</p>', function () { return null; }); var ok = document.getElementById('dlg-ok'); if (ok) ok.textContent = 'OK'; };
    A.call('/rest/v1/rpc/ta_invite_stop', { method: 'POST', body: { token: m[1] } }).then(function (ok) {
      tell(ok ? 'Done. Traveler Ai will not send invite emails to your address again.' : 'That link has expired or is not right, so nothing changed.'); }, function () { tell('That did not go through. Please try the link again later.'); }); }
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
        if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(pushOn, function () { });
        rpc('ta_invite_accept', { token: tok, p_profile: pid() }).then(function () { sessionStorage.removeItem('ta.invite'); X().say && X().say('You joined the trip.'); return syncNow(); }, function (e) { X().say && X().say(e.message); });
      });
    }, function () { });
  }

  // Logan 2026-12-10 02:52Z: a friend invite emailed to someone not on Traveler Ai yet; signing in makes you friends
  function friendFromLink() {
    var m = /^#friend-invite\/([0-9a-f]{48})$/.exec(location.hash); var tok = m ? m[1] : sessionStorage.getItem('ta.finvite');
    if (!tok) return; if (m) { sessionStorage.setItem('ta.finvite', tok); history.replaceState(null, '', location.pathname + location.search + '#traveler/friends'); }
    A.call('/rest/v1/rpc/ta_friend_invite_peek', { method: 'POST', body: { token: tok } }).then(function (d) {
      if (!d) { sessionStorage.removeItem('ta.finvite'); return; }
      var body = '<p>' + esc(d.from) + (d.handle ? ' (@' + esc(d.handle) + ')' : '') + ' wants to be friends on Traveler Ai.</p>' +
        (d.status !== 'pending' ? '<p class="small">This invite is ' + esc(d.status) + '.</p>' : signedIn() ? '<p class="small">Accepting makes you friends, for your profile in use.</p>' : '<p class="small">Create a free account or sign in to accept. The invite waits for you.</p>');
      X().openDialog('Friend invite', body, function () {
        if (d.status !== 'pending') { sessionStorage.removeItem('ta.finvite'); return; }
        if (!signedIn()) { (A.signUp || A.signIn)(); return; }
        rpc('ta_friend_invite_accept', { token: tok, p_profile: pid() }).then(function () { sessionStorage.removeItem('ta.finvite'); X().say && X().say('You are now friends' + (d.handle ? ' with @' + d.handle : '') + '.'); return syncNow(); }, function (e) { X().say && X().say(e.message); });
      });
    }, function () { });
  }

  TA.cloud = { syncNow: syncNow, status: function () { return { on: signedIn(), at: last.at, text: last.text || (signedIn() ? 'Your travel profiles and log are kept in your account.' : 'Sign in to keep your log in your account.'), error: last.err }; },
    shared: function () { return st.shared.slice(); }, checkInvites: checkInvites, assign: function (kind, id, who, role, on) { return rpc('ta_assign', { p_profile: pid(), p_kind: kind, p_id: id, who: who, p_role: role || 'traveler', p_on: on !== false }); },
    unshare: function (tripId, handle) { return rpc('ta_trip_unshare', { p_profile: pid(), p_trip: tripId, h: String(handle).replace(/^@/, '') }); },
    share: function (tripId, handle, role) { return syncNow().then(function () { return rpc('ta_trip_share', { p_profile: pid(), p_trip: tripId, h: String(handle).replace(/^@/, ''), p_role: role || 'viewer' }); }); },
    sharedWithMe: function () { return rpc('ta_shared_with_me', { p_profile: pid() }); },
    tip: function () { return rpc('ta_my_tip', { p_profile: pid() }).then(function (r) { return Array.isArray(r) && r[0] && r[0].tip ? r[0] : null; }); },
    tipMark: function (id, what) { if (!/^(shown|opened|planned|dismissed)$/.test(what) || !/^\d{1,18}$/.test(String(id))) return Promise.resolve(null);
      var b = {}; b[what] = new Date().toISOString();
      return A.fresh().then(function (s) { if (!s) return null; return A.call('/rest/v1/ta_profile_tips?id=eq.' + id, { method: 'PATCH', body: b, headers: { Prefer: 'return=minimal' } }, s.token); }); },
    pushOn: pushOn, askPush: askPush,
    vote: function (tripId, itemId, vote, note, o) { o = o || {}; return rpc('ta_vote', { p_profile: o.profile || pid(), p_trip: tripId, p_item: itemId, p_vote: vote == null ? null : vote, p_note: note || '', p_as: pid(), p_owner: o.owner || null }); },
    votes: function (tripId, o) { o = o || {}; return rpc('ta_trip_votes', { p_profile: o.profile || pid(), p_trip: tripId, p_owner: o.owner || null }); },
    balances: function (tripId, o) { o = o || {}; return syncNow().catch(function () {}).then(function () { return rpc('ta_trip_balances', { p_profile: o.profile || pid(), p_trip: tripId, p_owner: o.owner || null }); }); },
    forget: function () { st = { v: 1, by: {}, shared: [] }; try { localStorage.removeItem(KEY); } catch (e) { } paintShared(); } };
  TA.hooks.push(function () { paintShared(); later(); });
  A.onChange.push(function (on) { if (on) { syncNow().catch(function () {}); inviteFromLink(); friendFromLink(); } });
  window.addEventListener('hashchange', inviteFromLink); window.addEventListener('hashchange', friendFromLink); window.addEventListener('hashchange', stopFromLink);
  window.addEventListener('online', function () { later(500); });
  window.addEventListener('ta:trip-saved', function () { later(200); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') later(800); });
  if (signedIn()) later(300); paintShared(); stopFromLink(); inviteFromLink(); friendFromLink();
})();
