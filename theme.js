(function () {
  var root = document.documentElement, KEY = 'ta.theme', CHOICES = ['light', 'dark', 'device'], mq = null;
  try { mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null; } catch (e) { mq = null; }
  function profile() { try { var P = window.TravelerAi && window.TravelerAi.profiles; if (P && P.active) return P.active();
    var x = JSON.parse(localStorage.getItem('traveler-ai-profiles') || 'null'); return (x && x.active) || 'me'; } catch (e) { return 'me'; } }
  function read() { var v = null;
    try { var p = profile(); v = (p && localStorage.getItem(KEY + '.' + p)) || localStorage.getItem(KEY); } catch (e) { v = null; }
    return CHOICES.indexOf(v) >= 0 ? v : 'light'; }
  function resolve(c) { return c === 'device' ? (mq && mq.matches ? 'dark' : 'light') : c; }
  function apply(c) { var t = resolve(c); root.setAttribute('data-theme', t); root.style.colorScheme = t;
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', t === 'dark' ? '#151019' : '#f7f4f6');
    try { window.dispatchEvent(new CustomEvent('ta:theme', { detail: { choice: c, theme: t } })); } catch (e) { } }
  function set(c) { if (CHOICES.indexOf(c) < 0) return; var p = profile();
    try { localStorage.setItem(KEY, c); if (p) localStorage.setItem(KEY + '.' + p, c); } catch (e) { }
    apply(c);
    var H = window.TA_HOOK; if (H && H.event) { try { H.event('theme', { theme: c, profile: p }); } catch (e) { } } }
  apply(read());
  if (mq && mq.addEventListener) mq.addEventListener('change', function () { if (read() === 'device') apply('device'); });
  window.addEventListener('ta:profile', function () { apply(read()); });
  window.TA_THEME = { get: read, set: set, now: function () { return root.getAttribute('data-theme'); }, CHOICES: CHOICES };
})();
