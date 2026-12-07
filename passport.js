// Passport (Logan 2026-12-06 02:13Z: "Create add to Passport Button ... open a virtual passport booklet from the home
// country that allows you to flip through the virtual stamps, when you highlight it in the interactive booklet it will
// show the actual picture or pictures ... of the stamp if uploaded by the user, add the feature to add directly within
// the stamp pop out").
//
// A booklet in the colour of the traveller's home country (worked out from the home city on the Traveler Profile), with
// a holder page and then the stamps: one for each entry into another country, read from past journeys in the log (a
// journey that crosses into a country), one for a past trip to a country with no journey, and any added by hand for
// travel from before the log. Stamps are drawn here, never copied from a real one, and the booklet is plainly Traveler
// Ai's own, not an official document. Pointing at a stamp shows the photo of the real stamp, if one was added; choosing
// it opens the stamp, where photos are added, viewed and removed. Photos are made smaller and saved again in the
// browser, which drops the camera's hidden details (place, time, device), and are kept in this browser's IndexedDB
// (traveler-ai-passport), never in the log, a card link or the account service.
(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext || !TA.traveler) return;
  var DEMO = typeof window.TA_DEMO === 'function', HOOK = DEMO ? null : (window.TA_HOOK || null), P = window.TA_PLACES || null;
  var X = function () { return TA.ext(); }, esc = function (s) { return X().esc(s); };
  var MAX_PHOTOS = 12, MAX_SIDE = 1600, PER_PAGE = 4;
  var MODE = { flight: '✈', train: '🚆', boat: '⛴', bicycle: '🚲', car: '🚗', walk: '🚶' };
  // cover colours by region of the home country: a booklet colour only, no emblem or national design
  var COVER = { 'North America': '#1d2f5c', 'South America': '#173f35', Europe: '#5b1a2a', Africa: '#1f4a2c', Asia: '#4a1f2e', Oceania: '#1b2a4d', '': '#2b2236' };
  var INK = ['#1d4fa0', '#a0302f', '#2f7d4f', '#6b2f8f', '#24303f', '#b4541f'];

  // ---- photos (IndexedDB) ---------------------------------------------------------------------------------------------
  var idb = null;
  function open() { if (idb) return idb; idb = new Promise(function (ok, no) { if (!window.indexedDB) return no(new Error('This browser cannot keep photos.'));
    var r = indexedDB.open('traveler-ai-passport', 1);
    r.onupgradeneeded = function () { var os = r.result.createObjectStore('photos', { keyPath: 'id' }); os.createIndex('stamp', 'stamp'); };
    r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; }); return idb; }
  function tx(mode, fn) { return open().then(function (db) { return new Promise(function (ok, no) { var t = db.transaction('photos', mode), st = t.objectStore('photos'), out = fn(st);
    t.oncomplete = function () { ok(out && out.result !== undefined ? out.result : out); }; t.onerror = function () { no(t.error); }; }); }); }
  function photos(stamp) { return tx('readonly', function (st) { return st.index('stamp').getAll(skey(stamp)); }).then(function (r) { return (r || []).sort(function (a, b) { return a.added < b.added ? -1 : 1; }); }, function () { return []; }); }
  function skey(id) { return profile() + '|' + id; }
  function profile() { try { var a = TA.profiles && TA.profiles.active(); return typeof a === 'string' && a ? a : 'me'; } catch (e) { return 'me'; } }
  function shrink(file) {                                       // a smaller JPEG drawn on a canvas: the camera's hidden details are left behind
    return new Promise(function (ok, no) {
      if (!/^image\//.test(file.type || '')) return no(new Error(file.name + ' is not a picture.'));
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () { var k = Math.min(1, MAX_SIDE / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.round(im.naturalWidth * k), h = Math.round(im.naturalHeight * k),
          c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, 0, 0, w, h); URL.revokeObjectURL(url);
        c.toBlob(function (b) { if (b) ok({ blob: b, w: w, h: h }); else no(new Error('Could not read ' + file.name + '.')); }, 'image/jpeg', 0.85); };
      im.onerror = function () { URL.revokeObjectURL(url); no(new Error('Could not read ' + file.name + '.')); };
      im.src = url; });
  }
  function addPhotos(stamp, files) {
    if (DEMO) return Promise.reject(new Error('The sample keeps no photos.'));
    return photos(stamp.id).then(function (have) { var room = MAX_PHOTOS - have.length, list = Array.prototype.slice.call(files || [], 0, Math.max(0, room));
      if (!list.length) throw new Error('A stamp keeps up to ' + MAX_PHOTOS + ' photos.');
      return list.reduce(function (p, f) { return p.then(function () { return shrink(f).then(function (s) {
        return tx('readwrite', function (st) { return st.put({ id: X().uid(), stamp: skey(stamp.id), cc: stamp.cc, blob: s.blob, w: s.w, h: s.h, added: new Date().toISOString() }); }); }); }); }, Promise.resolve())
        .then(function () { if (HOOK && HOOK.event) { try { HOOK.event('passport_photo_add', { cc: stamp.cc, photos: list.length }); } catch (e) { /* never stops the app */ } } return list.length; }); });
  }
  function delPhoto(id) { return tx('readwrite', function (st) { return st.delete(id); }); }
  var urls = [];                                                // object URLs made for the open booklet, let go when it closes
  function url(blob) { var u = URL.createObjectURL(blob); urls.push(u); return u; }
  function freeUrls() { urls.forEach(function (u) { URL.revokeObjectURL(u); }); urls = []; }

  // ---- stamps -------------------------------------------------------------------------------------------------------
  function cof(name) { return TA.traveler.countryOf(name); }
  function cname(cc) { var k = P && P.COUNTRY[cc]; return k ? k[0] : cc; }
  function flag(cc) { return P && P.flag ? P.flag(cc) : ''; }
  function stamps() {
    var x = X(), db = x.db, home = TA.traveler.holder().homeCC, out = [], seen = {};
    db.legs.filter(function (l) { return l.depart && x.legWhen(l) === 'past'; }).sort(function (a, b) { return (a.depart + (a.departTime || '')).localeCompare(b.depart + (b.departTime || '')); })
      .forEach(function (l) { var a = cof(l.from), b = cof(l.to); if (!b || b.code === home || (a && a.code === b.code)) return;
        out.push({ id: 'e:' + l.id, cc: b.code, city: b.city, date: l.depart, mode: l.mode, kind: 'log' }); seen[b.code] = 1; });
    db.trips.filter(function (t) { return x.tripStatus(t) === 'past' && t.destination; }).forEach(function (t) { var c = cof(t.destination);
      if (!c || c.code === home || seen[c.code]) return; out.push({ id: 't:' + t.id, cc: c.code, city: c.city, date: t.start || t.end || '', mode: '', kind: 'trip', trip: t.name }); seen[c.code] = 1; });
    TA.traveler.stamps.list().forEach(function (s) { out.push({ id: 'm:' + s.id, mid: s.id, cc: s.cc, city: s.city, date: s.date, mode: '', kind: 'hand' }); });
    return out.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function when(d) { if (!d) return ''; var t = new Date(d + 'T12:00:00'); return isNaN(t) ? d : t.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase(); }
  // a stamp, drawn: its shape, ink and tilt come from the stamp itself, so it looks the same every time
  function svg(s, big) {
    var h = hash(s.id), ink = INK[h % INK.length], shape = (h >> 3) % 4, n = cname(s.cc).toUpperCase(), city = String(s.city || '').toUpperCase(), d = when(s.date), m = MODE[s.mode] || '', id = 'sp' + (h % 1e6) + (big ? 'b' : '');
    var t = function (y, size, txt, w) { return '<text x="60" y="' + y + '" text-anchor="middle" font-size="' + size + '" font-weight="' + (w || 700) + '" fill="' + ink + '" font-family="Nunito, Arial, sans-serif" letter-spacing=".5">' + esc(txt) + '</text>'; };
    var body = shape === 0 ? '<circle cx="60" cy="60" r="55" fill="none" stroke="' + ink + '" stroke-width="3"/><circle cx="60" cy="60" r="45" fill="none" stroke="' + ink + '" stroke-width="1.2"/>' +
        '<path id="' + id + '" d="M 18 60 A 42 42 0 0 1 102 60" fill="none"/><text font-size="11" font-weight="800" fill="' + ink + '" font-family="Nunito, Arial, sans-serif" letter-spacing="1"><textPath href="#' + id + '" startOffset="50%" text-anchor="middle">' + esc(n.slice(0, 22)) + '</textPath></text>' +
        t(66, 10, d) + t(82, 9, city.slice(0, 16), 600) + t(98, 12, m, 400)
      : shape === 1 ? '<rect x="6" y="18" width="108" height="84" rx="10" fill="none" stroke="' + ink + '" stroke-width="3"/><rect x="12" y="24" width="96" height="72" rx="6" fill="none" stroke="' + ink + '" stroke-width="1" stroke-dasharray="3 2"/>' +
        t(42, 11, n.slice(0, 18), 800) + t(58, 8, 'ADMITTED', 700) + t(74, 10, d) + t(90, 9, city.slice(0, 18) + (m ? '  ' + m : ''), 600)
      : shape === 2 ? '<polygon points="38,6 82,6 114,38 114,82 82,114 38,114 6,82 6,38" fill="none" stroke="' + ink + '" stroke-width="3"/>' +
        t(42, 11, n.slice(0, 16), 800) + t(58, 9, 'ENTRY', 700) + t(74, 10, d) + t(90, 9, city.slice(0, 16), 600) + t(104, 11, m, 400)
      : '<ellipse cx="60" cy="60" rx="56" ry="40" fill="none" stroke="' + ink + '" stroke-width="3"/><ellipse cx="60" cy="60" rx="48" ry="33" fill="none" stroke="' + ink + '" stroke-width="1"/>' +
        t(48, 10, n.slice(0, 18), 800) + t(64, 10, d) + t(79, 8, (city.slice(0, 16)) + (m ? '  ' + m : ''), 600);
    return '<svg viewBox="0 0 120 120" class="pp-ink" role="img" aria-label="' + esc(cname(s.cc) + ' stamp, ' + (s.city ? s.city + ', ' : '') + (d || 'no date')) + '">' + body + '</svg>';
  }

  // ---- the booklet ----------------------------------------------------------------------------------------------------
  var dlg = null, pages = [], at = 0, list = [], pop = null;
  function wide() { return window.matchMedia ? window.matchMedia('(min-width: 760px)').matches : true; }
  function build() {
    var who = TA.traveler.holder(), home = who.homeCC, cont = home && P && P.COUNTRY[home] ? P.COUNTRY[home][1] : '', col = COVER[cont] || COVER[''];
    list = stamps(); pages = [];
    pages.push('<div class="pp-page pp-cover" style="--cover:' + col + '"><div class="pp-cover-in"><p class="pp-c-top">' + esc(home ? cname(home).toUpperCase() : 'TRAVELER AI') + '</p>' +
      '<div class="pp-globe" aria-hidden="true"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" fill="none" stroke="currentColor" stroke-width="2"/><ellipse cx="32" cy="32" rx="11" ry="26" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6 32h52M10 19h44M10 45h44" stroke="currentColor" stroke-width="1.2" fill="none"/></svg></div>' +
      '<p class="pp-c-title">TRAVEL PASSPORT</p><p class="pp-c-sub">Traveler Ai · not an official document</p></div></div>');
    pages.push('<div class="pp-page pp-data"><p class="pp-ph">Holder</p><div class="pp-holder"><div class="pp-photo" aria-hidden="true">' + esc(who.emoji || '🧭') + '</div><dl>' +
      '<dt>Name</dt><dd>' + esc(who.name || '—') + '</dd><dt>Handle</dt><dd>' + (who.handle ? '@' + esc(who.handle) : '—') + '</dd>' +
      '<dt>Home</dt><dd>' + (who.home ? esc(who.home) + (home ? ' ' + flag(home) : '') : '—') + '</dd><dt>Travelling since</dt><dd>' + esc(who.since || '—') + '</dd>' +
      '<dt>Stamps</dt><dd>' + list.length + ' · ' + Object.keys(list.reduce(function (o, s) { o[s.cc] = 1; return o; }, {})).length + ' countries</dd></dl></div>' +
      '<p class="small pp-note">Point at a stamp to see your photo of the real one. Choose it to add photos.</p></div>');
    for (var i = 0; i < Math.max(1, Math.ceil(list.length / PER_PAGE)); i++) {
      var chunk = list.slice(i * PER_PAGE, (i + 1) * PER_PAGE);
      pages.push('<div class="pp-page pp-visa"><p class="pp-ph">Visas · Entries</p><div class="pp-grid">' + (chunk.length ? chunk.map(function (s) { var h = hash(s.id), tilt = (h % 23) - 11;
        return '<button type="button" class="pp-stamp" data-stamp="' + esc(s.id) + '" style="--tilt:' + tilt + 'deg"><span class="pp-svg">' + svg(s) + '</span><img class="pp-peek" alt="" hidden><span class="pp-count" hidden></span></button>'; }).join('')
        : '<p class="small pp-empty">No stamps yet. Past journeys into another country stamp themselves, or add one at the back.</p>') + '</div><p class="pp-num">' + (i + 3) + '</p></div>');
    }
    if (pages.length % 2 === 0) pages.push('<div class="pp-page pp-visa"><p class="pp-ph">Visas · Entries</p><div class="pp-grid"></div></div>');   // a spread always ends with a full pair
    pages.push('<div class="pp-page pp-add"><p class="pp-ph">Add a stamp</p><p class="small">For travel from before your log. Stamps from your journeys appear by themselves.</p>' +
      '<form class="pp-form" data-pp="add-form"><label class="field">Country<select name="cc" required><option value="">Choose…</option>' +
      (P ? Object.keys(P.COUNTRY).sort(function (a, b) { return cname(a).localeCompare(cname(b)); }).map(function (k) { return '<option value="' + k + '">' + flag(k) + ' ' + esc(cname(k)) + '</option>'; }).join('') : '') + '</select></label>' +
      '<label class="field">City (optional)<input name="city" maxlength="60" list="cities"></label><label class="field">Date of entry<input name="date" type="date" required max="' + X().today() + '"></label>' +
      '<button type="submit" class="btn small">Add stamp</button><p class="small pp-msg" role="status"></p></form></div>');
  }
  function show(dir) {
    var two = wide(), body = dlg.querySelector('.pp-book');
    if (two) { if (at > 0 && at % 2 === 0) at -= 1; at = Math.max(0, Math.min(at, pages.length - 1)); }
    else at = Math.max(0, Math.min(at, pages.length - 1));
    var view = two && at > 0 ? [at, at + 1] : [at];
    body.className = 'pp-book' + (view.length === 2 ? ' spread' : ' single') + (at === 0 ? ' closed' : '') + (dir ? ' flip-' + dir : '');
    body.innerHTML = view.filter(function (i) { return i < pages.length; }).map(function (i) { return pages[i]; }).join('');
    dlg.querySelector('[data-pp="prev"]').disabled = at === 0; dlg.querySelector('[data-pp="next"]').disabled = view[view.length - 1] >= pages.length - 1;
    dlg.querySelector('.pp-pos').textContent = at === 0 ? 'Cover' : 'Pages ' + view.map(function (i) { return i; }).join('–') + ' of ' + (pages.length - 1);
    peeks(body);
  }
  function peeks(body) {                                        // each stamp on the open pages gets its first photo, shown when pointed at
    Array.prototype.forEach.call(body.querySelectorAll('[data-stamp]'), function (b) { photos(b.dataset.stamp).then(function (ph) { if (!ph.length || !b.isConnected) return;
      var im = b.querySelector('.pp-peek'); im.src = url(ph[0].blob); im.hidden = false; b.classList.add('has-photo');
      var n = b.querySelector('.pp-count'); n.textContent = ph.length === 1 ? '1 photo' : ph.length + ' photos'; n.hidden = false; }); });
  }
  function step(d) { var two = wide(); at += d * (two && at > 0 ? 2 : 1); if (two && at < 0) at = 0; show(d > 0 ? 'next' : 'prev'); }
  // the stamp, popped out: the drawn stamp, its details and its photos, with Add photos
  function popOut(id) {
    var s = list.filter(function (x) { return x.id === id; })[0]; if (!s) return; pop = s;
    var box = dlg.querySelector('.pp-pop');
    box.innerHTML = '<button type="button" class="tm-x" data-pp="pop-close" aria-label="Close the stamp">×</button><div class="pp-pop-in"><div class="pp-big" style="--tilt:' + ((hash(s.id) % 23) - 11) + 'deg">' + svg(s, true) + '</div><div>' +
      '<h3>' + flag(s.cc) + ' ' + esc(cname(s.cc)) + '</h3><p>' + esc([s.city, s.date ? X().fmtDate(s.date) : '', MODE[s.mode] ? MODE[s.mode] + ' ' + s.mode : ''].filter(Boolean).join(' · ')) + '</p>' +
      '<p class="small">' + (s.kind === 'hand' ? 'Added by you. <button type="button" class="link danger" data-pp="stamp-del">Remove this stamp</button>' : s.kind === 'trip' ? 'From your trip ' + esc(s.trip || '') + '.' : 'From your journey log.') + '</p></div></div>' +
      '<h4>Photos of the real stamp</h4><div class="pp-photos" aria-live="polite"><p class="small">Loading…</p></div>' +
      (DEMO ? '' : '<label class="btn small pp-upload">Add photos<input type="file" accept="image/*" multiple data-pp="upload" hidden></label>') +
      '<p class="small pp-msg" role="status"></p><p class="small">Photos stay in this browser. They are made smaller and saved again, which removes the place, time and camera details hidden in them.</p>';
    box.hidden = false; fillPhotos(); var c = box.querySelector('[data-pp="pop-close"]'); if (c) c.focus();
  }
  function fillPhotos() {
    var box = dlg.querySelector('.pp-photos'); if (!box || !pop) return;
    photos(pop.id).then(function (ph) {
      box.innerHTML = ph.length ? ph.map(function (p) { return '<figure class="pp-ph-item"><button type="button" class="pp-ph-open" data-pp="view" data-src="' + esc(url(p.blob)) + '"><img src="' + esc(urls[urls.length - 1]) + '" alt="Your photo of the ' + esc(cname(pop.cc)) + ' stamp" width="' + p.w + '" height="' + p.h + '"></button>' +
        '<button type="button" class="link danger small" data-pp="photo-del" data-id="' + esc(p.id) + '">Remove</button></figure>'; }).join('') : '<p class="small">No photos yet. Add a picture of the real stamp from your passport.</p>';
    });
  }
  function make() {
    dlg = document.createElement('dialog'); dlg.className = 'pp-dlg'; dlg.setAttribute('aria-label', 'Your passport');
    dlg.innerHTML = '<div class="pp-top"><b>Passport</b><span class="pp-pos small"></span><button type="button" class="tm-x" data-pp="close" aria-label="Close the passport">×</button></div>' +
      '<div class="pp-stage"><button type="button" class="pp-nav" data-pp="prev" aria-label="Previous page">‹</button><div class="pp-book"></div><button type="button" class="pp-nav" data-pp="next" aria-label="Next page">›</button></div>' +
      '<div class="pp-pop" hidden></div><div class="pp-view" hidden><img alt=""><button type="button" class="tm-x" data-pp="view-close" aria-label="Close the photo">×</button></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-pp], [data-stamp]'); if (!b) { if (ev.target === dlg) dlg.close(); return; }
      if (b.dataset.stamp) return popOut(b.dataset.stamp);
      var a = b.dataset.pp;
      if (a === 'close') dlg.close(); else if (a === 'prev') step(-1); else if (a === 'next') step(1);
      else if (a === 'pop-close') { dlg.querySelector('.pp-pop').hidden = true; pop = null; show(); }
      else if (a === 'view') { var v = dlg.querySelector('.pp-view'); v.querySelector('img').src = b.dataset.src; v.hidden = false; }
      else if (a === 'view-close') dlg.querySelector('.pp-view').hidden = true;
      else if (a === 'photo-del') { if (confirm('Remove this photo?')) delPhoto(b.dataset.id).then(fillPhotos); }
      else if (a === 'stamp-del' && pop && pop.mid) { if (confirm('Remove this stamp and its photos?')) { var gone = pop;
        photos(gone.id).then(function (ph) { return Promise.all(ph.map(function (p) { return delPhoto(p.id); })); }).then(function () { TA.traveler.stamps.remove(gone.mid); dlg.querySelector('.pp-pop').hidden = true; pop = null; build(); show(); }); } }
    });
    dlg.addEventListener('change', function (ev) { var f = ev.target; if (f.dataset.pp !== 'upload' || !pop) return; var msg = dlg.querySelector('.pp-pop .pp-msg'); msg.textContent = 'Adding…';
      addPhotos(pop, Array.prototype.slice.call(f.files || [])).then(function (n) { msg.textContent = n === 1 ? 'Photo added.' : n + ' photos added.'; fillPhotos(); }, function (e) { msg.textContent = e.message; }); f.value = ''; });
    dlg.addEventListener('submit', function (ev) { var f = ev.target; if (f.dataset.pp !== 'add-form') return; ev.preventDefault();
      var msg = f.querySelector('.pp-msg'); if (DEMO) { msg.textContent = 'The sample keeps no stamps.'; return; }
      var id = TA.traveler.stamps.add(f.cc.value, f.city.value, f.date.value); if (!id) { msg.textContent = 'Choose a country and a date in the past.'; return; }
      build(); var i = list.map(function (s) { return s.id; }).indexOf('m:' + id); at = 2 + Math.floor(i / PER_PAGE); show('prev'); popOut('m:' + id); });
    dlg.addEventListener('keydown', function (ev) { if (ev.target.closest('input, select, textarea')) return;
      if (ev.key === 'ArrowRight') { ev.preventDefault(); if (!dlg.querySelector('[data-pp="next"]').disabled) step(1); } else if (ev.key === 'ArrowLeft') { ev.preventDefault(); if (at > 0) step(-1); } });
    var x0 = null; dlg.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });   // swipe to turn the page
    dlg.addEventListener('touchend', function (e) { if (x0 == null || !dlg.querySelector('.pp-pop').hidden) return; var dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 50) { if (dx < 0 && !dlg.querySelector('[data-pp="next"]').disabled) step(1); else if (dx > 0 && at > 0) step(-1); } });
    dlg.addEventListener('close', function () { freeUrls(); pop = null;
      if (location.hash === '#passport') try { history.replaceState(null, '', '#traveler'); window.dispatchEvent(new Event('hashchange')); } catch (e) { /* file pages */ } });
    window.addEventListener('resize', function () { if (dlg.open) show(); });
  }
  TA.passport = {
    open: function () { if (!dlg) make(); build(); at = 0; dlg.querySelector('.pp-pop').hidden = true; dlg.querySelector('.pp-view').hidden = true; show();
      if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
      if (HOOK && HOOK.event) { try { HOOK.event('passport_open', { stamps: list.length }); } catch (e) { /* never stops the app */ } } },
    stamps: stamps
  };
  // Passport in the header (Logan 2026-12-07 06:35Z: "add passport to header"): #passport opens it over the profile page;
  // closing it goes back to #traveler, so the header link opens it again
  function fromHash() { if (location.hash === '#passport' && !(dlg && dlg.open)) setTimeout(function () { TA.passport.open(); }, 0); }
  window.addEventListener('hashchange', fromHash); fromHash();
  document.addEventListener('click', function (e) { var a = e.target && e.target.closest ? e.target.closest('a[href="#passport"]') : null;   // pressed again while the address is still #passport
    if (a && location.hash === '#passport') { e.preventDefault(); if (!(dlg && dlg.open)) TA.passport.open(); } });
  TA.traveler.redraw();                                         // the profile page shows its Add to Passport button
})();
