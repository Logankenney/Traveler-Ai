// Traveler Ai: travel paper numbers and the passport picture, synced locked (Logan 2026-12-09 06:50Z, "keep them synced
// once the user has created a profile"). Once signed in, the owner sets a passcode. It never leaves the browser: a key is
// made from it (PBKDF2, SHA-256, 600,000 rounds, a random salt) and everything is sealed with AES-GCM before it is sent,
// so the server keeps only sealed text it cannot open (table ta_vault, the owner's rows only). Each device asks for the
// passcode once and keeps the key so that it cannot be read back out. Signed out, everything stays on the device.
(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext) return;
  var DEMO = typeof window.TA_DEMO === 'function', ROUNDS = 600000, CHECK = 'traveler-ai-vault', last = 0, busy = null, note = '';
  var X = function () { return TA.ext(); }, esc = function (s) { return X().esc(s); };
  function A() { return TA.account; }
  function P() { return TA.papers && TA.papers._vault; }
  function b64(buf) { var s = '', a = new Uint8Array(buf); for (var i = 0; i < a.length; i += 32768) s += String.fromCharCode.apply(null, a.subarray(i, i + 32768)); return btoa(s); }
  function unb64(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  function prof() { try { return TA.profiles && TA.profiles.active() || 'me'; } catch (e) { return 'me'; } }
  function sess() { return A() && A().on() ? A().fresh() : Promise.resolve(null); }
  function rest(path, o) { return sess().then(function (s) { if (!s) throw new Error('Sign in first.'); return A().call('/rest/v1/' + path, o || {}, s.token); }); }
  function uid() { return sess().then(function (s) { return s ? s.uid : ''; }); }
  function q(v) { return encodeURIComponent(v); }

  function derive(pass, salt) { var c = crypto.subtle;
    return c.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return c.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: ROUNDS }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }); }
  function seal(key, bytes) { var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, bytes).then(function (ct) { return { iv: b64(iv), ct: b64(ct) }; }); }
  function open(key, r) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(r.iv) }, key, unb64(r.ct)); }
  function myKey() { return uid().then(function (u) { if (!u || !P()) return null; return P().tx('readonly', function (st) { return st.get('vault|' + u); }).then(function (r) { return r && r.k || null; }); }); }
  function keepKey(k) { return uid().then(function (u) { return P().tx('readwrite', function (st) { return st.put({ id: 'vault|' + u, k: k }); }); }); }
  function checkRow() { return rest('ta_vault?select=salt,iv,ct&profile=eq.*&item=eq.__check').then(function (r) { return r && r[0] || null; }); }
  function upsert(rows) { return rest('ta_vault?on_conflict=owner,profile,item', { method: 'POST', body: rows, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } }); }

  // off: signed out or the sample; new: no passcode yet; locked: a passcode, not on this device yet; on: synced
  function status() { if (DEMO || !window.crypto || !crypto.subtle || !A() || !A().on()) return Promise.resolve('off');
    return myKey().then(function (k) { return k ? 'on' : checkRow().then(function (r) { return r ? 'locked' : 'new'; }); }).catch(function () { return 'off'; }); }
  function setPass(pass) { var salt = crypto.getRandomValues(new Uint8Array(16));
    return derive(pass, salt).then(function (k) { return seal(k, new TextEncoder().encode(CHECK)).then(function (s) {
      return upsert([{ profile: '*', item: '__check', salt: b64(salt), iv: s.iv, ct: s.ct }]); }).then(function () { return keepKey(k); }); }).then(function () { return sync(true); }); }
  function unlock(pass) { return checkRow().then(function (r) { if (!r) throw new Error('Set a passcode first.');
    return derive(pass, unb64(r.salt)).then(function (k) { return open(k, r).then(function (b) { if (new TextDecoder().decode(b) !== CHECK) throw new Error('x'); return k; }, function () { throw new Error('That passcode does not open them. Try again.'); }); }); })
    .then(keepKey).then(function () { return sync(true); }); }

  function pushNum(id, v) { return myKey().then(function (k) { if (!k) return;
    return seal(k, new TextEncoder().encode(String(v || ''))).then(function (s) { return upsert([{ profile: prof(), item: 'num|' + id, iv: s.iv, ct: s.ct, gone: !v }]); }); }).catch(function () { }); }
  function pushPic(p) { return myKey().then(function (k) { if (!k) return;
    return p.blob.arrayBuffer().then(function (buf) { return seal(k, new TextEncoder().encode(JSON.stringify({ w: p.w, h: p.h, added: p.added, d: b64(buf) }))); })
      .then(function (s) { return upsert([{ profile: prof(), item: 'pic|' + p.id, iv: s.iv, ct: s.ct }]); }); }).catch(function () { }); }
  function gonePic(id) { return myKey().then(function (k) { if (!k) return;
    return rest('ta_vault?profile=eq.' + q(prof()) + '&item=eq.' + q('pic|' + id), { method: 'PATCH', body: { gone: true }, headers: { Prefer: 'return=minimal' } }); }).catch(function () { }); }

  // bring what the other devices sent; send what only this device has
  function sync(force) { if (busy) return busy; if (!force && Date.now() - last < 30000) return Promise.resolve(); last = Date.now();
    busy = myKey().then(function (k) { if (!k) return; var pr = prof(), H = TA.passport && TA.passport.holder, papers = TA.traveler && TA.traveler.papers ? TA.traveler.papers.list(true) : [];
      return rest('ta_vault?select=item,gone&profile=eq.' + q(pr)).then(function (rows) { rows = rows || []; var on = {}; rows.forEach(function (r) { on[r.item] = r; });
        var fetch1 = function (items) { return items.length ? rest('ta_vault?select=item,iv,ct&profile=eq.' + q(pr) + '&item=in.(' + items.map(function (i) { return '"' + i + '"'; }).map(q).join(',') + ')') : Promise.resolve([]); };
        var nums = Promise.all(papers.map(function (p) { return P().get(p.id).then(function (v) { var r = on['num|' + p.id]; return { id: p.id, v: v, r: r }; }); })).then(function (L) {
          var want = L.filter(function (o) { return !o.v && o.r && !o.r.gone; }).map(function (o) { return 'num|' + o.id; });
          return fetch1(want).then(function (got) { return Promise.all((got || []).map(function (r) { return open(k, r).then(function (b) { return P().put(r.item.slice(4), new TextDecoder().decode(b), true); }); })); })
            .then(function () { return Promise.all(L.filter(function (o) { return o.v && !o.r; }).map(function (o) { return pushNum(o.id, o.v); })); }); });
        var pics = !H ? Promise.resolve() : H.list().then(function (mine) { var have = {}; mine.forEach(function (p) { have['pic|' + p.id] = 1; });
          var want = rows.filter(function (r) { return /^pic\|/.test(r.item) && !r.gone && !have[r.item]; }).map(function (r) { return r.item; });
          return fetch1(want).then(function (got) { return Promise.all((got || []).map(function (r) { return open(k, r).then(function (b) { var o = JSON.parse(new TextDecoder().decode(b));
              return H.put({ id: r.item.slice(4), blob: new Blob([unb64(o.d)], { type: 'image/jpeg' }), w: o.w, h: o.h, added: o.added }); }); })); })
            .then(function () { return Promise.all(mine.filter(function (p) { return !on['pic|' + p.id]; }).map(pushPic)); }); });
        return Promise.all([nums, pics]); }); })
      .then(function () { busy = null; if (TA.passport && TA.passport.refresh) TA.passport.refresh(); }, function (e) { busy = null; TA.vault.lastError = String(e && e.message || e); });
    return busy; }

  function paint(el) { status().then(function (st) { if (!el.isConnected) return;
    el.innerHTML = (note ? '<span class="pa-vnote">' + esc(note) + '</span> ' : '') + (st === 'on' ? '🔒 Synced to your other devices, locked with your passcode. Traveler Ai cannot read them.'
      : st === 'locked' ? 'Your numbers and passport picture are synced. <button type="button" class="link small" data-pa-vault="open">Enter your passcode</button> to bring them to this device.'
      : st === 'new' ? 'Numbers and your passport picture are on this device only. <button type="button" class="link small" data-pa-vault="set">Set a passcode</button> to sync them, locked, to your other devices.'
      : DEMO ? '' : 'Numbers and your passport picture stay on this device. <button type="button" class="link small" data-pa-vault="signin">Create a profile or sign in</button> to sync them, locked, to your other devices.');
    if (st === 'on') sync(); }); }
  function ask(set) { var x = X(); note = '';
    x.openDialog(set ? 'Set a passcode' : 'Enter your passcode',
      x.field('pass', 'Passcode (8 or more characters)', 'password', '', 'minlength="8" maxlength="128" autocomplete="' + (set ? 'new-password' : 'current-password') + '" required') +
      (set ? x.field('pass2', 'The passcode again', 'password', '', 'minlength="8" maxlength="128" autocomplete="new-password" required') : '') +
      '<p class="hint">🔒 It never leaves this device, and Traveler Ai cannot see it or reset it. Without it, your numbers and passport picture stay only on the devices that already have them.</p>',
      function (o) { if (String(o.pass || '').length < 8) return 'Use 8 or more characters.'; if (set && o.pass !== o.pass2) return 'The two passcodes are not the same.';
        note = 'Working…'; redraw(); (set ? setPass(o.pass) : unlock(o.pass)).then(function () { note = ''; redraw(); }, function (e) { note = e.message || 'That did not work.'; redraw(); }); return null; });
    var b = document.getElementById('dlg-ok'); if (b) b.textContent = set ? 'Set passcode' : 'Open'; }
  function redraw() { Array.prototype.forEach.call(document.querySelectorAll('[data-pa-vaultline]'), paint); }
  document.addEventListener('click', function (ev) { var b = ev.target.closest && ev.target.closest('[data-pa-vault]'); if (!b) return; var a = b.getAttribute('data-pa-vault');
    if (a === 'signin') { if (A()) (A().signUp || A().signIn)(); } else ask(a === 'set'); });
  if (A() && A().onChange) A().onChange.push(function () { last = 0; redraw(); });
  TA.vault = { status: status, paint: paint, sync: sync, pushNum: pushNum, pushPic: pushPic, gonePic: gonePic };
})();
