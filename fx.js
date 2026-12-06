// Traveler Ai: US dollars by default, and every cost in another currency converted at the rate of its own day (Logan
// 2026-12-06 11:13Z: "show all displayed currency values in USD (as default) with the $ unless specifically in reference
// to trips and always show the conversion at the time of the transations"). The rate of a day is the European Central
// Bank's reference rate for it, from Frankfurter (api.frankfurter.dev, no key): a weekend or holiday takes the last
// working day before it, a day still to come takes today's rate until it arrives. Only after "allow" on the cookie note,
// like the map tiles and the country check: the request carries currency codes and dates, nothing from the travel log.
// Rates of past days never change, so each is asked for once and kept on this device ("ta.fx"). Until a rate is known
// (offline, "device only", or a currency the bank does not quote) the traveller's own rate from Plan, Budget, Your
// exchange rates stands in when the home currency is USD; otherwise the amount shows "USD pending".
//
// Signed in, the traveller's own currency (Logan 2026-12-06 12:57Z: "usd unless they sign in"): signed out, every amount
// shows in US dollars as above; signed in, in the home currency set in Plan, Budget, Your exchange rates (US dollars until
// one is set), and signing in counts as allowing the rates. Group balances carry the same conversion beside them.
(function () {
  'use strict';
  var KEY = 'ta.fx', HOST = 'https://api.frankfurter.dev/v1/', cache = {}, want = {}, busy = {}, timer = null;
  try { cache = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { cache = {}; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function day(d) { d = String(d || '').slice(0, 10); var t = today(); return /^\d{4}-\d{2}-\d{2}$/.test(d) && d < t ? d : t; }   // to come or unknown: today's rate
  function signedIn() { try { var s = JSON.parse(localStorage.getItem('ta.session') || 'null'); return !!(s && s.token && Date.now() < s.until); } catch (e) { return false; } }
  function home() { var P = window.TravelerAi && window.TravelerAi.plan; try { var c = P && P.homeCur(); return /^[A-Z]{3}$/.test(c || '') ? c : 'USD'; } catch (e) { return 'USD'; } }
  // the currency every amount is shown in: US dollars, or once signed in the traveller's own
  function cur() { return signedIn() ? home() : 'USD'; }
  function demo() { return /[?&]demo(?:[=&]|$)/.test(location.search); }
  function allowed() { try { return !!window.fetch && !demo() && (localStorage.getItem('ta-consent') === 'yes' || signedIn()); } catch (e) { return false; } }
  function own(c) { var P = window.TravelerAi && window.TravelerAi.plan; try { return P && P.homeCur() === cur() ? P.rate(c) : null; } catch (e) { return null; } }
  // units of the shown currency for one unit of c on that day, or null while it is not known (and asked for, when allowed)
  function rate(c, date) { c = String(c || 'USD').toUpperCase(); var to = cur(); if (c === to) return 1;
    var d = day(date), k = (to === 'USD' ? '' : to + '>') + c + '@' + d; if (cache[k]) return cache[k];   // dollar rates keep their old keys
    if (allowed() && /^[A-Z]{3}$/.test(c) && !busy[k]) { ((want[to] = want[to] || {})[d] = want[to][d] || {})[c] = 1; if (!timer) timer = setTimeout(flush, 40); }
    return own(c); }
  function flush() { timer = null; var all = want; want = {};
    Object.keys(all).forEach(function (to) { var pre = to === 'USD' ? '' : to + '>';
      Object.keys(all[to]).forEach(function (d) { var cs = Object.keys(all[to][d]).filter(function (c) { return !busy[pre + c + '@' + d]; }); if (!cs.length) return;
        cs.forEach(function (c) { busy[pre + c + '@' + d] = 1; });
        fetch(HOST + (d === today() ? 'latest' : d) + '?base=' + to + '&symbols=' + cs.join(','), { credentials: 'omit', referrerPolicy: 'no-referrer' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) { var n = 0; cs.forEach(function (c) { var v = j && j.rates ? +j.rates[c] : 0; if (v > 0) { cache[pre + c + '@' + d] = 1 / v; n++; } });
            if (!n) return; try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { /* kept for this visit */ }
            var T = window.TravelerAi; if (T && T.ext) T.ext().render(); })
          .catch(function () { /* offline: asked again when back online */ }); }); }); }
  window.addEventListener('online', function () { busy = {}; });
  window.addEventListener('ta:consent', function () { busy = {}; });
  function conv(n, c, date) { var r = rate(c, date); return r == null ? null : Math.round(n * r * 100) / 100; }
  function shown(n) { var to = cur(); try { return new Intl.NumberFormat(to === 'USD' ? 'en-US' : undefined, { style: 'currency', currency: to }).format(n); } catch (e) { return n.toFixed(2) + ' ' + to; } }
  // "$121.44 on Apr 4, 2025" (a day gone by), "$121.44 today" (today, a day to come, or no date), "USD pending"
  function label(n, c, date) { var v = conv(n, c, date); if (v == null) return cur() + ' pending'; var d = day(date);
    return shown(v) + (d < today() ? ' on ' + new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ' today'); }
  window.TravelerAiFx = { rate: rate, usd: conv, conv: conv, label: label, dollars: shown, shown: shown, day: day, cur: cur, signedIn: signedIn };
})();
