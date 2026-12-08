(function () {
  'use strict';
  var TA = window.TravelerAi, root = document.getElementById('trip-page');
  if (!TA || !TA.breakdown || !root || !window.HTMLCanvasElement) return;
  var DEMO = typeof window.TA_DEMO === 'function', W = 1080, H = 1350, BRAND = '@thetraveler.ai';
  var INK = '#140a1c', PAPER = '#f0e8f4', MAG = '#e05cd8', ACC = '#a0308f', NAVY = '#0b3d91', SKY = '#8cc4f0', LAND = '#2a1838';
  var KINDS = [['route', 'Route map'], ['numbers', 'Trip in numbers'], ['photo', 'Photo']];
  var cur = null, kind = 'route', pick = 0, dlg = null, canvas = null, drawn = '';

  function L() { return Object.assign({}, TA.lists ? TA.lists() : {}, TA.ext()); }
  function esc(s) { return L().esc(String(s == null ? '' : s)); }
  function tripId() { var h = location.hash.match(/^#trip\/([^/?]+)/); return h ? decodeURIComponent(h[1]) : ''; }
  function admin() { try { return !DEMO && !!(TA._account && TA._account().admin === true && TA.account && TA.account.fresh); } catch (e) { return false; } }
  function profile() { try { var a = TA.profiles && TA.profiles.active && TA.profiles.active(); a = a && typeof a === 'object' ? a.id : a; return /^[\w-]{1,40}$/.test(a || '') ? a : 'me'; } catch (e) { return 'me'; } }
  function photos(t) { var ex = TA.example; return ex && t && t.id === ex.id ? (ex.photos || []).filter(function (p) { return /^img\//.test(p.src || ''); }) : []; }
  function face(g, w, s, display) { g.font = w + ' ' + s + 'px ' + (display ? 'Fraunces, Georgia, serif' : 'Nunito, "Segoe UI", sans-serif'); }
  function fit(g, txt, w, s, max, display) { face(g, w, s, display); while (g.measureText(txt).width > max && s > 26) { s -= 2; face(g, w, s, display); } return s; }
  function clip(g, txt, max) { txt = String(txt || ''); if (g.measureText(txt).width <= max) return txt; while (txt && g.measureText(txt + '…').width > max) txt = txt.slice(0, -1); return txt + '…'; }
  function rrect(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
  function dates(t) { var x = L(); return t.start ? x.fmtDate(t.start) + (t.end && t.end !== t.start ? ' to ' + x.fmtDate(t.end) : '') : ''; }

  function stops(b) {
    var x = L(), v = TA.view ? TA.view() : null, db = v && v.db ? v.db : x.db, t = b.trip, today = x.today(), seq = [];
    var legs = (db.legs || []).filter(function (l) { return l.tripId === t.id && !l.archived; }).sort(function (a, z) {
      return String(a.depart || '9') + (a.departTime || '') < String(z.depart || '9') + (z.departTime || '') ? -1 : 1; });
    function add(n, gone) { var p = x.place(n); if (!p) return; var last = seq[seq.length - 1];
      if (last && last.lat === p[1] && last.lon === p[2]) { last.gone = last.gone || gone; return; }
      seq.push({ name: x.cleanPlace ? x.cleanPlace(n) : n, lat: p[1], lon: p[2], gone: gone }); }
    if (legs.length) legs.forEach(function (l) { var gone = !!l.depart && l.depart <= today; add(l.from, gone); add(l.to, gone); });
    else x.tripRoute(t).forEach(function (n) { add(n, !!t.end && t.end < today); });
    return seq;
  }

  function mark(g, x, y, s, light) {
    g.save(); g.translate(x, y); g.scale(s / 64, s / 64);
    rrect(g, 0, 0, 64, 64, 14); g.fillStyle = light ? INK : '#1f1029'; g.fill();
    g.strokeStyle = PAPER; g.lineWidth = 3; g.beginPath(); g.arc(32, 32, 18, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.ellipse(32, 32, 8, 18, 0, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(14, 32); g.lineTo(50, 32); g.stroke();
    g.strokeStyle = MAG; g.setLineDash([5, 4]); g.lineWidth = 3.5; g.beginPath(); g.moveTo(12, 46); g.quadraticCurveTo(30, 6, 54, 22); g.stroke();
    g.setLineDash([]); g.fillStyle = MAG; g.beginPath(); g.arc(54, 22, 4.5, 0, Math.PI * 2); g.fill(); g.restore();
  }
  function footer(g, brand, light) {
    var fg = light ? '#1d1622' : PAPER; mark(g, 72, H - 118, 56, light);
    face(g, '800', 32, false); g.fillStyle = fg; g.fillText('Traveler Ai', 144, H - 78);
    face(g, '600', 28, false); g.fillStyle = light ? 'rgba(29,22,34,.62)' : 'rgba(240,232,244,.66)'; g.textAlign = 'right';
    g.fillText(brand ? BRAND : 'Every trip. Every leg. On record.', W - 72, H - 78); g.textAlign = 'left';
  }

  function drawRoute(g, b, m, brand) {
    var x = L(), t = b.trip, seq = stops(b), F = { x: 60, y: 296, w: W - 120, h: 660 };
    g.fillStyle = INK; g.fillRect(0, 0, W, H);
    var glow = g.createRadialGradient(W * 0.82, 120, 20, W * 0.82, 120, 760); glow.addColorStop(0, 'rgba(160,48,143,.34)'); glow.addColorStop(1, 'rgba(160,48,143,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    g.fillStyle = PAPER; var s = fit(g, t.name, '600', 84, W - 144, true); g.fillText(t.name, 72, 150);
    face(g, '600', 32, false); g.fillStyle = 'rgba(240,232,244,.72)';
    g.fillText(clip(g, [dates(t), m.days ? m.days + ' day' + (m.days === 1 ? '' : 's') : ''].filter(Boolean).join(', '), W - 144), 72, 150 + Math.max(56, s * 0.72));
    var mid = seq.length ? seq.reduce(function (a, p) { return a + p.lat; }, 0) / seq.length : 20, k = Math.cos(mid * Math.PI / 180);
    var lons = seq.map(function (p) { return p.lon; }), wrap = lons.length && Math.max.apply(null, lons) - Math.min.apply(null, lons) > 180;
    function LO(l) { return wrap && l < 0 ? l + 360 : l; }
    var xs = seq.map(function (p) { return LO(p.lon) * k; }), ys = seq.map(function (p) { return -p.lat; }), x0, x1, y0, y1;
    if (seq.length) { x0 = Math.min.apply(null, xs); x1 = Math.max.apply(null, xs); y0 = Math.min.apply(null, ys); y1 = Math.max.apply(null, ys); } else { x0 = -160; x1 = 160; y0 = -70; y1 = 60; }
    var bw = Math.max(x1 - x0, 14) * 1.5, bh = Math.max(y1 - y0, 9) * 1.6, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    var sc = Math.min(F.w / bw, F.h / bh); function P(lat, lon, raw) { return [F.x + F.w / 2 + ((raw ? lon : LO(lon)) * k - cx) * sc, F.y + F.h / 2 + (-lat - cy) * sc]; }
    g.save(); rrect(g, F.x, F.y, F.w, F.h, 36); g.clip(); g.fillStyle = '#1b0f25'; g.fillRect(F.x, F.y, F.w, F.h);
    g.strokeStyle = 'rgba(240,232,244,.06)'; g.lineWidth = 1.5;
    for (var lo = -180; lo <= 540; lo += 10) { var a = P(85, lo, 1), z = P(-85, lo, 1); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(z[0], z[1]); g.stroke(); }
    for (var la = -80; la <= 80; la += 10) { var l0 = P(la, -180, 1), l1 = P(la, 540, 1); g.beginPath(); g.moveTo(l0[0], l0[1]); g.lineTo(l1[0], l1[1]); g.stroke(); }
    (wrap ? [0, 360] : [0]).forEach(function (off) { (window.TA_WORLD || []).forEach(function (poly) { g.beginPath();
      poly.forEach(function (q, i) { var p = P(q[1], q[0] + off, 1); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); });
      g.closePath(); g.fillStyle = LAND; g.fill(); g.strokeStyle = 'rgba(240,232,244,.24)'; g.lineWidth = 2; g.stroke(); }); });
    g.lineCap = 'round';
    for (var i = 1; i < seq.length; i++) { var A = P(seq[i - 1].lat, seq[i - 1].lon), B = P(seq[i].lat, seq[i].lon), dx = B[0] - A[0], dy = B[1] - A[1], d = Math.sqrt(dx * dx + dy * dy);
      var C = [(A[0] + B[0]) / 2 + dy * 0.22, (A[1] + B[1]) / 2 - Math.abs(dx) * 0.22 - d * 0.04];
      g.beginPath(); g.moveTo(A[0], A[1]); g.quadraticCurveTo(C[0], C[1], B[0], B[1]);
      if (seq[i].gone) { g.setLineDash([]); g.strokeStyle = MAG; g.lineWidth = 7; g.shadowColor = MAG; g.shadowBlur = 22; }
      else { g.setLineDash([18, 14]); g.strokeStyle = SKY; g.lineWidth = 6; g.shadowBlur = 0; }
      g.stroke(); g.shadowBlur = 0; }
    g.setLineDash([]);
    var show = seq.length <= 6 ? seq.map(function (p, i) { return i; }) : [0, Math.round(seq.length / 4), Math.round(seq.length / 2), Math.round(3 * seq.length / 4), seq.length - 1];
    seq.forEach(function (p, i) { var q = P(p.lat, p.lon); g.beginPath(); g.arc(q[0], q[1], i === 0 ? 16 : 13, 0, Math.PI * 2);
      g.fillStyle = i === 0 ? MAG : INK; g.fill(); g.lineWidth = 5; g.strokeStyle = PAPER; g.stroke();
      if (show.indexOf(i) < 0) return; face(g, '800', 30, false); var txt = clip(g, p.name, 360), wd = g.measureText(txt).width, right = q[0] + 30 + wd < F.x + F.w - 16;
      g.textAlign = right ? 'left' : 'right'; g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = 'rgba(20,10,28,.9)';
      g.strokeText(txt, q[0] + (right ? 28 : -28), q[1] + 10); g.fillStyle = PAPER; g.fillText(txt, q[0] + (right ? 28 : -28), q[1] + 10); g.textAlign = 'left'; });
    if (!seq.length) { face(g, '700', 34, false); g.fillStyle = 'rgba(240,232,244,.8)'; g.textAlign = 'center'; g.fillText('Add journeys to draw the route', W / 2, F.y + F.h / 2); g.textAlign = 'left'; }
    g.restore();
    var cols = [[Math.round(x.inUnit(m.km)).toLocaleString(), x.unitWord ? x.unitWord() + ' travelled' : x.unit() + ' travelled'], [m.places, m.places === 1 ? 'place' : 'places'], [m.journeys, m.journeys === 1 ? 'journey' : 'journeys']];
    cols.forEach(function (c, j) { var cx2 = 72 + j * 320; if (j) { g.fillStyle = 'rgba(240,232,244,.18)'; g.fillRect(cx2 - 28, 1000, 2, 120); }
      g.fillStyle = PAPER; fit(g, String(c[0]), '600', 88, 270, true); g.fillText(String(c[0]), cx2, 1072);
      face(g, '600', 28, false); g.fillStyle = 'rgba(240,232,244,.66)'; g.fillText(c[1], cx2, 1116); });
    footer(g, brand, false);
  }

  function drawNumbers(g, b, m, brand) {
    var x = L(), t = b.trip, seq = stops(b), ink = '#1d1622';
    g.fillStyle = '#f7f4f6'; g.fillRect(0, 0, W, H); g.fillStyle = ACC; g.fillRect(0, 0, W, 14);
    g.fillStyle = ink; var s = fit(g, t.name, '600', 92, W - 144, true); g.fillText(t.name, 72, 168);
    face(g, '600', 32, false); g.fillStyle = 'rgba(29,22,34,.62)'; g.fillText(clip(g, dates(t), W - 144), 72, 168 + Math.max(56, s * 0.7));
    var names = seq.length ? seq.map(function (p) { return p.name; }) : x.tripRoute(t); if (names.length > 5) names = [names[0], names[1], '…', names[names.length - 2], names[names.length - 1]];
    var ly = 340, step = names.length > 1 ? (W - 200) / (names.length - 1) : 0;
    if (names.length) { g.strokeStyle = NAVY; g.lineWidth = 6; g.beginPath(); g.moveTo(100, ly); g.lineTo(100 + step * (names.length - 1), ly); g.stroke(); }
    names.forEach(function (n, i) { var px = 100 + step * i; g.beginPath(); g.arc(px, ly, n === '…' ? 7 : 15, 0, Math.PI * 2); g.fillStyle = n === '…' ? NAVY : '#fff'; g.fill();
      if (n !== '…') { g.lineWidth = 6; g.strokeStyle = i === 0 ? ACC : NAVY; g.stroke(); face(g, '700', 26, false); g.fillStyle = ink;
        g.textAlign = i === 0 ? 'left' : i === names.length - 1 && names.length > 1 ? 'right' : 'center'; g.fillText(clip(g, n, 230), px + (i === 0 ? -15 : i === names.length - 1 && names.length > 1 ? 15 : 0), ly + 56); g.textAlign = 'left'; } });
    var spent = m.mainSpend ? x.money(m.mainSpend, m.currency) : '';
    var cells = [[m.days, m.days === 1 ? 'day' : 'days'], [m.places, m.places === 1 ? 'place' : 'places'], [Math.round(x.inUnit(m.km)).toLocaleString(), x.unit() + ' travelled'],
      [m.activities + m.food, 'things done'], spent ? [spent, 'spent'] : [m.nights, m.nights === 1 ? 'night away' : 'nights away'],
      m.rating ? [m.rating.toFixed(1) + ' ★', 'average rating'] : [Object.keys(m.modes).length, 'ways of travelling']];
    cells.forEach(function (c, i) { var cx = 72 + (i % 2) * 484, cy = 470 + Math.floor(i / 2) * 176;
      g.fillStyle = 'rgba(29,22,34,.14)'; g.fillRect(cx, cy, 452, 2);
      g.fillStyle = i % 2 ? NAVY : ACC; fit(g, String(c[0]), '600', 84, 430, true); g.fillText(String(c[0]), cx, cy + 96);
      face(g, '600', 28, false); g.fillStyle = 'rgba(29,22,34,.66)'; g.fillText(c[1], cx, cy + 140); });
    if (m.top.length) { face(g, '600', 40, true); g.fillStyle = ink; g.fillText('Top picks', 72, 1050);
      face(g, '600', 30, false); m.top.slice(0, 2).forEach(function (p, i) { g.fillStyle = ink; g.fillText(clip(g, p.title, 700), 72, 1104 + i * 48);
        g.fillStyle = ACC; g.textAlign = 'right'; g.fillText('★'.repeat(p.rating), W - 72, 1104 + i * 48); g.textAlign = 'left'; }); }
    footer(g, brand, true);
  }

  function drawPhoto(g, b, m, brand, img, p) {
    g.fillStyle = INK; g.fillRect(0, 0, W, H);
    if (img && img.naturalWidth) { var r = Math.max(W / img.naturalWidth, H / img.naturalHeight), iw = img.naturalWidth * r, ih = img.naturalHeight * r;
      g.drawImage(img, (W - iw) / 2, (H - ih) / 2, iw, ih); }
    var shade = g.createLinearGradient(0, H * 0.42, 0, H); shade.addColorStop(0, 'rgba(20,10,28,0)'); shade.addColorStop(0.55, 'rgba(20,10,28,.82)'); shade.addColorStop(1, 'rgba(20,10,28,.96)');
    g.fillStyle = shade; g.fillRect(0, 0, W, H);
    g.fillStyle = PAPER; var s = fit(g, p.caption, '600', 76, W - 144, true); g.fillText(p.caption, 72, H - 300);
    face(g, '700', 32, false); g.fillStyle = 'rgba(240,232,244,.8)'; g.fillText(clip(g, b.trip.name + ', day ' + Math.max(1, p.day - 1) + ', ' + p.place, W - 144), 72, H - 300 + Math.max(54, s * 0.7));
    var c = p.credit || {}; face(g, '600', 22, false); g.fillStyle = 'rgba(240,232,244,.62)';
    g.fillText(clip(g, 'Photo: ' + (c.author || 'unknown') + ', ' + (c.licence || ''), W - 144), 72, H - 182);
    footer(g, brand, false);
  }

  function tags(list) { return list.filter(function (v, i, a) { return /^#[A-Za-z0-9_]{2,40}$/.test(v) && a.indexOf(v) === i; }).slice(0, 12); }
  function caption(b, brand, p) {
    var lines = String(TA.breakdown.caption(b) || '').split('\n'), last = lines.pop() || '', tg = last.split(/\s+/);
    if (p) { lines.unshift(p.caption + ', ' + p.place); var c = p.credit || {}; lines.push('Photo: ' + c.author + ', ' + c.licence + ' (' + c.source + ')'); }
    if (brand) lines.push('', 'Plan it, track it, keep the record of every leg. Link in bio.');
    if (brand && tg.indexOf('#thetravelerai') < 0) tg.push('#thetravelerai');
    return (lines.join('\n') + '\n\n' + tags(tg).join(' ')).slice(0, 2200);
  }
  function alt(b, m, p) {
    var x = L(), t = b.trip, names = stops(b).map(function (s) { return s.name; });
    if (kind === 'photo' && p) return (p.caption + ' at ' + p.place + ', from the trip ' + t.name + '.').slice(0, 1000);
    if (kind === 'numbers') return ('Card with the numbers from ' + t.name + ': ' + m.days + ' days, ' + m.places + ' places, ' + x.dist(m.km) + ' travelled, ' + (m.activities + m.food) + ' things done.').slice(0, 1000);
    return ('Map of ' + t.name + (names.length ? ', the route from ' + names.join(' to ') : '') + '. ' + x.dist(m.km) + ' over ' + m.days + ' days.').slice(0, 1000);
  }
  function counts(text) { return { chars: text.length, tags: (text.match(/(^|\s)#[^\s#]+/g) || []).length }; }

  function fonts() { var f = document.fonts; if (!f || !f.load) return Promise.resolve();
    return Promise.all(['600 80px Fraunces', '800 30px Nunito', '600 30px Nunito', '700 30px Nunito'].map(function (s) { return f.load(s).catch(function () { }); })); }
  function image(src) { return new Promise(function (ok) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { ok(null); }; i.src = src; }); }
  function render() {
    if (!cur) return Promise.resolve(); var b = cur, m = TA.breakdown.metrics(b), brand = admin(), ps = photos(b.trip), p = ps[pick] || ps[0], key = [b.trip.id, kind, pick, brand].join('|');
    var g = canvas.getContext('2d'); g.textBaseline = 'alphabetic';
    return fonts().then(function () { return kind === 'photo' && p ? image(p.src) : null; }).then(function (img) {
      if (kind === 'photo' && p) drawPhoto(g, b, m, brand, img, p); else if (kind === 'numbers') drawNumbers(g, b, m, brand); else drawRoute(g, b, m, brand);
      if (drawn !== key) { drawn = key; dlg.querySelector('#ig-caption').value = caption(b, brand, kind === 'photo' ? p : null); dlg.querySelector('#ig-alt').value = alt(b, m, p); }
      count(); });
  }
  function count() { var c = counts(dlg.querySelector('#ig-caption').value), n = dlg.querySelector('#ig-count');
    n.textContent = c.chars + ' of 2,200 characters, ' + c.tags + ' of 30 hashtags'; n.className = 'small' + (c.chars > 2200 || c.tags > 30 ? ' ig-over' : ''); }
  function say(t, bad) { var n = dlg.querySelector('#ig-note'); n.textContent = t; n.className = 'small' + (bad ? ' ig-over' : ''); }
  function jpeg() { return new Promise(function (ok, no) { canvas.toBlob(function (bl) { if (bl) ok(bl); else no(new Error('This browser could not make the picture.')); }, 'image/jpeg', 0.92); }); }
  function fileName() { return 'traveler-ai-' + String(cur.trip.name || 'trip').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) + '-' + kind + '.jpg'; }

  function upload(blob) {
    var C = window.TA_ACCOUNT || {};
    return TA.account.fresh().then(function (s) {
      if (!s || !s.token || !/^[0-9a-f-]{36}$/.test(s.uid || '')) throw new Error('Sign in again to queue a post.');
      var path = s.uid + '/' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) + '.jpg';
      return fetch(C.url + '/storage/v1/object/social/' + path, { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { apikey: C.key, Authorization: 'Bearer ' + s.token, 'Content-Type': 'image/jpeg', 'x-upsert': 'false', 'cache-control': '31536000' }, body: blob })
        .then(function (r) { if (r.ok) return { path: path, token: s.token };
          return r.text().then(function (x) { var msg = ''; try { msg = JSON.parse(x).message; } catch (e) { msg = x; } throw new Error(msg || 'The picture was not uploaded (' + r.status + ').'); }); });
    });
  }
  function queue() {
    var cap = dlg.querySelector('#ig-caption').value, c = counts(cap), btn = dlg.querySelector('#ig-queue');
    if (!cap.trim() || c.chars > 2200 || c.tags > 30) { say('The caption needs 1 to 2,200 characters and 30 hashtags at most.', true); return; }
    btn.disabled = true; say('Uploading the picture…');
    jpeg().then(upload).then(function (u) {
      return TA.account.call('/rest/v1/rpc/ta_social_put', { method: 'POST', body: { p_profile: profile(), p_trip: String(cur.trip.id).slice(0, 80), p_media: [u.path],
        p_caption: cap, p_alt: dlg.querySelector('#ig-alt').value.slice(0, 1000), p_template: kind } }, u.token); })
      .then(function () { say('Queued for ' + BRAND + '. It waits for approval before anything is posted.'); list(); },
        function (e) { say(e.message, true); }).then(function () { btn.disabled = false; });
  }
  function state(r) {
    if (r.withdrawn) return ['Withdrawn', 'muted'];
    if (r.published) return ['Posted', 'good'];
    if (r.failed) return ['Not posted: ' + (r.error || 'Instagram refused it'), 'bad'];
    if (r.decided) return r.approved ? ['Approved, posting now', ''] : ['Not approved', 'muted'];
    if (r.taken) return ['Waiting for approval', ''];
    return ['Queued', ''];
  }
  function list() {
    var box = dlg.querySelector('#ig-list'); if (!admin()) { box.hidden = true; return; } box.hidden = false;
    TA.account.fresh().then(function (s) { return s && TA.account.call('/rest/v1/rpc/ta_social_mine', { method: 'POST', body: { n: 12 } }, s.token); }).then(function (rows) {
      rows = Array.isArray(rows) ? rows : [];
      box.innerHTML = '<h3>Queued for ' + esc(BRAND) + '</h3>' + (rows.length ? '<ul>' + rows.map(function (r) { var st = state(r), link = /^https:\/\/www\.instagram\.com\/[A-Za-z0-9_/.-]{1,120}$/.test(r.permalink || '') ? r.permalink : '';
        return '<li><span class="ig-state ' + st[1] + '">' + esc(st[0]) + '</span> ' + esc(String(r.caption || '').split('\n')[0].slice(0, 70)) +
          ' <span class="meta">' + esc(L().fmtDate(String(r.queued || '').slice(0, 10))) + '</span>' +
          (link ? ' <a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">Open on Instagram</a>' : '') +
          (!r.decided && !r.withdrawn && !r.published ? ' <button type="button" class="btn small ghost" data-ig-withdraw="' + esc(r.id) + '">Withdraw</button>' : '') + '</li>'; }).join('') + '</ul>'
        : '<p class="small">Nothing queued yet. Queue a post above and it shows here with where it stands.</p>');
    }, function (e) { box.innerHTML = '<p class="small ig-over">' + esc(e.message) + '</p>'; });
  }
  function withdraw(id) {
    TA.account.fresh().then(function (s) { return TA.account.call('/rest/v1/rpc/ta_social_withdraw', { method: 'POST', body: { p_id: id } }, s.token); })
      .then(function () { say('Withdrawn. It stays in the list, and nothing is posted.'); list(); }, function (e) { say(e.message, true); });
  }

  function style() {
    if (document.getElementById('ig-style')) return; var st = document.createElement('style'); st.id = 'ig-style';
    st.textContent = '.ig-dlg{max-width:min(980px,96vw);width:100%;border:0;border-radius:20px;padding:0;color:var(--fg,#1d1622);background:var(--bg,#f7f4f6)}' +
      '.ig-dlg::backdrop{background:rgba(20,10,28,.6)}.ig-in{display:grid;grid-template-columns:minmax(0,360px) minmax(0,1fr);gap:28px;padding:28px}' +
      '.ig-phone{border-radius:34px;background:#140a1c;padding:14px 10px 18px;box-shadow:0 18px 40px rgba(20,10,28,.28);align-self:start}' +
      '.ig-bar{display:flex;align-items:center;gap:10px;color:#f0e8f4;font:700 14px Nunito,sans-serif;padding:4px 8px 10px}' +
      '.ig-bar i{width:30px;height:30px;border-radius:50%;background:url(favicon.svg) center/cover;box-shadow:0 0 0 2px #e05cd8}' +
      '.ig-phone canvas{display:block;width:100%;height:auto;border-radius:6px;background:#2a1838}' +
      '.ig-cap{color:#f0e8f4;font:13px/1.45 Nunito,sans-serif;padding:10px 8px 0;max-height:4.4em;overflow:hidden;white-space:pre-line}' +
      '.ig-side h2{font:600 30px/1.1 Fraunces,Georgia,serif;margin:0 0 14px}.ig-kinds{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px;border:0;padding:0}' +
      '.ig-kinds label{display:inline-flex;gap:6px;align-items:center;padding:7px 14px;border-radius:999px;border:1.5px solid rgba(160,48,143,.35);cursor:pointer;font-weight:700}' +
      '.ig-kinds input{accent-color:#a0308f}.ig-kinds label:has(input:checked){background:#a0308f;border-color:#a0308f;color:#fff}' +
      '.ig-side textarea{width:100%;font:15px/1.45 Nunito,sans-serif;border-radius:12px;border:1.5px solid rgba(29,22,34,.18);padding:10px 12px;background:var(--card,#fff);color:inherit}' +
      '.ig-side label.f{display:block;font-weight:800;margin:12px 0 6px}.ig-acts{display:flex;flex-wrap:wrap;gap:10px;margin:14px 0 6px}' +
      '.ig-over{color:#b3261e}.ig-list ul{list-style:none;padding:0;margin:8px 0 0}.ig-list li{padding:8px 0;border-top:1px solid rgba(29,22,34,.1)}' +
      '.ig-list h3{font:600 20px Fraunces,Georgia,serif;margin:18px 0 0}.ig-state{font-weight:800}.ig-state.good{color:#2f7d4f}.ig-state.bad{color:#b3261e}.ig-state.muted{opacity:.6}' +
      '.ig-x{position:absolute;top:12px;right:14px}.ig-dlg :focus-visible{outline:3px solid #a0308f;outline-offset:2px}' +
      '@media (max-width:760px){.ig-in{grid-template-columns:1fr;padding:18px}.ig-phone{max-width:340px;margin:0 auto}}';
    document.head.appendChild(st);
  }
  function build() {
    style(); dlg = document.createElement('dialog'); dlg.className = 'ig-dlg'; dlg.id = 'ig-dlg'; dlg.setAttribute('aria-labelledby', 'ig-h');
    dlg.innerHTML = '<div class="ig-in"><div class="ig-phone" aria-hidden="true"><div class="ig-bar"><i></i><span id="ig-who"></span></div><canvas width="' + W + '" height="' + H + '"></canvas><p class="ig-cap" id="ig-capview"></p></div>' +
      '<div class="ig-side"><button type="button" class="btn small ghost ig-x" data-ig-close>Close</button><h2 id="ig-h">Instagram post</h2>' +
      '<fieldset class="ig-kinds"><legend class="sr">Picture</legend>' + KINDS.map(function (k) { return '<label data-k="' + k[0] + '"><input type="radio" name="ig-kind" value="' + k[0] + '"> ' + k[1] + '</label>'; }).join('') + '</fieldset>' +
      '<p class="small" id="ig-photos" hidden></p>' +
      '<label class="f" for="ig-caption">Caption</label><textarea id="ig-caption" rows="7" maxlength="2200"></textarea><p class="small" id="ig-count"></p>' +
      '<label class="f" for="ig-alt">Alt text, read aloud to people who use screen readers</label><textarea id="ig-alt" rows="3" maxlength="1000"></textarea>' +
      '<div class="ig-acts"><button type="button" class="btn" data-ig-save>Download picture</button><button type="button" class="btn ghost" data-ig-copy>Copy caption</button>' +
      '<button type="button" class="btn" id="ig-queue" data-ig-queue hidden>Queue for ' + esc(BRAND) + '</button></div>' +
      '<p class="small" id="ig-note" role="status"></p><div class="ig-list" id="ig-list" hidden></div></div></div>';
    document.body.appendChild(dlg); canvas = dlg.querySelector('canvas');
    dlg.addEventListener('change', function (e) { if (e.target.name === 'ig-kind') { kind = e.target.value; render(); } if (e.target.dataset.photo != null) { pick = +e.target.value; render(); } });
    dlg.addEventListener('input', function (e) { if (e.target.id === 'ig-caption') { count(); dlg.querySelector('#ig-capview').textContent = e.target.value; } });
    dlg.addEventListener('click', function (e) { var t = e.target.closest && e.target.closest('button'); if (!t) { if (e.target === dlg) dlg.close(); return; }
      if (t.hasAttribute('data-ig-close')) dlg.close();
      else if (t.hasAttribute('data-ig-save')) jpeg().then(function (bl) { L().download(fileName(), bl, 'image/jpeg'); say('Saved as ' + fileName() + ', 1080 by 1350, made on this device.'); }, function (er) { say(er.message, true); });
      else if (t.hasAttribute('data-ig-copy')) { var v = dlg.querySelector('#ig-caption').value; (navigator.clipboard && window.isSecureContext ? navigator.clipboard.writeText(v) : Promise.reject()).then(function () { say('Caption copied.'); }, function () { dlg.querySelector('#ig-caption').select(); say('Copying was blocked here; the caption is selected, so copy it from the box.'); }); }
      else if (t.hasAttribute('data-ig-queue')) queue();
      else if (t.dataset.igWithdraw) withdraw(t.dataset.igWithdraw); });
  }
  function open() {
    var id = tripId(); if (!id) return; cur = TA.breakdown.of(id); if (!cur) return; if (!dlg) build();
    var ps = photos(cur.trip), brand = admin(); pick = 0; drawn = '';
    if (kind === 'photo' && !ps.length) kind = 'route';
    dlg.querySelector('[data-k="photo"]').hidden = !ps.length;
    dlg.querySelector('input[value="' + kind + '"]').checked = true;
    var pp = dlg.querySelector('#ig-photos'); pp.hidden = !ps.length;
    pp.innerHTML = ps.length ? '<label for="ig-photo">Photo</label> <select id="ig-photo" data-photo>' + ps.map(function (p, i) { return '<option value="' + i + '">' + esc(p.caption) + '</option>'; }).join('') + '</select>' : '';
    dlg.querySelector('#ig-who').textContent = brand ? BRAND.slice(1) : 'your account';
    dlg.querySelector('#ig-queue').hidden = !brand; say(brand ? 'Download it for any account, or queue it for ' + BRAND + ', where it waits for approval.' : 'Made on this device. Nothing leaves it until you post it yourself.');
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    render().then(function () { dlg.querySelector('#ig-capview').textContent = dlg.querySelector('#ig-caption').value; }); list();
  }
  function addButton() {
    var acts = root.querySelector('.tb-acts'); if (!acts || acts.querySelector('#tb-ig')) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'btn small'; b.id = 'tb-ig'; b.textContent = 'Instagram post'; b.addEventListener('click', open);
    var card = acts.querySelector('#tb-card'); acts.insertBefore(b, card ? card.nextSibling : acts.firstChild);
  }
  if (window.MutationObserver) new MutationObserver(addButton).observe(root, { childList: true, subtree: true });
  addButton();
  TA.social = { open: open, draw: function (k, b, g, brand, img, p) { var m = TA.breakdown.metrics(b); if (k === 'photo') drawPhoto(g, b, m, brand, img, p); else if (k === 'numbers') drawNumbers(g, b, m, brand); else drawRoute(g, b, m, brand); },
    caption: function (b, brand, p) { return caption(b, brand, p); }, counts: counts, stops: stops };
})();
