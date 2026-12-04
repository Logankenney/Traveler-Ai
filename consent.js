// The cookie note (64h edit 24, P118 item 23; Logan 2026-12-04 11:10Z "... create a disclosure page, a
// cookie tracking page and privacy page that are minimally embeded and not striking. add a cookie pop up that matches
// claire-tian cookies"). Claire-Tian's note, in Traveler Ai's colours: a small slip at the bottom right, lowercase, a link to
// the cookies page and two equal choices. Traveler Ai sets no cookies; what the note asks about is the two outside services a
// page load reaches, the map tiles (OpenFreeMap) and the fonts (Google Fonts), which see the visitor's IP address.
// "allow" keeps them; "device only" stops them: the drawn map and the system fonts, nothing leaves the browser. The choice is
// kept in localStorage "ta-consent" ('yes' or 'no'), is read by basemap.js before it asks for tiles, and can be changed from
// any element with data-cookie-choice (the footer, the cookies and privacy pages). Not shown in the Windows app (TA_HOOK).
(function () {
  'use strict';
  var KEY = 'ta-consent', FONTS = 'https://fonts.googleapis.com/css2?family=Fraunces:SOFT,opsz,wght@100,9..144,500;100,9..144,600;100,9..144,700&family=Nunito:wght@400;500;600;700;800&display=swap';
  function choice() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function fonts() {                                                  // the fonts only when outside services are not refused
    if (choice() === 'no' || document.getElementById('ta-fonts')) return;
    var l = document.createElement('link'); l.id = 'ta-fonts'; l.rel = 'stylesheet'; l.href = FONTS; document.head.appendChild(l);
  }
  function ask() {
    var old = document.querySelector('.ta-cookie-note'); if (old) old.remove();
    var note = document.createElement('section'); note.className = 'ta-cookie-note'; note.setAttribute('role', 'region'); note.setAttribute('aria-label', 'cookie choice');
    var p = document.createElement('p');
    p.append('no cookies here, and your travel log stays in this browser. the map and the fonts come from outside services, which see your ip address. ');
    var a = document.createElement('a'); a.href = '#cookies'; a.textContent = 'cookies'; p.append(a, '.');
    var pick = document.createElement('p'); pick.className = 'pick';
    [['yes', 'allow'], ['no', 'device only']].forEach(function (b) {
      var btn = document.createElement('button'); btn.type = 'button'; btn.dataset.pick = b[0]; btn.textContent = b[1]; pick.appendChild(btn);
    });
    note.append(p, pick);
    note.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button[data-pick]'); if (!b) return;
      var was = choice(); try { localStorage.setItem(KEY, b.dataset.pick); } catch (er) { /* private mode: asked again next time */ }
      note.remove(); if (b.dataset.pick === 'yes') fonts();
      if (was !== b.dataset.pick) window.dispatchEvent(new CustomEvent('ta:consent', { detail: { pick: b.dataset.pick } }));
      if (b.dataset.pick === 'no' && document.getElementById('ta-fonts')) document.getElementById('ta-fonts').remove();
    });
    document.body.appendChild(note);
  }
  fonts();
  if (window.TA_HOOK || /[?&]demo(?:[=&]|$)/.test(location.search)) return;   // the app, and the sample map's frame on the open page
  document.documentElement.classList.add('ta-web');                 // the footer's "Cookie choice" shows on the website only
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-cookie-choice]'); if (!t) return; e.preventDefault(); ask();
  });
  if (!choice()) { if (document.body) ask(); else document.addEventListener('DOMContentLoaded', ask); }
})();
