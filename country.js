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
        if (c) { window.TA_COUNTRY = c; try { sessionStorage.setItem(KEY, c); } catch (e) { } } })
      .catch(function () { clearTimeout(to); }); }
  ask();
  window.addEventListener('ta:consent', ask);
})();
