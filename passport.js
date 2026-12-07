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
//
// Logan 2026-12-07 07:02Z, on a marked-up picture of the open booklet: "add a button that says Add Stamp" (the top bar,
// left of the close button); "Show a badge icon for every instance of the entry and exits stamps from that country, allow
// for stamp picture upload in the details page for the countries". So a journey that leaves a country stamps an exit as
// well as the entry into the next one, each country has its own page (its entry and exit badges, every picture of its
// stamps, and Add stamp pictures), and the holder page carries the private travel papers (papers.js).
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
      .forEach(function (l) { var a = cof(l.from), b = cof(l.to); if (a && b && a.code === b.code) return;                 // a border crossed: out of one country, into the next
        if (a && b && a.code !== home) out.push({ id: 'x:' + l.id, cc: a.code, city: a.city, date: l.depart, mode: l.mode, kind: 'log', type: 'exit' });
        if (b && b.code !== home) { out.push({ id: 'e:' + l.id, cc: b.code, city: b.city, date: l.arrive || l.depart, mode: l.mode, kind: 'log', type: 'entry' }); seen[b.code] = 1; } });
    db.trips.filter(function (t) { return x.tripStatus(t) === 'past' && t.destination; }).forEach(function (t) { var c = cof(t.destination);
      if (!c || c.code === home || seen[c.code]) return; out.push({ id: 't:' + t.id, cc: c.code, city: c.city, date: t.start || t.end || '', mode: '', kind: 'trip', type: 'entry', trip: t.name }); seen[c.code] = 1; });
    TA.traveler.stamps.list().forEach(function (s) { out.push({ id: 'm:' + s.id, mid: s.id, cc: s.cc, city: s.city, date: s.date, mode: '', kind: 'hand', type: s.type === 'exit' ? 'exit' : 'entry' }); });
    return out.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)) || (a.type === b.type ? 0 : a.type === 'exit' ? -1 : 1); });   // the same day: out of one country before into the next
  }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function when(d) { if (!d) return ''; var t = new Date(d + 'T12:00:00'); return isNaN(t) ? d : t.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase(); }
  // a stamp, drawn: its shape, ink and tilt come from the stamp itself, so it looks the same every time
  function svg(s, big) {
    var h = hash(s.id), ink = INK[h % INK.length], shape = (h >> 3) % 4, n = cname(s.cc).toUpperCase(), city = String(s.city || '').toUpperCase(), d = when(s.date), m = MODE[s.mode] || '', id = 'sp' + (h % 1e6) + (big ? 'b' : ''), out = s.type === 'exit';
    var t = function (y, size, txt, w) { return '<text x="60" y="' + y + '" text-anchor="middle" font-size="' + size + '" font-weight="' + (w || 700) + '" fill="' + ink + '" font-family="Nunito, Arial, sans-serif" letter-spacing=".5">' + esc(txt) + '</text>'; };
    var body = shape === 0 ? '<circle cx="60" cy="60" r="55" fill="none" stroke="' + ink + '" stroke-width="3"/><circle cx="60" cy="60" r="45" fill="none" stroke="' + ink + '" stroke-width="1.2"/>' +
        '<path id="' + id + '" d="M 18 60 A 42 42 0 0 1 102 60" fill="none"/><text font-size="11" font-weight="800" fill="' + ink + '" font-family="Nunito, Arial, sans-serif" letter-spacing="1"><textPath href="#' + id + '" startOffset="50%" text-anchor="middle">' + esc(n.slice(0, 22)) + '</textPath></text>' +
        t(62, 10, d) + t(76, 9, city.slice(0, 16), 600) + t(89, 8, out ? 'EXIT' : 'ENTRY', 700) + t(103, 11, m, 400)
      : shape === 1 ? '<rect x="6" y="18" width="108" height="84" rx="10" fill="none" stroke="' + ink + '" stroke-width="3"/><rect x="12" y="24" width="96" height="72" rx="6" fill="none" stroke="' + ink + '" stroke-width="1" stroke-dasharray="3 2"/>' +
        t(42, 11, n.slice(0, 18), 800) + t(58, 8, out ? 'DEPARTED' : 'ADMITTED', 700) + t(74, 10, d) + t(90, 9, city.slice(0, 18) + (m ? '  ' + m : ''), 600)
      : shape === 2 ? '<polygon points="38,6 82,6 114,38 114,82 82,114 38,114 6,82 6,38" fill="none" stroke="' + ink + '" stroke-width="3"/>' +
        t(42, 11, n.slice(0, 16), 800) + t(58, 9, out ? 'EXIT' : 'ENTRY', 700) + t(74, 10, d) + t(90, 9, city.slice(0, 16), 600) + t(104, 11, m, 400)
      : '<ellipse cx="60" cy="60" rx="56" ry="40" fill="none" stroke="' + ink + '" stroke-width="3"/><ellipse cx="60" cy="60" rx="48" ry="33" fill="none" stroke="' + ink + '" stroke-width="1"/>' +
        t(45, 10, n.slice(0, 18), 800) + t(58, 8, out ? 'DEPARTED' : 'ARRIVED', 700) + t(72, 10, d) + t(85, 8, (city.slice(0, 16)) + (m ? '  ' + m : ''), 600);
    return '<svg viewBox="0 0 120 120" class="pp-ink" role="img" aria-label="' + esc(cname(s.cc) + (out ? ' exit' : ' entry') + ' stamp, ' + (s.city ? s.city + ', ' : '') + (d || 'no date')) + '">' + body + '</svg>';
  }

  // ---- a badge for every entry and exit stamp, and the countries they belong to ----------------------------------------
  // the badge: an arrow down onto the line for an entry, up off the line for an exit, in the stamp's own ink
  function badge(s, tag) { var out = s.type === 'exit', ink = INK[hash(s.id) % INK.length], lbl = (out ? 'Exit' : 'Entry') + ', ' + [when(s.date) || 'no date', s.city].filter(Boolean).join(', ');
    var art = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="#fffdf7" stroke="' + ink + '" stroke-width="1.6"/><path d="M6.5 17.5h11" stroke="' + ink + '" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="' + (out ? 'M12 14.5V6M8.6 9.2 12 5.8l3.4 3.4' : 'M12 5.8v8.5M8.6 11.2l3.4 3.4 3.4-3.4') + '" fill="none" stroke="' + ink + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    return tag === 'span' ? '<span class="pp-badge ' + (out ? 'out' : 'in') + '" title="' + esc(lbl) + '">' + art + '</span>'
      : '<button type="button" class="pp-badge ' + (out ? 'out' : 'in') + '" data-pp="badge" data-id="' + esc(s.id) + '" title="' + esc(lbl) + '" aria-label="' + esc(cname(s.cc) + ': ' + lbl) + '">' + art + '</button>'; }
  // each country with a stamp, in the order first entered: its stamps, entries and exits
  function countries(L) { var by = {}, out = []; (L || stamps()).forEach(function (s) { var c = by[s.cc]; if (!c) { c = by[s.cc] = { cc: s.cc, stamps: [], entries: 0, exits: 0 }; out.push(c); }
      c.stamps.push(s); if (s.type === 'exit') c.exits++; else c.entries++; }); return out; }
  function counts(c) { return c.entries + (c.entries === 1 ? ' entry' : ' entries') + ' · ' + c.exits + (c.exits === 1 ? ' exit' : ' exits'); }
  function badgeRow(c, tag, max) { var L = c.stamps.slice(0, max || c.stamps.length), more = c.stamps.length - L.length;
    return L.map(function (s) { return badge(s, tag); }).join('') + (more > 0 ? '<span class="pp-more">+' + more + '</span>' : ''); }
  // my own profile's Countries: each opens that country's page here, with its badges beside the name (traveler.js)
  function chips(cc) { var by = {}; countries().forEach(function (c) { by[c.cc] = c; });
    return cc.length ? '<div class="tp-stamps">' + cc.map(function (k) { var c = by[k];
      return '<button type="button" class="tp-stamp tp-country" data-tp="country" data-cc="' + esc(k) + '" title="' + esc(cname(k) + (c ? ': ' + counts(c) : '') + '. Open its stamps and pictures') + '"><span aria-hidden="true">' + flag(k) + '</span> ' + esc(cname(k)) +
        (c ? ' <span class="pp-badges mini">' + badgeRow(c, 'span', 8) + '</span>' : '') + '</button>'; }).join('') + '</div>' : '<p class="small">No countries yet.</p>'; }

  // ---- the booklet ----------------------------------------------------------------------------------------------------
  var dlg = null, pages = [], at = 0, list = [], pop = null, popC = null, addAt = 0;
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
      '<p class="small pp-note">Point at a stamp to see your photo of the real one. Choose it to add photos.</p>' +
      (TA.papers && TA.papers.html ? '<div class="pp-papers">' + TA.papers.html() + '</div>' : '') + '</div>');   // the private travel papers (papers.js)
    for (var i = 0; i < Math.max(1, Math.ceil(list.length / PER_PAGE)); i++) {
      var chunk = list.slice(i * PER_PAGE, (i + 1) * PER_PAGE);
      pages.push('<div class="pp-page pp-visa"><p class="pp-ph">Visas · Entries · Exits</p><div class="pp-grid">' + (chunk.length ? chunk.map(function (s) { var h = hash(s.id), tilt = (h % 23) - 11;
        return '<button type="button" class="pp-stamp" data-stamp="' + esc(s.id) + '" style="--tilt:' + tilt + 'deg"><span class="pp-svg">' + svg(s) + '</span><img class="pp-peek" alt="" hidden><span class="pp-count" hidden></span></button>'; }).join('')
        : '<p class="small pp-empty">No stamps yet. Past journeys into and out of another country stamp themselves, or choose Add Stamp.</p>') + '</div><p class="pp-num">' + (i + 3) + '</p></div>');
    }
    if (pages.length % 2 === 0) pages.push('<div class="pp-page pp-visa"><p class="pp-ph">Visas · Entries · Exits</p><div class="pp-grid"></div></div>');   // the last spread is Countries beside Add a stamp
    var cs = countries(list);
    pages.push('<div class="pp-page pp-countries"><p class="pp-ph">Countries</p>' + (cs.length ? '<p class="small">A badge for every entry and exit. Choose a country for its stamps and pictures.</p><div class="pp-clist">' + cs.map(function (c) {
        return '<div class="pp-crow"><button type="button" class="pp-cname" data-pp="country" data-cc="' + esc(c.cc) + '"><span aria-hidden="true">' + flag(c.cc) + '</span> ' + esc(cname(c.cc)) + ' <small>' + counts(c) + '</small></button><span class="pp-badges">' + badgeRow(c) + '</span></div>'; }).join('') + '</div>'
      : '<p class="small pp-empty">No countries yet. Each country you enter or leave gets a badge here.</p>') + '</div>');
    addAt = pages.length;
    pages.push('<div class="pp-page pp-add"><p class="pp-ph">Add a stamp</p><p class="small">For travel from before your log. Stamps from your journeys appear by themselves.</p>' +
      '<form class="pp-form" data-pp="add-form"><label class="field">Country<select name="cc" required><option value="">Choose…</option>' +
      (P ? Object.keys(P.COUNTRY).sort(function (a, b) { return cname(a).localeCompare(cname(b)); }).map(function (k) { return '<option value="' + k + '">' + flag(k) + ' ' + esc(cname(k)) + '</option>'; }).join('') : '') + '</select></label>' +
      '<label class="field">City (optional)<input name="city" maxlength="60" list="cities"></label>' +
      '<label class="field">Entry or exit<select name="type"><option value="entry">Entry (arriving)</option><option value="exit">Exit (leaving)</option></select></label><label class="field">Date<input name="date" type="date" required max="' + X().today() + '"></label>' +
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
      '<h3>' + flag(s.cc) + ' ' + esc(cname(s.cc)) + '</h3><p>' + esc([s.type === 'exit' ? 'Exit' : 'Entry', s.city, s.date ? X().fmtDate(s.date) : '', MODE[s.mode] ? MODE[s.mode] + ' ' + s.mode : ''].filter(Boolean).join(' · ')) + '</p>' +
      '<p class="small">' + (s.kind === 'hand' ? 'Added by you. <button type="button" class="link danger" data-pp="stamp-del">Remove this stamp</button>' : s.kind === 'trip' ? 'From your trip ' + esc(s.trip || '') + '.' : 'From your journey log.') +
      ' <button type="button" class="link" data-pp="country" data-cc="' + esc(s.cc) + '">All ' + esc(cname(s.cc)) + ' stamps</button></p></div></div>' +
      '<h4>Photos of the real stamp</h4><div class="pp-photos" aria-live="polite"><p class="small">Loading…</p></div>' +
      (DEMO ? '' : '<label class="btn small pp-upload">Add photos<input type="file" accept="image/*" multiple data-pp="upload" hidden></label>') +
      '<p class="small pp-msg" role="status"></p><p class="small">Photos stay in this browser. They are made smaller and saved again, which removes the place, time and camera details hidden in them.</p>';
    box.hidden = false; popC = null; fillPhotos(); var c = box.querySelector('[data-pp="pop-close"]'); if (c) c.focus();
  }
  // a country's page: a badge for every entry and exit, every picture of its stamps, and Add stamp pictures (for one stamp,
  // or for the country when the picture is of a stamp that is not in the booklet)
  function popCountry(cc) {
    var c = countries(list).filter(function (x) { return x.cc === cc; })[0] || (P && P.COUNTRY[cc] ? { cc: cc, stamps: [], entries: 0, exits: 0 } : null); if (!c) return; pop = null; popC = c;
    var ds = c.stamps.map(function (s) { return s.date; }).filter(Boolean).sort(), box = dlg.querySelector('.pp-pop'), word = function (s) { return (s.type === 'exit' ? 'Exit' : 'Entry') + ' · ' + [when(s.date), s.city].filter(Boolean).join(' · '); };
    box.innerHTML = '<button type="button" class="tm-x" data-pp="pop-close" aria-label="Close the country">×</button><h3 class="pp-ctitle">' + flag(cc) + ' ' + esc(cname(cc)) + '</h3>' +
      '<p>' + counts(c) + (ds.length ? ' · first ' + esc(X().fmtDate(ds[0])) + (ds.length > 1 ? ' · last ' + esc(X().fmtDate(ds[ds.length - 1])) : '') : '') + '</p>' +
      '<h4>Entries and exits</h4>' + (c.stamps.length ? '<div class="pp-badges big">' + c.stamps.map(function (s) { return '<span class="pp-bitem">' + badge(s) + '<small>' + esc(when(s.date) || 'no date') + '</small></span>'; }).join('') + '</div><p class="small">Choose a badge to open that stamp.</p>'
        : '<p class="small">No stamps from ' + esc(cname(cc)) + ' yet. Choose Add Stamp for travel from before your log.</p>') +
      '<h4>Pictures of your ' + esc(cname(cc)) + ' stamps</h4><div class="pp-photos" aria-live="polite"><p class="small">Loading…</p></div>' +
      (DEMO ? '' : '<div class="pp-cadd"><label class="small">This picture is of <select data-pp="c-for"><option value="c:' + esc(cc) + '">any ' + esc(cname(cc)) + ' stamp</option>' +
        c.stamps.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(word(s)) + '</option>'; }).join('') + '</select></label>' +
        '<label class="btn small pp-upload">Add stamp pictures<input type="file" accept="image/*" multiple data-pp="c-upload" hidden></label></div>') +
      '<p class="small pp-msg" role="status"></p><p class="small">Pictures stay in this browser. They are made smaller and saved again, which removes the place, time and camera details hidden in them.</p>';
    box.hidden = false; fillCountry(); var x = box.querySelector('[data-pp="pop-close"]'); if (x) x.focus();
  }
  function fillCountry() {
    var box = dlg.querySelector('.pp-photos'), c = popC; if (!box || !c) return;
    var keys = [{ id: 'c:' + c.cc, name: '' }].concat(c.stamps.map(function (s) { return { id: s.id, name: (s.type === 'exit' ? 'Exit' : 'Entry') + ' · ' + (when(s.date) || 'no date') }; }));
    Promise.all(keys.map(function (k) { return photos(k.id).then(function (ph) { return ph.map(function (p) { return { p: p, name: k.name }; }); }); })).then(function (all) { if (popC !== c) return;
      var ph = [].concat.apply([], all);
      box.innerHTML = ph.length ? ph.map(function (o) { var p = o.p, u = url(p.blob); return '<figure class="pp-ph-item"><button type="button" class="pp-ph-open" data-pp="view" data-src="' + esc(u) + '"><img src="' + esc(u) + '" alt="Your picture of a ' + esc(cname(c.cc)) + ' stamp" width="' + p.w + '" height="' + p.h + '"></button>' +
        '<figcaption class="small">' + esc(o.name || cname(c.cc)) + ' · <button type="button" class="link danger small" data-pp="photo-del" data-id="' + esc(p.id) + '">Remove</button></figcaption></figure>'; }).join('')
        : '<p class="small">No pictures yet. Add a picture of a real ' + esc(cname(c.cc)) + ' stamp from your passport.</p>';
      Array.prototype.forEach.call(dlg.querySelectorAll('.pp-pop .pp-bitem .pp-badge'), function (b) { var n = all[keys.map(function (k) { return k.id; }).indexOf(b.dataset.id)]; b.classList.toggle('has-photo', !!(n && n.length)); });
    });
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
    dlg.innerHTML = '<div class="pp-top"><b>Passport</b><span class="pp-pos small"></span><button type="button" class="btn small pp-addbtn" data-pp="add">Add Stamp</button><button type="button" class="tm-x" data-pp="close" aria-label="Close the passport">×</button></div>' +
      '<div class="pp-stage"><button type="button" class="pp-nav" data-pp="prev" aria-label="Previous page">‹</button><div class="pp-book"></div><button type="button" class="pp-nav" data-pp="next" aria-label="Next page">›</button></div>' +
      '<div class="pp-pop" hidden></div><div class="pp-view" hidden><img alt=""><button type="button" class="tm-x" data-pp="view-close" aria-label="Close the photo">×</button></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-pp], [data-stamp]'); if (!b) { if (ev.target === dlg) dlg.close(); return; }
      if (b.dataset.stamp) return popOut(b.dataset.stamp);
      var a = b.dataset.pp;
      if (a === 'close') dlg.close(); else if (a === 'prev') step(-1); else if (a === 'next') step(1);
      else if (a === 'add') { closePop(); at = addAt; show('next'); var f = dlg.querySelector('[data-pp="add-form"] select'); if (f) f.focus(); }   // Add Stamp: straight to the form
      else if (a === 'pop-close') { closePop(); show(); }
      else if (a === 'country') popCountry(b.dataset.cc);
      else if (a === 'badge') popOut(b.dataset.id);
      else if (a === 'paper-add' || a === 'paper-edit' || a === 'paper-arch' || a === 'paper-show') { if (TA.papers) TA.papers.act(a, b.dataset); }
      else if (a === 'view') { var v = dlg.querySelector('.pp-view'); v.querySelector('img').src = b.dataset.src; v.hidden = false; }
      else if (a === 'view-close') dlg.querySelector('.pp-view').hidden = true;
      else if (a === 'photo-del') { if (confirm('Remove this photo?')) delPhoto(b.dataset.id).then(popC ? fillCountry : fillPhotos); }
      else if (a === 'stamp-del' && pop && pop.mid) { if (confirm('Remove this stamp and its photos?')) { var gone = pop;
        photos(gone.id).then(function (ph) { return Promise.all(ph.map(function (p) { return delPhoto(p.id); })); }).then(function () { TA.traveler.stamps.remove(gone.mid); closePop(); build(); show(); }); } }
    });
    dlg.addEventListener('change', function (ev) { var f = ev.target, msg = dlg.querySelector('.pp-pop .pp-msg');
      if (f.dataset.pp === 'c-upload' && popC) { var to = dlg.querySelector('[data-pp="c-for"]').value, c = popC; msg.textContent = 'Adding…';   // a country's page: to one of its stamps, or to the country
        addPhotos({ id: to, cc: c.cc }, Array.prototype.slice.call(f.files || [])).then(function (n) { msg.textContent = n === 1 ? 'Picture added.' : n + ' pictures added.'; fillCountry(); }, function (e) { msg.textContent = e.message; }); f.value = ''; return; }
      if (f.dataset.pp !== 'upload' || !pop) return; msg.textContent = 'Adding…';
      addPhotos(pop, Array.prototype.slice.call(f.files || [])).then(function (n) { msg.textContent = n === 1 ? 'Photo added.' : n + ' photos added.'; fillPhotos(); }, function (e) { msg.textContent = e.message; }); f.value = ''; });
    dlg.addEventListener('submit', function (ev) { var f = ev.target; if (f.dataset.pp !== 'add-form') return; ev.preventDefault();
      var msg = f.querySelector('.pp-msg'); if (DEMO) { msg.textContent = 'The sample keeps no stamps.'; return; }
      var id = TA.traveler.stamps.add(f.cc.value, f.city.value, f.date.value, f.type.value); if (!id) { msg.textContent = 'Choose a country and a date in the past.'; return; }
      build(); var i = list.map(function (s) { return s.id; }).indexOf('m:' + id); at = 2 + Math.floor(i / PER_PAGE); show('prev'); popOut('m:' + id); });
    dlg.addEventListener('keydown', function (ev) { if (ev.target.closest('input, select, textarea')) return;
      if (ev.key === 'ArrowRight') { ev.preventDefault(); if (!dlg.querySelector('[data-pp="next"]').disabled) step(1); } else if (ev.key === 'ArrowLeft') { ev.preventDefault(); if (at > 0) step(-1); } });
    var x0 = null; dlg.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });   // swipe to turn the page
    dlg.addEventListener('touchend', function (e) { if (x0 == null || !dlg.querySelector('.pp-pop').hidden) return; var dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 50) { if (dx < 0 && !dlg.querySelector('[data-pp="next"]').disabled) step(1); else if (dx > 0 && at > 0) step(-1); } });
    dlg.addEventListener('close', function () { freeUrls(); pop = null; popC = null;
      if (location.hash === '#passport') try { history.replaceState(null, '', '#traveler'); window.dispatchEvent(new Event('hashchange')); } catch (e) { /* file pages */ } });
    window.addEventListener('resize', function () { if (dlg.open) show(); });
  }
  function closePop() { if (dlg) dlg.querySelector('.pp-pop').hidden = true; pop = null; popC = null; }
  TA.passport = {
    // open({ country: 'PT' }) goes to that country's page; open({ page: 1 }) to the holder page and its travel papers
    open: function (o) { o = o || {}; if (!dlg) make(); build(); at = o.country ? addAt - 1 : o.page > 0 ? Math.min(o.page, pages.length - 1) : 0; closePop(); dlg.querySelector('.pp-view').hidden = true; show();
      if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
      if (o.country) popCountry(o.country);
      if (HOOK && HOOK.event) { try { HOOK.event('passport_open', { stamps: list.length }); } catch (e) { /* never stops the app */ } } },
    refresh: function () { if (dlg && dlg.open) { build(); show(); } },   // the open pages again, after a travel paper is saved
    stamps: stamps, countries: function () { return countries(); }, chips: chips
  };
  // Passport in the header (Logan 2026-12-07 06:35Z: "add passport to header"): #passport opens it over the profile page;
  // closing it goes back to #traveler, so the header link opens it again
  function fromHash() { if (location.hash === '#passport' && !(dlg && dlg.open)) setTimeout(function () { TA.passport.open(); }, 0); }
  window.addEventListener('hashchange', fromHash); fromHash();
  document.addEventListener('click', function (e) { var a = e.target && e.target.closest ? e.target.closest('a[href="#passport"]') : null;   // pressed again while the address is still #passport
    if (a && location.hash === '#passport') { e.preventDefault(); if (!(dlg && dlg.open)) TA.passport.open(); } });
  TA.traveler.redraw();                                         // the profile page shows its Add to Passport button
})();
