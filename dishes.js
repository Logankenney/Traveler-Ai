(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext || !TA.tripHooks) return;
  var C = window.TA_ACCOUNT || {}, DEMO = typeof window.TA_DEMO === 'function', EATS = ['restaurant', 'food', 'drink', 'bar'];
  var PID = /^[a-z0-9][a-z0-9-]{0,39}$/, MAPID = /^[A-Za-z0-9:_.-]{1,40}$/, UUID = /^[0-9a-f-]{36}$/, MAX_SIDE = 1280, EVERY = 60000;
  var photo = null, lastCheck = 0, busy = {};
  function X() { return TA.ext(); }
  function A() { return TA.account; }
  function signedIn() { return !DEMO && !!(C.url && A() && A().on && A().on()); }
  function pid() { try { var a = TA.profiles && TA.profiles.active(); a = a && typeof a === 'object' ? a.id : a; return PID.test(a || '') ? a : 'me'; } catch (e) { return 'me'; } }
  function rpc(name, body) { return A().fresh().then(function (s) { if (!s) throw new Error('Sign in first.'); return A().call('/rest/v1/rpc/' + name, { method: 'POST', body: body || {} }, s.token); }); }
  function list() { var x = X(); if (!Array.isArray(x.db.dishes)) x.db.dishes = []; return x.db.dishes; }
  function ofTrip(t) { return list().filter(function (d) { return d.tripId === t.id && !d.archived; }); }
  function byId(id) { return list().filter(function (d) { return d.id === id; })[0]; }
  function cityOf(t) { return String(t.destination || '').split(',')[0].trim().slice(0, 80); }
  function country(v) { v = String(v || '').trim().toUpperCase(); return /^[A-Z]{2}$/.test(v) ? v : ''; }

  // where a dish stands: worked out from what came back, never stored as a status of its own
  function stage(d) { return d.recipeId ? ['Recipe ready', 'ok'] : d.tagId ? ['In the Recipe Book', 'ok'] : d.mailbox ? ['Sent', 'wait'] : ['On this trip only', '']; }

  // the picture: redrawn on a canvas (no camera or location data survives), at most 1280 px a side, JPEG
  function redraw(file) { return new Promise(function (ok, no) {
    if (!file || !/^image\//.test(file.type || '')) return no(new Error('Pick a picture.'));
    var img = new Image(), url = URL.createObjectURL(file);
    img.onload = function () { var k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob(function (b) { if (b) ok({ blob: b, url: c.toDataURL('image/jpeg', 0.6) }); else no(new Error('This browser could not read the picture.')); }, 'image/jpeg', 0.85); };
    img.onerror = function () { URL.revokeObjectURL(url); no(new Error('This browser could not read the picture.')); };
    img.src = url; }); }
  function upload(d) {
    if (!photo || photo.dish !== d.id) return Promise.resolve('');
    return A().fresh().then(function (s) {
      if (!s || !UUID.test(s.uid || '')) throw new Error('Sign in again to send the picture.');
      var path = s.uid + '/' + d.id + '.jpg';
      return fetch(C.url + '/storage/v1/object/dishes/' + path, { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { apikey: C.key, Authorization: 'Bearer ' + s.token, 'Content-Type': 'image/jpeg', 'x-upsert': 'false' }, body: photo.blob })
        .then(function (r) { if (r.ok || r.status === 409) return path; throw new Error('The picture was not sent (' + r.status + ').'); }); }); }

  function send(d) {
    if (!signedIn() || d.mailbox || busy[d.id]) return Promise.resolve(false);
    busy[d.id] = 1;
    return upload(d).then(function (path) {
      if (path) d.photo = path;
      return rpc('ta_dish_send', { p_profile: pid(), p_local_id: d.id, p_dish: d.dish, p_restaurant: d.restaurant || '', p_city: d.city || '', p_country: country(d.country),
        p_cuisine: d.cuisine || '', p_menu_text: d.menu || '', p_description: d.description || '', p_photo_note: d.photoNote || '', p_photo: d.photo || '', p_tagged: d.tagged || null, p_map_place: MAPID.test(d.mapPlace || '') ? d.mapPlace : '' }); })
      .then(function (id) { id = Array.isArray(id) ? id[0] : id; id = id && id.ta_dish_send ? id.ta_dish_send : id;
        if (!UUID.test(String(id || ''))) throw new Error('The Recipe Book did not take the dish.');
        d.mailbox = String(id); d.sent = new Date().toISOString(); var x = X(); x.save(); x.render(); return true; })
      .catch(function (e) { X().say(e && e.message ? e.message : 'The dish was not sent.'); return false; })
      .then(function (r) { delete busy[d.id]; return r; }); }

  // what came back: where the dish was filed, and the recipe once it was approved
  function check(force) {
    var open = list().filter(function (d) { return d.mailbox && !d.archived; });
    if (!open.length || !signedIn() || (!force && Date.now() - lastCheck < EVERY)) return;
    lastCheck = Date.now();
    rpc('ta_dish_status', { p_ids: open.slice(-200).map(function (d) { return d.mailbox; }) }).then(function (rows) {
      var changed = false;
      (Array.isArray(rows) ? rows : []).forEach(function (r) { var d = byId(r.local_id); if (!d || d.mailbox !== r.id) return;
        if (r.tag_id && d.tagId !== r.tag_id) { d.tagId = String(r.tag_id).slice(0, 12); changed = true; }
        var k = r.recipe; if (r.recipe_id && k && typeof k === 'object' && (d.recipeId !== r.recipe_id || d.recipeTitle !== k.title || JSON.stringify(d.recipeSteps) !== JSON.stringify(k.steps || []))) {
          d.recipeId = String(r.recipe_id).slice(0, 12); d.recipeTitle = String(k.title || d.dish).slice(0, 200); d.recipeMatch = String(k.match || '').slice(0, 20);
          d.recipeServings = +k.servings || 0; d.recipeMinutes = +k.minutes || 0;
          d.recipeIngredients = (Array.isArray(k.ingredients) ? k.ingredients : []).slice(0, 60).map(function (s) { return String(s).slice(0, 200); });
          d.recipeSteps = (Array.isArray(k.steps) ? k.steps : []).slice(0, 40).map(function (s) { return String(s).slice(0, 1000); }); changed = true; } });
      if (changed) { var x = X(); x.save(); x.render(); } }, function () { });
    var filed = open.filter(function (d) { return d.tagId; });
    if (filed.length) rpc('ta_dish_ident_status', { p_ids: filed.slice(-200).map(function (d) { return d.mailbox; }) }).then(function (rows) {
      var changed = false;
      (Array.isArray(rows) ? rows : []).forEach(function (r) { var d = list().filter(function (o) { return o.mailbox === r.id; })[0], k = r.ident;
        if (!d || !k || typeof k !== 'object' || (+r.ident_rev || 0) <= (d.identRev || 0)) return;
        d.identRev = +r.ident_rev || 0; d.identDish = String(k.dish || '').slice(0, 120); d.identCuisine = String(k.cuisine || '').slice(0, 60);
        d.identMethod = String(k.method || '').slice(0, 120); d.identSure = Math.round((+k.confidence || 0) * 100); d.identStatus = k.status === 'confirmed' ? 'confirmed' : 'might_need_edits';
        d.identItems = (Array.isArray(k.items) ? k.items : []).slice(0, 40).map(function (i) { return [i.kind, i.status, Math.round((+i.confidence || 0) * 100), i.name].map(function (v) { return String(v == null ? '' : v).replace(/\|/g, '/').slice(0, 120); }).join('|'); });
        changed = true; });
      if (changed) { var x = X(); x.save(); x.render(); } }, function () { }); }
  // what the Recipe Book identified: the dish, what the image recognition found in the photo, the ingredients and the method,
  // each with how sure the model is; the traveller's words confirm, correct or reject a part
  var SAID = { identified: '', suspected: '', confirmed: 'you confirmed', corrected: 'you corrected', rejected: 'you said no' };
  var KIND = { dish: 'Dish', element: 'In the photo', ingredient: 'Ingredient', method: 'Method' };
  function ident(d, e) {
    var items = (d.identItems || []).map(function (s) { var p = String(s).split('|'), n = p.length >= 4 && /^\d*$/.test(p[2]);
      return { kind: p[0], status: p[1], sure: n ? p[2] : '', name: p.slice(n ? 3 : 2).join('|') }; });
    var line = function (i) { var said = SAID.hasOwnProperty(i.status) ? SAID[i.status] : i.status;
      return '<li class="dish-item-' + e(i.status === 'suspected' ? 'identified' : i.status) + '">' + e(KIND[i.kind] || i.kind) + ': ' + e(i.name) +
        ' <span class="meta">(' + e(said || (i.sure !== '' ? i.sure + '% sure' : 'identified')) + ')</span></li>'; };
    return '<details class="dish-ident"><summary>The Recipe Book identified: ' + e(d.identDish) + ' <span class="meta">(' + e([d.identCuisine, d.identSure + '% sure'].filter(Boolean).join(', ')) + ')</span>' + (d.identStatus === 'might_need_edits' ? ' <span class="pill dish-wait">Might need edits</span>' : '') + '</summary>' +
      '<ul>' + items.map(line).join('') + '</ul>' +
      '<p class="small">Identified by the Recipe Book\'s models from your photo, your words and the dishes it knows. Say what was right or wrong, for example "no cilantro, it was mint" or "yes, that is the dish", and the part changes.</p>' +
      '<button class="btn small ghost" data-dish-comment="' + e(d.id) + '">Comment on this</button></details>'; }
  function comment(d) {
    var x = X();
    x.openDialog('Comment on ' + d.identDish, '<label>What was right or wrong?<textarea name="words" maxlength="2000" rows="3" required placeholder="No cilantro, it was mint"></textarea></label>', function (f) {
      var w = String(f.words || '').trim().slice(0, 2000); if (!w || !signedIn()) return;
      rpc('ta_dish_comment', { p_id: d.mailbox, p_words: w }).then(function () { d.comments = (+d.comments || 0) + 1; x.save(); x.say('Sent to the Recipe Book. The dish updates once it has read your words.'); },
        function (er) { x.say(er && er.message ? er.message : 'The comment was not sent.'); }); }); }

  // the Restaurant box pulls from Map Ai: the restaurants, cafés and bars Map Ai holds for the trip's city (the published
  // places pack, read from this site; nothing is sent), and picking one fills the cuisine and country and keeps its Map Ai id
  function mapAi(t, picked) {
    var x = X(), q = x.place && (x.place(t.destination) || x.place(cityOf(t))), dl = document.getElementById('dish-rests');
    if (!q || !TA.eats || !dl) return;
    TA.eats.cityAt(+q[1], +q[2]).then(function (j) {
      if (!j || !Array.isArray(j.places) || !document.getElementById('dish-rests')) return;
      var e = x.esc, opts = [];
      j.places.slice(0, 2000).forEach(function (p) { if (!p || !p.name) return; var k = String(p.name).toLowerCase(), had = picked[k];
        var m = { id: MAPID.test(String(p.id || '')) ? String(p.id) : '', cuisine: String(p.cuisine || '').split(/[,;]/)[0].trim().replace(/_/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); }).slice(0, 60), country: country(j.country) };
        if (!had) { picked[k] = m; if (opts.length < 300) opts.push(p); }
        else if (!had.id) picked[k] = { id: m.id, cuisine: m.cuisine, country: m.country };   // a trip's own place that Map Ai also holds
      });
      dl.insertAdjacentHTML('beforeend', opts.map(function (p) { return '<option value="' + e(p.name) + '">' + e([String(p.cuisine || '').split(/[,;]/)[0], 'Map Ai'].filter(Boolean).join(' · ')) + '</option>'; }).join(''));
      var inp = document.querySelector('#dlg-body input[name="restaurant"]'), note = document.querySelector('#dlg-body .dish-from');
      if (!inp) return;
      var fill = function () { var m = picked[inp.value.trim().toLowerCase()], f = inp.form;
        if (note) { note.hidden = !(m && m.id); note.textContent = m && m.id ? 'From Map Ai. The dish is added to this restaurant in Map Ai once the Recipe Book has filed it.' : ''; }
        if (!m || !f) return;
        if (m.cuisine && f.cuisine && !f.cuisine.value) f.cuisine.value = m.cuisine;
        if (m.country && f.country && !f.country.value) f.country.value = m.country; };
      inp.addEventListener('change', fill); inp.addEventListener('input', fill); fill(); }, function () { }); }

  function dialog(t, d) {
    var x = X(), e = x.esc, eats = x.db.items.filter(function (i) { return i.tripId === t.id && EATS.indexOf(i.category) >= 0 && !i.archived; });
    d = d || { dish: '', restaurant: '', city: cityOf(t), country: '', cuisine: '', menu: '', description: '' };
    photo = null;
    var picked = {}; eats.forEach(function (i) { if (i.name) picked[i.name.toLowerCase()] = { id: MAPID.test(i.mapId || '') ? i.mapId : '', cuisine: '', country: '' }; });
    var body = x.field('dish', 'Dish (its name, as far as you know it)', 'text', d.dish, 'required maxlength="120"') +
      '<label class="field">Restaurant<input name="restaurant" list="dish-rests" maxlength="120" autocomplete="off" value="' + e(d.restaurant) + '"></label><datalist id="dish-rests">' +
      eats.map(function (i) { return '<option value="' + e(i.name) + '">'; }).join('') + '</datalist>' +
      '<p class="small dish-from" hidden></p>' +
      '<div class="dish-two">' + x.field('city', 'City', 'text', d.city, 'maxlength="80"') + x.field('country', 'Country code', 'text', d.country, 'maxlength="2" placeholder="IT" pattern="[A-Za-z]{2}"') + '</div>' +
      x.field('cuisine', 'Cuisine', 'text', d.cuisine, 'maxlength="60"') +
      x.field('menu', 'What the menu says', 'textarea', d.menu) + x.field('description', 'How you would describe it', 'textarea', d.description) +
      '<label class="field">A photo of the dish<input name="photoFile" type="file" accept="image/*" capture="environment"></label><img class="dish-preview" alt="" hidden>' +
      '<p class="small">The Recipe Book\'s image recognition breaks the photo down into what is on the plate; you will see it here once it is filed.</p>' +
      '<p class="small">Only the city and country are kept, never the exact spot. ' + (signedIn() ? 'Saving sends the dish to the Recipe Book straight away; a recipe comes back here once one is approved.' : 'Sign in to send dishes to the Recipe Book and get recipes back. Until then the photo is not kept.') + '</p>';
    x.openDialog(d.id ? 'Edit the dish' : 'Tag a dish', body, function (f) {
      if (!f.dish) return 'Give the dish a name, as far as you know it.';
      if (f.country && !country(f.country)) return 'The country is its two-letter code, like IT or JP.';
      var rec = d.id ? d : { id: x.uid(), tripId: t.id, tagged: x.today() };
      ['dish', 'restaurant', 'city', 'cuisine', 'description'].forEach(function (k) { rec[k] = String(f[k] || '').slice(0, k === 'description' ? 2000 : 120); });
      rec.country = country(f.country); rec.menu = String(f.menu || '').slice(0, 2000);
      var m = picked[String(f.restaurant || '').trim().toLowerCase()]; rec.mapPlace = m && m.id ? m.id : '';
      if (!d.id) list().push(rec);
      if (photo) photo.dish = rec.id;
      if (signedIn() && !rec.mailbox) setTimeout(function () { send(rec); }, 0);   // the push: sent to the Recipe Book straight away
      return null; });
    var inp = document.querySelector('#dlg-body input[name="photoFile"]'), pre = document.querySelector('#dlg-body .dish-preview');
    mapAi(t, picked);
    if (inp) inp.addEventListener('change', function () { redraw(inp.files && inp.files[0]).then(function (p) { photo = { blob: p.blob, dish: d.id || '' }; pre.src = p.url; pre.hidden = false; },
      function (er) { photo = null; pre.hidden = true; x.say(er.message); }); });
  }

  function row(d, e) {
    var s = stage(d), canSend = signedIn() && !d.mailbox;
    return '<div class="row dish-row"><span class="ico" aria-hidden="true">🍝</span><div><span class="title">' + e(d.dish) + '</span> <span class="pill dish-' + (s[1] || 'none') + '">' + e(s[0]) + '</span><br>' +
      '<span class="meta">' + [d.restaurant, [d.city, d.country].filter(Boolean).join(', '), d.cuisine].filter(Boolean).map(e).join(' · ') + '</span>' +
      (d.description ? '<br><span class="meta">' + e(d.description) + '</span>' : '') +
      (d.recipeId ? '<details class="dish-recipe"><summary>' + e(d.recipeTitle) + (d.recipeMatch ? ' <span class="meta">(' + e(d.recipeMatch) + ')</span>' : '') + '</summary>' +
        '<p class="meta">' + [d.recipeServings ? 'Serves ' + d.recipeServings : '', d.recipeMinutes ? d.recipeMinutes + ' min' : ''].filter(Boolean).map(e).join(' · ') + '</p>' +
        '<ul>' + (d.recipeIngredients || []).map(function (i) { return '<li>' + e(i) + '</li>'; }).join('') + '</ul><ol>' + (d.recipeSteps || []).map(function (i) { return '<li>' + e(i) + '</li>'; }).join('') + '</ol>' +
        '<p class="small">An AI-assisted recipe from the Recipe Book, approved before it was sent. Check it for your own allergies.</p></details>' : '') +
      (d.identDish && d.mailbox ? ident(d, e) : '') +
      '</div><span class="acts">' + (canSend ? '<button class="btn small" data-dish-send="' + e(d.id) + '">Send to the Recipe Book</button>' : '') +
      (d.mailbox ? '' : '<button class="btn small ghost" data-dish-edit="' + e(d.id) + '">Edit</button>') +
      '<button class="btn small ghost" data-dish-archive="' + e(d.id) + '">Archive</button></span></div>'; }

  TA.tripHooks.push(function (t, det) {
    var x = X(), e = x.esc, mine = ofTrip(t), box = document.createElement('div');
    box.className = 'dish-box';
    box.innerHTML = '<div class="detail-head"><h4 class="log-group">🍝 Dishes <span>' + mine.length + (mine.length === 1 ? ' dish' : ' dishes') + '</span></h4>' +
      '<button type="button" class="btn small" data-dish-new>Tag a dish</button></div>' +
      (mine.length ? '<div class="list">' + mine.map(function (d) { return row(d, e); }).join('') + '</div>' :
        '<div class="empty">Ate something worth cooking at home? Tag the dish with a photo, the menu text and your own words, and the Recipe Book can work out a recipe for it.</div>');
    det.appendChild(box);
    box.addEventListener('click', function (ev) { var b = ev.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-dish-new')) dialog(t);
      else if (b.dataset.dishEdit) { var d = byId(b.dataset.dishEdit); if (d) dialog(t, d); }
      else if (b.dataset.dishComment) { var c = byId(b.dataset.dishComment); if (c && signedIn()) comment(c); }
      else if (b.dataset.dishSend) { var s = byId(b.dataset.dishSend); if (s) { b.disabled = true; send(s); } }
      else if (b.dataset.dishArchive) { var a = byId(b.dataset.dishArchive); if (a && x.archive('dishes', a)) { x.save(); x.render(); } } });
    check(false); });

  TA.dishes = { stage: stage, send: send, check: check, list: list };
})();
