// Traveler Ai's theme (Logan 2026-12-07 11:56Z: "make traveler ai all pages and default color, theme and style will support and
// be dark mode"; 2026-12-08 00:23Z: "make light mode the default"). Light is the default on every page; Profile Settings > Appearance offers Dark and Match my device. Loaded in
// the head, before the page is drawn, so no page flashes the other theme first. The choice is kept on this device for each travel
// profile (ta.theme.<profile>; the profile also keeps it as theme), with ta.theme as the device's last choice for a visit before a profile is known.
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
    try { window.dispatchEvent(new CustomEvent('ta:theme', { detail: { choice: c, theme: t } })); } catch (e) { /* old browsers */ } }
  function set(c) { if (CHOICES.indexOf(c) < 0) return; var p = profile();
    try { localStorage.setItem(KEY, c); if (p) localStorage.setItem(KEY + '.' + p, c); } catch (e) { /* kept for this visit */ }
    apply(c);
    var H = window.TA_HOOK; if (H && H.event) { try { H.event('theme', { theme: c, profile: p }); } catch (e) { /* never stops the app */ } } }
  apply(read());
  if (mq && mq.addEventListener) mq.addEventListener('change', function () { if (read() === 'device') apply('device'); });
  window.addEventListener('ta:profile', function () { apply(read()); });     // another travel profile, its own choice
  window.TA_THEME = { get: read, set: set, now: function () { return root.getAttribute('data-theme'); }, CHOICES: CHOICES };
})();
