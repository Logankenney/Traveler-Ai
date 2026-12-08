(function () {
  'use strict';
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var pages = Array.prototype.slice.call(document.querySelectorAll('.page'));
  var links = Array.prototype.slice.call(document.querySelectorAll('nav.primary a'));
  var demo = document.documentElement.classList.contains('ta-demo');
  var first = demo ? 'map' : window.TA_HOOK ? 'app' : 'features', last = null;
  function show() {
    var id = (location.hash || '#' + first).slice(1), asked = id;
    if (id === 'how' || id === 'home' || /^features\/\d$/.test(id)) id = 'features';
    if (id === 'app/trips' || id === 'app/new') { var fresh = id === 'app/new'; id = 'app'; if (window.TravelerAi && window.TravelerAi.tab) window.TravelerAi.tab('tab-trips');
      if (fresh) setTimeout(function () { var b = document.getElementById('new-trip'), d = document.querySelector('dialog[open]'); if (b && !d) b.click(); }, 0); }
    if (id === 'passport') id = 'traveler';
    if (/^trip\//.test(id)) id = 'trip';
    if (/^plan\//.test(id)) id = 'plan-days';
    if (/^journey\//.test(id)) id = 'journey';
    else if (/^traveler\//.test(id)) id = 'traveler';
    var el = document.getElementById(id);
    if (!el || !el.classList || !el.classList.contains('page')) {
      var inner = el && el.closest ? el.closest('.page') : null;
      id = inner ? inner.id : first;
    }
    pages.forEach(function (p) { p.classList.toggle('active', p.id === id); });
    var cur = links.some(function (a) { return a.getAttribute('href') === '#' + asked; }) ? asked : id;
    links.forEach(function (a) { a.setAttribute('aria-current', a.getAttribute('href') === '#' + cur ? 'true' : 'false'); });
    var nav = document.querySelector('nav.primary a[href="#' + cur + '"]');
    var h2 = !nav && el && el.classList && el.classList.contains('legal') ? el.querySelector('h2') : null;
    if (id !== 'trip' && id !== 'journey') document.title = h2 ? 'Traveler Ai · ' + h2.textContent : id === 'features' || !nav ? 'Traveler Ai · Travel made easy' : 'Traveler Ai · ' + label(nav);
    if (el && el.tagName === 'DETAILS') el.open = true;
    window.scrollTo(0, 0);
    try { window.dispatchEvent(new Event('resize')); } catch (e) { }
    if (window.TravelerAi && window.TravelerAi.onTab && id !== last) window.TravelerAi.onTab(id === 'map' ? 'tab-map' : 'page-' + id);
    last = id;
  }

  window.addEventListener('hashchange', show);
  function label(a) { return (a.firstChild ? a.firstChild.textContent : a.textContent).trim(); }
  function elsewhere() { var h = location.hash.slice(1), b = h.split('/')[0], NAMES = { trip: 'trip', plan: 'plan-days', journey: 'journey', traveler: 'traveler', passport: 'traveler' };
    var el = h ? document.getElementById(NAMES[b] || b) : null, pg = el && el.classList ? (el.classList.contains('page') ? el : el.closest('.page')) : null; return !!pg && pg.id !== 'app'; }
  function appNav() { var app = document.getElementById('app'); if (!app || !app.classList.contains('active') || elsewhere()) return;
    var t = app.querySelector('[role="tab"][aria-selected="true"]'), trips = !t || t.id === 'tab-trips', want = trips ? '#app/trips' : '#app';
    if (location.hash !== want) try { history.replaceState(null, '', want); } catch (e) { }
    links.forEach(function (a) { a.setAttribute('aria-current', trips && a.getAttribute('href') === '#app/trips' ? 'true' : 'false'); });
    document.title = 'Traveler Ai · ' + (trips ? 'Trips' : label(t)); }
  ['click', 'keyup'].forEach(function (ev) { document.addEventListener(ev, function () { setTimeout(appNav, 0); }); });
  window.addEventListener('hashchange', function () { setTimeout(appNav, 0); });
  show(); appNav();
})();
