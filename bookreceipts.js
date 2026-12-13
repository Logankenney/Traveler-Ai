(function () {
  'use strict';
  // Booking receipts: the receipt file or screen grab kept with a booking. On this device in IndexedDB
  // (traveler-ai-receipts), and for a signed-in traveller also in their own folder of the private `receipts` bucket.
  // A picture or PDF whose text shows a payment card number is never kept.
  var TA = window.TravelerAi;
  if (!TA || !TA.ext) return;
  var C = window.TA_ACCOUNT || {}, DEMO = typeof window.TA_DEMO === 'function', UUID = /^[0-9a-f-]{36}$/, MAX = 10 * 1024 * 1024, SIDE = 2000;
  var TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };
  function X() { return TA.ext(); }
  function A() { return TA.account; }
  function hook() { return DEMO ? null : window.TA_HOOK || null; }
  function signedIn() { return !DEMO && !!(C.url && A() && A().on && A().on()); }
  function profile() { try { var a = TA.profiles && TA.profiles.active(); a = a && typeof a === 'object' ? a.id : a; return /^[a-z0-9][a-z0-9-]{0,39}$/.test(a || '') ? a : 'me'; } catch (e) { return 'me'; } }

  var idb = null;
  function open() { if (idb) return idb; idb = new Promise(function (ok, no) { if (!window.indexedDB) return no(new Error('This browser cannot keep receipts.'));
    var r = indexedDB.open('traveler-ai-receipts', 1); r.onupgradeneeded = function () { r.result.createObjectStore('files', { keyPath: 'id' }); };
    r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; }); return idb; }
  function tx(mode, fn) { return open().then(function (db) { return new Promise(function (ok, no) { var t = db.transaction('files', mode), st = t.objectStore('files'), out = fn(st);
    t.oncomplete = function () { ok(out && out.result !== undefined ? out.result : out); }; t.onerror = function () { no(t.error); }; }); }); }

  function luhnIn(text) { var m = String(text || '').match(/\b(?:\d[ -]?){12,18}\d\b/g) || [];
    return m.some(function (s) { var d = s.replace(/\D/g, ''), sum = 0; if (d.length < 13 || d.length > 19) return false;
      for (var i = 0; i < d.length; i++) { var v = +d[d.length - 1 - i]; if (i % 2) { v *= 2; if (v > 9) v -= 9; } sum += v; } return sum % 10 === 0; }); }
  function dataBlob(url) { var m = /^data:([^;,]+);base64,(.*)$/.exec(url || ''); if (!m) return null; var bin = atob(m[2]), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: m[1] }); }
  // a picture is drawn again (no camera or location data kept) and made no larger than SIDE pixels
  function clean(blob) { if (blob.type === 'application/pdf') return Promise.resolve(blob);
    return new Promise(function (ok, no) { var url = URL.createObjectURL(blob), img = new Image();
      img.onload = function () { var k = Math.min(1, SIDE / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); c.toBlob(function (b) { b ? ok(b) : no(new Error('This picture could not be read.')); }, 'image/jpeg', 0.88); };
      img.onerror = function () { URL.revokeObjectURL(url); no(new Error('This picture could not be read.')); }; img.src = url; }); }
  // the text of a receipt (for filling in the form and for the card number check)
  function textOf(blob, name) { var R = TA.receipts; if (!R || !R.fileText) return Promise.resolve('');
    var f; try { f = new File([blob], name || ('receipt.' + (TYPES[blob.type] || 'jpg')), { type: blob.type }); } catch (e) { f = blob; f.name = name || 'receipt'; }
    return R.fileText(f).then(function (r) { return r && r.text || ''; }, function () { return ''; }); }

  // keep: {blob, name, kind ('grab' | 'file' | 'download'), rec (record id), trip} -> the fields to put on the booking
  function keep(o) { if (DEMO) return Promise.reject(new Error('The demo keeps nothing.'));
    if (!o.blob || !(o.blob.type in TYPES)) return Promise.reject(new Error('A receipt is a JPEG or PNG picture or a PDF.'));
    if (o.blob.size > MAX) return Promise.reject(new Error('A receipt can be up to 10 MB.'));
    return clean(o.blob).then(function (b) { var id = profile() + '-' + X().uid(), at = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      return (o.text != null ? Promise.resolve(o.text) : textOf(b, o.name)).then(function (text) {
        if (luhnIn(text)) throw new Error('This receipt shows what looks like a full payment card number. Cover or crop it and add it again: Traveler Ai never keeps card numbers.');
        var row = { id: id, profile: profile(), rec: o.rec || '', trip: o.trip || '', blob: b, type: b.type, name: String(o.name || 'receipt').slice(0, 80), kind: o.kind || 'file', at: at };
        return tx('readwrite', function (st) { st.put(row); }).then(function () { return up(row); }).then(function (cloud) {
          return { rcpt: id, rcptType: b.type, rcptName: row.name, rcptKind: row.kind, rcptAt: at, rcptCloud: cloud || '', rcptDoc: o.doc || '' }; }); }); }); }
  // a signed-in traveller's copy: <account id>/<file id>.<ext> in the private bucket; never replaced or removed
  function up(row) { if (!signedIn() || !A().fresh) return Promise.resolve('');
    return A().fresh().then(function (s) { if (!s || !UUID.test(s.uid || '')) return '';
      var path = s.uid + '/' + row.id + '.' + TYPES[row.type];
      return fetch(C.url + '/storage/v1/object/receipts/' + path, { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { apikey: C.key, Authorization: 'Bearer ' + s.token, 'Content-Type': row.type, 'x-upsert': 'false' }, body: row.blob })
        .then(function (r) { return r.ok || r.status === 409 ? path : ''; }, function () { return ''; }); }, function () { return ''; }); }
  function get(b) { if (!b || !b.rcpt) return Promise.resolve(null);
    return tx('readonly', function (st) { return st.get(b.rcpt); }).then(function (r) { if (r && r.blob) return r.blob; return down(b); }, function () { return down(b); }); }
  function down(b) { if (!b.rcptCloud || !signedIn()) return Promise.resolve(null);
    return A().fresh().then(function (s) { if (!s) return null; return fetch(C.url + '/storage/v1/object/authenticated/receipts/' + b.rcptCloud, { credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { apikey: C.key, Authorization: 'Bearer ' + s.token } }).then(function (r) { return r.ok ? r.blob() : null; }).then(function (blob) {
        if (blob && !DEMO) tx('readwrite', function (st) { st.put({ id: b.rcpt, profile: profile(), blob: blob, type: blob.type, name: b.rcptName || 'receipt', kind: b.rcptKind || 'file', at: b.rcptAt || '' }); }).catch(function () { });
        return blob; }); }, function () { return null; }); }
  function view(b, title) { var x = X(), e = x.esc;
    return get(b).then(function (blob) { if (!blob) { x.openDialog('Receipt', '<p>' + (b.rcptCloud && !signedIn() ? 'Sign in to see this receipt: it is kept with your account.' : 'This receipt is kept on the device it was added on.') + '</p>', function () { return null; }); return done(); }
      var url = URL.createObjectURL(blob), pdf = blob.type === 'application/pdf';
      x.openDialog('Receipt: ' + title, (pdf ? '<p class="bk-rcpt-pdf">📄 ' + e(b.rcptName || 'Receipt') + ' <a class="btn small" href="' + url + '" target="_blank" rel="noopener" data-bk-pdf>Open the PDF</a></p>' : '<img class="bk-rcpt-view" src="' + url + '" alt="Receipt for ' + e(title) + '">') +
        '<p><a class="btn small ghost" href="' + url + '" download="' + e((b.rcptName || 'receipt').replace(/\.(pdf|jpe?g|png)$/i, '')) + '.' + (TYPES[blob.type] || 'jpg') + '">Download</a> ' +
        '<span class="small">' + e([b.rcptKind === 'grab' ? 'Screen grab' : b.rcptKind === 'download' ? 'Downloaded receipt' : 'Receipt file', b.rcptAt ? 'added ' + x.fmtDate(b.rcptAt.slice(0, 10)) : '', b.rcptCloud ? 'kept with your account' : 'kept on this device', b.rcptDoc ? 'filed as ' + b.rcptDoc : ''].filter(Boolean).join(' · ')) + '</span></p>',
        function () { return null; }); done(); }); }
  // a viewer: one Done button while it is open, Save again once it closes
  function done() { var ok = document.getElementById('dlg-ok'), d = document.getElementById('dlg'); if (!ok || !d) return; ok.textContent = 'Done';
    d.addEventListener('close', function () { ok.textContent = 'Save'; }, { once: true }); }

  // screen grab: the Windows app's Screen Grab (draw the frame with the mouse anywhere on the screen), else the
  // browser's own picker, where the traveller picks the booking window and one frame of it is kept
  function grab(meta) { var h = hook();
    if (h && h.grab) return new Promise(function (ok, no) { h.grab(meta || {}, function (err, r) { if (err || !r || !r.image) return no(new Error(err || 'The screen grab was cancelled.')); var b = dataBlob(r.image); b ? ok({ blob: b, doc: r.doc_no || '', how: 'app' }) : no(new Error('The screen grab could not be read.')); }); });
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return Promise.reject(new Error('This browser cannot take a screen grab. Take a screenshot and add it as a file.'));
    return navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'window' }, audio: false, selfBrowserSurface: 'exclude', preferCurrentTab: false }).then(function (stream) {
      return new Promise(function (ok, no) { var v = document.createElement('video'), stop = function () { stream.getTracks().forEach(function (t) { t.stop(); }); };
        v.muted = true; v.playsInline = true; v.srcObject = stream;
        v.onloadedmetadata = function () { v.play().then(function () { setTimeout(function () { var c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
          c.getContext('2d').drawImage(v, 0, 0); stop(); c.toBlob(function (b) { b ? ok({ blob: b, doc: '', how: 'browser' }) : no(new Error('The screen grab could not be read.')); }, 'image/png'); }, 350); }, function (e) { stop(); no(e); }); }; }); }); }

  // the Windows app hands a kept receipt to the owner's receipts program, which files it for review
  function send(b, meta) { var h = hook(); if (!h || !h.receipts || !b || !b.rcpt) return Promise.resolve(false);
    return get(b).then(function (blob) { if (!blob) return false; return new Promise(function (ok) { var fr = new FileReader();
      fr.onload = function () { h.receipts(Object.assign({}, meta || {}, { rcpt: b.rcpt, type: blob.type, data: fr.result }), function (err) { ok(!err); }); };
      fr.onerror = function () { ok(false); }; fr.readAsDataURL(blob); }); }, function () { return false; }); }

  // the newest receipt the Windows app finds in Downloads since the booking window opened
  function downloads(since) { var h = hook(); if (!h || !h.downloads) return Promise.resolve([]);
    return new Promise(function (ok) { h.downloads(since, function (list) { ok(Array.isArray(list) ? list : []); }); }); }
  function download(name, since) { var h = hook(); if (!h || !h.download) return Promise.resolve(null);
    return new Promise(function (ok) { h.download(name, since, function (r) { ok(r && r.data ? dataBlob(r.data) : null); }); }); }

  TA.bookreceipts = { keep: keep, get: get, send: send, view: view, grab: grab, textOf: textOf, luhnIn: luhnIn, downloads: downloads, download: download, dataBlob: dataBlob, signedIn: signedIn };
})();
