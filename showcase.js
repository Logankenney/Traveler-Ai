(function () {
  'use strict';
  var stage = document.getElementById('wid-stage'), cards = Array.prototype.slice.call(document.querySelectorAll('.wid-steps [data-scene]:not([data-rova-ask])'));
  if (!stage || !cards.length) return;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var S = [
    [0, 'Your Kyoto week with Ana and Sam, day by day. I added a few things along the way, dotted.',
      '<ol class="ws-trip">' + [['1', '⛩️ Fushimi Inari'], ['', '🌅 Go at 7, before the crowds'], ['2', '🍵 Tea ceremony'], ['', '🍡 Dango stall on the walk'],
        ['3', '🦌 Nara'], ['', '🎫 A rail day pass covers it'], ['4', '🎋 Arashiyama'], ['', '🚣 River boat back'], ['5', '🍜 Nishiki'], ['6', '🏯 Nijo'],
        ['', '🏮 Gion at dusk'], ['7', '🚄 Home']].map(function (d, i) { return d[0] ? '<li style="--i:' + i + '"><b>Day ' + d[0] + '</b>' + d[1] + '</li>'
          : '<li class="ws-add" style="--i:' + i + '"><b>✦ Rova</b>' + d[1] + '</li>'; }).join('') + '</ol>'],
    [0, 'Rain on Thursday. Swap Arashiyama for Nishiki Market and keep the bamboo grove for Friday?',
      '<div class="ws-swap"><span class="ws-chip">🌧️ Thu · Arashiyama</span><span class="ws-arrow">⇄</span><span class="ws-chip on">☀️ Fri · Arashiyama</span></div><div class="ws-btns"><span class="on">Swap</span><span>Keep</span></div>'],
    [1, 'Your train to Nara leaves at 9:12 from platform 4. Leave the hotel by 8:40.',
      '<div class="ws-route"><svg viewBox="0 0 300 70" aria-hidden="true"><path class="ws-path" d="M20 50 C 90 0, 200 0, 280 40"/><circle class="ws-dot" r="7" cx="0" cy="0"/></svg><div class="ws-eta"><span>Kyoto</span><b>🚆 44 min</b><span>Nara</span></div></div>'],
    [2, 'Logged as you go: every place, every cost, every mile on your map.',
      '<ul class="ws-log"><li style="--i:0">🍜 Ramen, Gion <b>$16</b></li><li style="--i:1">🚕 Taxi to the station <b>$12</b></li><li style="--i:2">🎟 Tea ceremony <b>$120</b></li></ul><div class="ws-stats"><span><b class="ws-count" data-to="412">0</b> mi</span><span><b class="ws-count" data-to="9">0</b> places</span><span><b class="ws-count" data-to="3">0</b> days</span></div>'],
    [2, 'Everyone’s photos land in one trip file. Ana, Sam and you, all in one place.',
      '<div class="ws-file"><div class="ws-fhead"><span class="ws-ficon" aria-hidden="true">📁</span><b>Kyoto with Ana and Sam</b><span>Collaborative trip pictures</span></div><ul class="ws-pics">' +
      (window.TravelerAiTripPhotos || []).map(function (p, i) {
        var c = p.credit, w = { me: 'Y', ana: 'A', sam: 'S' }[p.by] || 'Y';
        return '<li style="--i:' + i + ';background-image:url(' + p.src + ')" title="' + p.caption + ' · photo ' + c.author.replace(/"/g, '') + ', ' + c.licence + '"><i>' + w + '</i></li>'; }).join('') +
      '</ul><p class="ws-note">📷 <b class="ws-count" data-to="128">0</b> photos · 3 travellers <span class="ws-cred">Photos: Wikimedia Commons, CC BY-SA</span></p></div>'],
    [2, 'Split evenly between the three of you. Here is who owes what.',
      '<ul class="ws-split"><li><span class="ws-av2">A</span>Ana pays you <b>$49</b></li><li><span class="ws-av2">S</span>Sam pays you <b>$49</b></li></ul><div class="ws-btns"><span class="on">Mark paid</span></div>']];
  var at = 0, timer = null, paused = false, loops = 0;
  var POSE = ['bigmap', 'umbrella', 'ticket', 'stamp', 'camera', 'thumb'];
  window.TravelerAiScene = { pose: POSE[0] };
  stage.innerHTML = '<div class="ws-head"><span class="ws-av" aria-hidden="true">✦</span><b>Rova</b><span class="ws-step"></span></div><div class="ws-bubble" aria-live="polite"></div><div class="ws-screen"></div>' +
    '<div class="ws-dots">' + S.map(function (s, i) { return '<button type="button" data-ws="' + i + '" aria-label="Scene ' + (i + 1) + '"></button>'; }).join('') + '</div>';
  function show(i) { at = (i + S.length) % S.length; var s = S[at];
    stage.querySelector('.ws-step').textContent = ['Plan', 'Go', 'Share', 'Ask Rova'][s[0]];
    stage.querySelector('.ws-bubble').textContent = s[1]; window.TravelerAiScene = { pose: POSE[at] || 'wave', at: performance.now() };
    var scr = stage.querySelector('.ws-screen'); scr.innerHTML = s[2]; stage.classList.remove('play'); void stage.offsetWidth; stage.classList.add('play');
    cards.forEach(function (c) { c.classList.toggle('on', +c.getAttribute('data-scene') === s[0]); c.setAttribute('aria-pressed', String(+c.getAttribute('data-scene') === s[0])); });
    stage.querySelectorAll('[data-ws]').forEach(function (d) { d.classList.toggle('on', +d.getAttribute('data-ws') === at); });
    scr.querySelectorAll('.ws-count').forEach(function (n) { var to = +n.getAttribute('data-to'), t0 = null;
      if (still) { n.textContent = to; return; }
      (function step(ts) { t0 = t0 || ts; var k = Math.min(1, (ts - t0) / 900); n.textContent = Math.round(to * k); if (k < 1) requestAnimationFrame(step); })(performance.now()); }); }
  function run() { clearTimeout(timer); if (still) return;
    timer = setTimeout(function () { if (paused || !document.getElementById('features').classList.contains('active')) return run();
      if (at === S.length - 1 && ++loops === 3) { try { window.dispatchEvent(new Event('ta:rova-tip')); } catch (e) { } }
      show(at + 1); run(); }, at === 0 ? 7000 : 4200); }
  cards.forEach(function (c) { c.addEventListener('click', function () { var A = window.TravelerAi && window.TravelerAi.account;
    location.hash = '#app/new'; if (A && A.signUp && !A.on()) setTimeout(function () { A.signUp(); }, 250); }); });
  stage.addEventListener('click', function (e) { var d = e.target.closest('[data-ws]'); if (d) { show(+d.getAttribute('data-ws')); run(); } });
  [stage].concat(cards).forEach(function (el) { el.addEventListener('mouseenter', function () { paused = true; }); el.addEventListener('mouseleave', function () { paused = false; }); });
  function fromHash() { var m = /^#features(?:\/(\d))?$/.exec(location.hash); if (m) show(m[1] ? +m[1] - 1 : 0); }
  window.addEventListener('hashchange', fromHash);
  show(0); fromHash(); run();
})();

// Interactive Rova (Logan 2026-12-06 12:19Z, on the Rova page: "Make clickable with a pop out text chat window just like in
window.TravelerAiRovaChat = function (btn, act) {
  'use strict';
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches, pop = null, me = { open: false }, opt = null;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function line(who, text) { var log = pop.querySelector('.rp-log'), d = document.createElement('div'); d.className = 'rp-msg ' + who;
    d.innerHTML = text == null ? '<i></i><i></i><i></i>' : esc(text); log.appendChild(d); log.scrollTop = log.scrollHeight; return d; }
  function open(first, link, o) { opt = o || null;
    if (pop) { pop.querySelector('input').focus(); return; }
    pop = document.createElement('div'); pop.className = 'rova-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Ask Rova');
    pop.innerHTML = '<div class="rp-head"><b>Rova</b><span>AI agent</span><button type="button" class="rp-x" aria-label="Close">×</button></div>' +
      '<div class="rp-log" aria-live="polite"></div><form class="rp-form"><input aria-label="Ask Rova" placeholder="Ask Rova about your trips" autocomplete="off" maxlength="300"><button type="submit" aria-label="Send">↑</button></form>';
    var narrow = window.matchMedia && window.matchMedia('(max-width: 1100px)').matches;
    (narrow ? document.body : btn.parentNode).appendChild(pop); btn.setAttribute('aria-expanded', 'true'); me.open = true;
    var hi = line('rova', typeof first === 'string' ? first : 'Hi, I’m Rova. Ask me anything about your trips.');
    if (link) { var go = document.createElement('a'); go.className = 'rp-act'; go.href = link[1]; go.textContent = link[0]; hi.appendChild(go); go.addEventListener('click', function () { if (opt && opt.go) opt.go(); opt = null; close(); }); }
    ((opt && opt.chips) || []).forEach(function (p) { var c = document.createElement('button'); c.type = 'button'; c.className = 'rp-act rp-chip'; c.textContent = p; hi.appendChild(c);
      c.addEventListener('click', function () { var f = opt && opt.chip; opt = null; close(); if (f) f(p); }); });
    pop.querySelector('.rp-x').addEventListener('click', close);
    pop.querySelector('form').addEventListener('submit', function (e) { e.preventDefault(); var inp = pop.querySelector('input'), q = inp.value.trim(); if (!q) return; inp.value = '';
      line('me', q); var dots = line('rova', null); dots.classList.add('typing');
      setTimeout(function () { var TA = window.TravelerAi, a = TA && TA.ext && TA.ext().answer ? TA.ext().answer(q) : ['I can’t reach your log on this page.', 'down'];
        dots.classList.remove('typing'); dots.textContent = a[0]; act(a[1] || 'thumb');
        if (TA && TA.example && !TA.ext().db.trips.length) {
          var b = document.createElement('button'); b.type = 'button'; b.className = 'rp-act'; b.textContent = 'Build ' + TA.example.name; dots.appendChild(b);
          b.addEventListener('click', function () { TA.example.load(); b.remove(); line('rova', TA.example.name + ' is in your log: a week in Kyoto with Ana and Sam. Ask me about it.'); act('thumb'); }); }
        if (pop) pop.querySelector('.rp-log').scrollTop = 1e9; }, still ? 0 : 650); });
    if (typeof first !== 'string') pop.querySelector('input').focus(); }
  me.tip = function (text, link, o) { if (!pop) open(text, link, o); };
  function close() { if (!pop) return; if (opt && opt.done) { var d = opt.done; opt = null; d(); } pop.remove(); pop = null; me.open = false; btn.setAttribute('aria-expanded', 'false'); btn.focus(); }
  btn.addEventListener('click', function () { if (pop) close(); else open(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && pop) close(); });
  document.addEventListener('click', function (e) { if (pop && e.target.isConnected && !pop.contains(e.target) && !btn.contains(e.target)) close(); });
  return me;
};
(function () { var b = document.querySelector('[data-rova-chat]'); if (b) window.TravelerAiRovaChat(b, function (pose) { if (window.TravelerAiRovaHero) window.TravelerAiRovaHero(pose); }); })();

(function () {
  'use strict';
  var btn = document.querySelector('[data-rova-ask]'), cv = document.getElementById('rova-card');
  if (!btn || !cv || !window.MeeRova) return;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches, r = Math.min(2, window.devicePixelRatio || 1);
  var W = cv.width, H = cv.height, ctx = cv.getContext('2d');
  function size() { var w = Math.round(cv.clientWidth) || W, h = Math.round(cv.clientHeight) || H; if (w === W && h === H && cv.width === w * r) return; W = w; H = h; cv.width = W * r; cv.height = H * r; }
  size(); if (window.ResizeObserver) new ResizeObserver(function () { size(); if (still) frame(performance.now()); }).observe(cv); else window.addEventListener('resize', size);
  var act = null, t0 = performance.now(), talk = null;
  var page = document.getElementById('features'), dock = btn.parentNode, wasOn = false, walk0 = null, WALK = 2600;
  function orbit(t, front) {
    var k = Math.min(W, H) * .9 / 224, cx = W / 2, cy = H / 2 - 50 * k, rx = Math.min(W * .45, 150 * k), ry = 22 * k, a = t * 1.3, tilt = -.14, i, s;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(tilt); ctx.strokeStyle = 'rgba(160, 50, 140, .45)'; ctx.lineWidth = 2; ctx.setLineDash([2, 7]); ctx.lineCap = 'round';
    ctx.beginPath(); for (i = 0; i <= 48; i++) { s = (front ? 0 : Math.PI) + Math.PI * i / 48; ctx[i ? 'lineTo' : 'moveTo'](rx * Math.cos(s), ry * Math.sin(s)); } ctx.stroke();
    var px = rx * Math.cos(a), py = ry * Math.sin(a);
    if ((Math.sin(a) > 0) === front) { ctx.setLineDash([]); for (i = 1; i < 9; i++) { var b = a - i * .07; ctx.fillStyle = 'rgba(160, 50, 140,' + (.3 - i * .03) + ')';
        ctx.beginPath(); ctx.arc(rx * Math.cos(b), ry * Math.sin(b), 3 - i * .25, 0, 7); ctx.fill(); }
      ctx.translate(px, py); ctx.rotate(Math.atan2(ry * Math.cos(a), -rx * Math.sin(a)) - tilt + Math.PI / 4); ctx.font = (front ? 22 : 17) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.globalAlpha = front ? 1 : .75; ctx.fillText('✈️', 0, 0); }
    ctx.restore(); }
  function frame(now) {
    var sc = window.TravelerAiScene || { pose: 'wave' }, free = (act && now < act.until) || (talk && talk.open) || !sc.at;
    var t = still ? 3.2 : (free ? now - t0 : now - sc.at) / 1000;
    var pose = act && now < act.until ? act.pose : talk && talk.open ? 'point' : sc.pose;
    var on = !page || page.classList.contains('active'); if (on && !wasOn && !still && walk0 == null) walk0 = now; wasOn = on;
    var p = walk0 == null ? 1 : Math.min(1, (now - walk0) / WALK), walking = p < 1, step = walking ? Math.abs(Math.sin(t * 9)) * (1 - p * p) : 0;
    btn.style.transform = walking ? 'translateX(' + Math.round((1 - (1 - Math.pow(1 - p, 2))) * (window.innerWidth - dock.getBoundingClientRect().left + 30)) + 'px)' : '';
    if (walking) pose = 'suitcase';
    ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, W, H); if (!walking) orbit(t, false);
    var k = Math.min(W, H) * .9 / 224; ctx.save(); ctx.translate(W / 2 + 10 * k, H / 2 + 104 * k - step * 7 * k); ctx.rotate(walking ? Math.sin(t * 9) * .05 : 0); ctx.scale(k, k);
    try { window.MeeRova.draw(ctx, t, 1, { right: pose, left: pose === 'bigmap' ? 'bigmap' : 'down', bubble: false }); } catch (e) { } ctx.restore();
    if (!walking) orbit(t, true); if (!still) requestAnimationFrame(frame); }
  requestAnimationFrame(frame); if (still) btn.addEventListener('click', function () { setTimeout(function () { frame(performance.now()); }, 0); });

  var talk = window.TravelerAiRovaChat(btn, function (pose) { act = { pose: pose, until: performance.now() + 6000 }; }), tipped = false;
  window.addEventListener('ta:rova-tip', function () { if (tipped || talk.open || (page && !page.classList.contains('active'))) return; tipped = true;
    var TA = window.TravelerAi, C = TA && TA.cloud, ask = C && C.tip && TA.signedIn && TA.signedIn() && !document.documentElement.classList.contains('ta-demo');
    (ask ? Promise.race([C.tip(), new Promise(function (ok) { setTimeout(ok, 2500, null); })]).catch(function () { return null; }) : Promise.resolve(null)).then(function (row) {
      if (talk.open || (page && !page.classList.contains('active'))) return;
      var mark = function (what) { if (row && C.tipMark) C.tipMark(row.id, what).catch(function () { }); };
      var places = row && Array.isArray(row.places) ? row.places.filter(function (p) { return typeof p === 'string' && p.trim(); }).slice(0, 3) : [];
      talk.tip(row && row.tip ? String(row.tip).slice(0, 600) : newTripTip(), ['Plan a Trip', '#app/new'], row ? { chips: places,
        chip: function (p) { mark('planned'); planTo(p); }, go: function () { mark('opened'); }, done: function () { mark('dismissed'); } } : null);
      mark('shown'); act = { pose: 'map', until: performance.now() + 6000 }; }); });
  function planTo(p) {
    location.hash = '#app/trips'; setTimeout(function () { var b = document.getElementById('new-trip'); if (b) b.click();
      var d = document.querySelector('#dlg-body [name="destination"]'); if (d) { d.value = p; d.dispatchEvent(new Event('input', { bubbles: true })); } }, 120); }
  function newTripTip() { var TA = window.TravelerAi, x = TA && TA.ext ? TA.ext() : null, db = x && x.db, P = TA && TA.traveler, out = [];
    try { var h = P && P.holder ? P.holder() : {}, c = P && P.confirmed ? P.confirmed() : {}, F = window.TravelerAiFx, cur = F && F.cur ? F.cur() : 'USD';
      var name = String(h.name || '').split(' ')[0], trips = db ? db.trips : [], today = x ? x.today() : '';
      out.push('Ready for a new trip' + (name ? ', ' + name : '') + '?');
      if (trips.length) { var modes = {}; (db.legs || []).forEach(function (l) { modes[l.mode] = (modes[l.mode] || 0) + 1; });
        var top = Object.keys(modes).sort(function (a, b) { return modes[b] - modes[a]; })[0], word = { flight: 'plane', walk: 'on foot' }[top] || top;
        out.push('You have logged ' + trips.length + ' trip' + (trips.length === 1 ? '' : 's') + (c.countries && c.countries.length ? ' across ' + c.countries.length + ' countr' + (c.countries.length === 1 ? 'y' : 'ies') : '') + (top ? ', mostly by ' + word : '') + '.');
        var next = trips.filter(function (t) { return t.start && t.start >= today; }).sort(function (a, b) { return a.start.localeCompare(b.start); })[0];
        if (next) out.push(next.name + ' is next, on ' + x.fmtDate(next.start) + '. I can line up the one after it.'); }
      var been = (c.cities || []).map(function (s) { return String(s).toLowerCase(); });
      var wish = ((db && db.wishes) || []).filter(function (w) { var p = String(w.place || w.title || '').toLowerCase(); return w.kind !== 'do' && p && been.indexOf(p) < 0; })[0];
      if (wish) out.push((wish.place || wish.title) + ' is on your wish list and you have not been yet. Shall I start a plan for it?');
      out.push('Tell me where and when' + (h.home ? ', leaving from ' + h.home : '') + ', and I will lay out the days, the stays and the costs in ' + (cur === 'USD' ? 'US dollars' : cur) + ', with friends to vote on the plan.');
    } catch (e) { out = ['Ready for a new trip? Tell me where and when, and I will lay out the days, the stays and the costs in US dollars.']; }
    return out.join(' '); }
})();
