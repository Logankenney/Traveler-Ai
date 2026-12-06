// Traveler Ai: What it does, shown as a short animated trip with Rova at every step (Logan 2026-12-06 10:01Z: "show it
// animated asisted by Rova showing the plan * (add a voting on feature for actities int each plan) * and Rova
// reccomendation then the travel support, show how it records and builds tracking, expenses splitting feature and
// exemplify how Rova is your travel support along every step of the way"). Seven scenes play under the four step cards;
// the card of the scene playing is lit, a click on a card jumps to it, and hovering pauses. With reduced motion nothing
// plays by itself. A made-up example trip: nothing is read from or written to the travel log, and nothing is sent.
(function () {
  'use strict';
  var stage = document.getElementById('wid-stage'), cards = Array.prototype.slice.call(document.querySelectorAll('.wid-steps [data-scene]'));
  if (!stage || !cards.length) return;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function bar(label, n, of, cls) { return '<li class="ws-vote ' + (cls || '') + '"><span>' + label + '</span><i style="--w:' + Math.round(100 * n / of) + '%"></i><b>' + n + '/' + of + '</b></li>'; }
  // [card, Rova's words, what the screen shows]
  var S = [
    // the trip as planned, in order; Rova's adds pop in between, dotted (Logan 10:34Z: "show rova adds as dotted outlines
    // interjected into the plan to enhance the travel experience")
    [0, 'Your Kyoto week with Ana and Sam, day by day. I added a few things along the way, dotted.',
      '<ol class="ws-trip">' + [['1', '⛩️ Fushimi Inari'], ['', '🌅 Go at 7, before the crowds'], ['2', '🍵 Tea ceremony'], ['', '🍡 Dango stall on the walk'],
        ['3', '🦌 Nara'], ['', '🎫 A rail day pass covers it'], ['4', '🎋 Arashiyama'], ['', '🚣 River boat back'], ['5', '🍜 Nishiki'], ['6', '🏯 Nijo'],
        ['', '🏮 Gion at dusk'], ['7', '🚄 Home']].map(function (d, i) { return d[0] ? '<li style="--i:' + i + '"><b>Day ' + d[0] + '</b>' + d[1] + '</li>'
          : '<li class="ws-add" style="--i:' + i + '"><b>✦ Rova</b>' + d[1] + '</li>'; }).join('') + '</ol>'],   // holds 7s (run)
    [0, 'Everyone votes on the activities. The group’s picks go in first.',
      '<ul class="ws-votes">' + bar('🍵 Tea ceremony', 3, 3, 'in') + bar('🦌 Nara day trip', 2, 3, 'in') + bar('🤼 Sumo night', 1, 3) + '</ul><p class="ws-note">👍 Ana · 👍 Sam · 🤔 You</p>'],
    [0, 'Rain on Thursday. Swap Arashiyama for Nishiki Market and keep the bamboo grove for Friday?',
      '<div class="ws-swap"><span class="ws-chip">🌧️ Thu · Arashiyama</span><span class="ws-arrow">⇄</span><span class="ws-chip on">☀️ Fri · Arashiyama</span></div><div class="ws-btns"><span class="on">Swap</span><span>Keep</span></div>'],
    [1, 'Your train to Nara leaves at 9:12 from platform 4. Leave the hotel by 8:40.',
      '<div class="ws-route"><svg viewBox="0 0 300 70" aria-hidden="true"><path class="ws-path" d="M20 50 C 90 0, 200 0, 280 40"/><circle class="ws-dot" r="7" cx="0" cy="0"/></svg><div class="ws-eta"><span>Kyoto</span><b>🚆 44 min</b><span>Nara</span></div></div>'],
    [2, 'Logged as you go: every place, every cost, every mile on your map.',
      '<ul class="ws-log"><li style="--i:0">🍜 Ramen, Gion <b>¥2,400</b></li><li style="--i:1">🚕 Taxi to the station <b>¥1,800</b></li><li style="--i:2">🎟 Tea ceremony <b>¥18,000</b></li></ul><div class="ws-stats"><span><b class="ws-count" data-to="412">0</b> mi</span><span><b class="ws-count" data-to="9">0</b> places</span><span><b class="ws-count" data-to="3">0</b> days</span></div>'],
    [2, 'Split evenly between the three of you. Here is who owes what.',
      '<ul class="ws-split"><li><span class="ws-av2">A</span>Ana pays you <b>¥7,400</b></li><li><span class="ws-av2">S</span>Sam pays you <b>¥7,400</b></li></ul><div class="ws-btns"><span class="on">Mark paid</span></div>'],
    [3, '¥38,000 left for the last three days, about ¥12,600 a day. Want a cheaper dinner tonight?',
      '<div class="ws-ask"><span class="ws-q">What’s left in the budget?</span></div><p class="ws-note">Rova is with you at every step: planning, on the way, and after.</p>']];
  var at = 0, timer = null, paused = false;
  stage.innerHTML = '<div class="ws-head"><span class="ws-av" aria-hidden="true">✦</span><b>Rova</b><span class="ws-step"></span></div><div class="ws-bubble" aria-live="polite"></div><div class="ws-screen"></div>' +
    '<div class="ws-dots">' + S.map(function (s, i) { return '<button type="button" data-ws="' + i + '" aria-label="Scene ' + (i + 1) + '"></button>'; }).join('') + '</div>';
  function show(i) { at = (i + S.length) % S.length; var s = S[at];
    stage.querySelector('.ws-step').textContent = ['Plan', 'Go', 'Share', 'Ask Rova'][s[0]];
    stage.querySelector('.ws-bubble').textContent = s[1];
    var scr = stage.querySelector('.ws-screen'); scr.innerHTML = s[2]; stage.classList.remove('play'); void stage.offsetWidth; stage.classList.add('play');
    cards.forEach(function (c) { c.classList.toggle('on', +c.getAttribute('data-scene') === s[0]); c.setAttribute('aria-pressed', String(+c.getAttribute('data-scene') === s[0])); });
    stage.querySelectorAll('[data-ws]').forEach(function (d) { d.classList.toggle('on', +d.getAttribute('data-ws') === at); });
    scr.querySelectorAll('.ws-count').forEach(function (n) { var to = +n.getAttribute('data-to'), t0 = null;
      if (still) { n.textContent = to; return; }
      (function step(ts) { t0 = t0 || ts; var k = Math.min(1, (ts - t0) / 900); n.textContent = Math.round(to * k); if (k < 1) requestAnimationFrame(step); })(performance.now()); }); }
  // each scene holds 4.2s; the plan holds longer so Rova's adds land and can be read
  function run() { clearTimeout(timer); if (still) return;
    timer = setTimeout(function () { if (!paused && document.getElementById('features').classList.contains('active')) show(at + 1); run(); }, at === 0 ? 7000 : 4200); }
  cards.forEach(function (c) { c.addEventListener('click', function () { var k = +c.getAttribute('data-scene'); show(S.findIndex(function (s) { return s[0] === k; })); run(); }); });
  stage.addEventListener('click', function (e) { var d = e.target.closest('[data-ws]'); if (d) { show(+d.getAttribute('data-ws')); run(); } });
  [stage].concat(cards).forEach(function (el) { el.addEventListener('mouseenter', function () { paused = true; }); el.addEventListener('mouseleave', function () { paused = false; }); });
  function fromHash() { var m = /^#features(?:\/(\d))?$/.exec(location.hash); if (m) show(m[1] ? +m[1] - 1 : 0); }   // #features/3: the third scene
  window.addEventListener('hashchange', fromHash);
  show(0); fromHash(); run();
})();
