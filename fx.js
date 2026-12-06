// Traveler Ai: US dollars by default, and every cost in another currency converted at the rate of its own day (Logan
// 2026-12-06 11:13Z: "show all displayed currency values in USD (as default) with the $ unless specifically in reference
// to trips and always show the conversion at the time of the transations"). The rate of a day is the European Central
// Bank's reference rate for it, from Frankfurter (api.frankfurter.dev, no key): a weekend or holiday takes the last
// working day before it, a day still to come takes today's rate until it arrives. Only after "allow" on the cookie note,
// like the map tiles and the country check: the request carries currency codes and dates, nothing from the travel log.
// Rates of past days never change, so each is asked for once and kept on this device ("ta.fx"). Until a rate is known
// (offline, "device only", or a currency the bank does not quote) the traveller's own rate from Plan, Budget, Your
// exchange rates stands in when the home currency is USD; otherwise the amount shows "USD pending".
(function () {
  'use strict';
  var KEY = 'ta.fx', HOST = 'https://api.frankfurter.dev/v1/', cache = {}, want = {}, busy = {}, timer = null;
  try { cache = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { cache = {}; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function day(d) { d = String(d || '').slice(0, 10); var t = today(); return /^\d{4}-\d{2}-\d{2}$/.test(d) && d < t ? d : t; }   // to come or unknown: today's rate
  function allowed() { try { return localStorage.getItem('ta-consent') === 'yes' && !!window.fetch && !/[?&]demo(?:[=&]|$)/.test(location.search); } catch (e) { return false; } }
  function own(cur) { var P = window.TravelerAi && window.TravelerAi.plan; try { return P && P.homeCur() === 'USD' ? P.rate(cur) : null; } catch (e) { return null; } }
  // dollars for one unit of cur on that day, or null while it is not known (and asked for, when allowed)
  function rate(cur, date) { cur = String(cur || 'USD').toUpperCase(); if (cur === 'USD') return 1;
    var d = day(date), k = cur + '@' + d; if (cache[k]) return cache[k];
    if (allowed() && /^[A-Z]{3}$/.test(cur) && !busy[k]) { (want[d] = want[d] || {})[cur] = 1; if (!timer) timer = setTimeout(flush, 40); }
    return own(cur); }
  function flush() { timer = null; var ds = want; want = {};
    Object.keys(ds).forEach(function (d) { var cs = Object.keys(ds[d]).filter(function (c) { return !busy[c + '@' + d]; }); if (!cs.length) return;
      cs.forEach(function (c) { busy[c + '@' + d] = 1; });
      fetch(HOST + (d === today() ? 'latest' : d) + '?base=USD&symbols=' + cs.join(','), { credentials: 'omit', referrerPolicy: 'no-referrer' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { var n = 0; cs.forEach(function (c) { var v = j && j.rates ? +j.rates[c] : 0; if (v > 0) { cache[c + '@' + d] = 1 / v; n++; } });
          if (!n) return; try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { /* kept for this visit */ }
          var T = window.TravelerAi; if (T && T.ext) T.ext().render(); })
        .catch(function () { /* offline: asked again when back online */ }); }); }
  window.addEventListener('online', function () { busy = {}; });
  window.addEventListener('ta:consent', function () { busy = {}; });
  function usd(n, cur, date) { var r = rate(cur, date); return r == null ? null : Math.round(n * r * 100) / 100; }
  function dollars(n) { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n); }
  // "$121.44 on Apr 4, 2025" (a day gone by), "$121.44 today" (today, a day to come, or no date), "USD pending"
  function label(n, cur, date) { var v = usd(n, cur, date); if (v == null) return 'USD pending'; var d = day(date);
    return dollars(v) + (d < today() ? ' on ' + new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ' today'); }
  window.TravelerAiFx = { rate: rate, usd: usd, label: label, dollars: dollars, day: day };
})();
