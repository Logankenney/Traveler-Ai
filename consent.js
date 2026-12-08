(function () {
  'use strict';
  var KEY = 'ta-consent', SEEN = 'ta-consent-seen';
  function seen() { try { return localStorage.getItem(SEEN) === '1'; } catch (e) { return false; } }
  function markSeen() { try { localStorage.setItem(SEEN, '1'); } catch (e) { } }
  function signedIn() { try { var T = window.TravelerAi; return !!(T && T.signedIn && T.signedIn()); } catch (e) { return false; } }
  function choice() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function ask() {
    var old = document.querySelector('.ta-cookie-note'); if (old) old.remove();
    var note = document.createElement('section'); note.className = 'ta-cookie-note'; note.setAttribute('role', 'region'); note.setAttribute('aria-label', 'cookie choice');
    var p = document.createElement('p');
    p.append('no cookies here, and your travel log stays in this browser. a country check that sets the currency of a new trip and the exchange rates that show costs in us dollars come from outside services, which see your ip address. the travel map’s tiles always come from openfreemap, with satellite pictures from eox and elevation from amazon web services, and the weather on each trip day from open-meteo, sent only the trip cities and dates. opening a slot of a daily itinerary asks openstreetmap’s overpass service for places nearby, sent only that area and the kind of place. if the site’s own copy of the map program does not load, the same file comes from jsdelivr, which then sees your ip address. ');
    var a = document.createElement('a'); a.href = '#cookies'; a.textContent = 'cookies'; p.append(a, '.');
    var pick = document.createElement('p'); pick.className = 'pick';
    [['yes', 'allow'], ['no', 'device only']].forEach(function (b) {
      var btn = document.createElement('button'); btn.type = 'button'; btn.dataset.pick = b[0]; btn.textContent = b[1]; pick.appendChild(btn);
    });
    note.append(p, pick);
    note.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button[data-pick]'); if (!b) return;
      var was = choice(); try { localStorage.setItem(KEY, b.dataset.pick); } catch (er) { }
      note.remove();
      if (was !== b.dataset.pick) window.dispatchEvent(new CustomEvent('ta:consent', { detail: { pick: b.dataset.pick } }));
    });
    document.body.appendChild(note);
  }
  if (window.TA_HOOK || /[?&]demo(?:[=&]|$)/.test(location.search)) return;
  document.documentElement.classList.add('ta-web');
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-cookie-choice]'); if (!t) return; e.preventDefault(); ask();
  });
  function first() { if (choice() || seen() || signedIn()) return; markSeen(); ask(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', first); else first();
  window.addEventListener('ta:account', function (e) {
    if (!e.detail || !e.detail.on) return; markSeen(); var n = document.querySelector('.ta-cookie-note'); if (n) n.remove(); });
})();
