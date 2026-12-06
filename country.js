// Traveler Ai: the country a new trip is made in (edit 28). Logan 2026-12-06 01:45Z: "assign Main Currency based on ip
// location of creation of Trip". Only after "allow" on the cookie note: one request a visit to country.is, which answers
// with the country of this connection's IP address. No cookie, no referrer and nothing from the travel log goes with it.
// The answer stays in sessionStorage 'ta.country' for the visit and in window.TA_COUNTRY, where app.js reads it when a
// trip is made; with "device only", or in the Windows app (no cookie note), the browser's region decides instead.
(function () {
  'use strict';
  var KEY = 'ta.country', HOST = 'https://api.country.is/';
  function get(store, k) { try { return window[store].getItem(k) || ''; } catch (e) { return ''; } }
  window.TA_COUNTRY = get('sessionStorage', KEY);
  function ask() {
    if (window.TA_COUNTRY || get('localStorage', 'ta-consent') !== 'yes' || !window.fetch || /[?&]demo(?:[=&]|$)/.test(location.search)) return;
    var ac = window.AbortController ? new AbortController() : null, to = setTimeout(function () { if (ac) ac.abort(); }, 4000);
    fetch(HOST, { signal: ac && ac.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { clearTimeout(to); var c = j && /^[A-Z]{2}$/.test(j.country) ? j.country : '';
        if (c) { window.TA_COUNTRY = c; try { sessionStorage.setItem(KEY, c); } catch (e) { /* this page only */ } } })
      .catch(function () { clearTimeout(to); }); }
  ask();
  window.addEventListener('ta:consent', ask);
})();
