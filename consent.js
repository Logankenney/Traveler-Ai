// The cookie note (64h edit 24, P118 item 23; Logan 2026-12-04 11:10Z "... create a disclosure page, a
// cookie tracking page and privacy page that are minimally embeded and not striking. add a cookie pop up that matches
// claire-tian cookies"). Claire-Tian's pop and wording only (11:38Z), in Traveler Ai's own card and type: bottom right, a link to
// the cookies page and two equal choices. Traveler Ai sets no cookies; what the note asks about is the two outside services a
// page load reaches, the map tiles (OpenFreeMap, EOX satellite pictures, AWS elevation tiles), which see the visitor's IP address. The fonts are served by this site
// (vendor/fonts, Logan 11:37Z "yes please"). The map tiles are always asked for since Logan 2026-12-07 05:25Z (the globe always); "device only" stops the rest: nothing leaves
// the browser. The choice is
// kept in localStorage "ta-consent" ('yes' or 'no'), is read by country.js and fx.js, and can be changed from
// any element with data-cookie-choice (the cookies page). Not shown in the Windows app (TA_HOOK).
// Shown by itself once only, answered or not ("ta-consent-seen"), and never while signed in: signing in closes it for good
// (Logan 2026-12-06 10:34Z: "only show cookie pop up once, also once logged in never show again"). The footer still opens it.
(function () {
  'use strict';
  var KEY = 'ta-consent', SEEN = 'ta-consent-seen';
  function seen() { try { return localStorage.getItem(SEEN) === '1'; } catch (e) { return false; } }
  function markSeen() { try { localStorage.setItem(SEEN, '1'); } catch (e) { /* private mode: asked again next visit */ } }
  function signedIn() { try { var T = window.TravelerAi; return !!(T && T.signedIn && T.signedIn()); } catch (e) { return false; } }
  function choice() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function ask() {
    var old = document.querySelector('.ta-cookie-note'); if (old) old.remove();
    var note = document.createElement('section'); note.className = 'ta-cookie-note'; note.setAttribute('role', 'region'); note.setAttribute('aria-label', 'cookie choice');
    var p = document.createElement('p');
    p.append('no cookies here, and your travel log stays in this browser. a country check that sets the currency of a new trip and the exchange rates that show costs in us dollars come from outside services, which see your ip address. the travel map’s tiles always come from openfreemap, with satellite pictures from eox and elevation from amazon web services, and the weather on each trip day from open-meteo, sent only the trip cities and dates. opening a slot of a daily itinerary asks openstreetmap’s overpass service for places nearby, sent only that area and the kind of place. ');
    var a = document.createElement('a'); a.href = '#cookies'; a.textContent = 'cookies'; p.append(a, '.');
    var pick = document.createElement('p'); pick.className = 'pick';
    [['yes', 'allow'], ['no', 'device only']].forEach(function (b) {
      var btn = document.createElement('button'); btn.type = 'button'; btn.dataset.pick = b[0]; btn.textContent = b[1]; pick.appendChild(btn);
    });
    note.append(p, pick);
    note.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button[data-pick]'); if (!b) return;
      var was = choice(); try { localStorage.setItem(KEY, b.dataset.pick); } catch (er) { /* private mode: asked again next time */ }
      note.remove();
      if (was !== b.dataset.pick) window.dispatchEvent(new CustomEvent('ta:consent', { detail: { pick: b.dataset.pick } }));
    });
    document.body.appendChild(note);
  }
  if (window.TA_HOOK || /[?&]demo(?:[=&]|$)/.test(location.search)) return;   // the app, and the sample map's frame on the open page
  document.documentElement.classList.add('ta-web');                 // the footer's "Cookie choice" shows on the website only
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-cookie-choice]'); if (!t) return; e.preventDefault(); ask();
  });
  // by itself only after every script has run (account.js says whether you are signed in), and only the first time
  function first() { if (choice() || seen() || signedIn()) return; markSeen(); ask(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', first); else first();
  window.addEventListener('ta:account', function (e) {          // signed in: the note goes and does not come back by itself
    if (!e.detail || !e.detail.on) return; markSeen(); var n = document.querySelector('.ta-cookie-note'); if (n) n.remove(); });
})();
