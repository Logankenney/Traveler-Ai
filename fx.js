(function () {
  'use strict';
  var KEY = 'ta.fx', HOST = 'https://api.frankfurter.dev/v1/', cache = {}, want = {}, busy = {}, timer = null;
  try { cache = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { cache = {}; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function day(d) { d = String(d || '').slice(0, 10); var t = today(); return /^\d{4}-\d{2}-\d{2}$/.test(d) && d < t ? d : t; }
  function signedIn() { try { var s = JSON.parse(localStorage.getItem('ta.session') || 'null'); return !!(s && s.token && Date.now() < s.until); } catch (e) { return false; } }
  function home() { var P = window.TravelerAi && window.TravelerAi.plan; try { var c = P && P.homeCur(); return /^[A-Z]{3}$/.test(c || '') ? c : 'USD'; } catch (e) { return 'USD'; } }
  function cur() { return signedIn() ? home() : 'USD'; }
  function demo() { return /[?&]demo(?:[=&]|$)/.test(location.search); }
  function allowed() { try { return !!window.fetch && !demo() && (localStorage.getItem('ta-consent') === 'yes' || signedIn()); } catch (e) { return false; } }
  function own(c) { var P = window.TravelerAi && window.TravelerAi.plan; try { return P && P.homeCur() === cur() ? P.rate(c) : null; } catch (e) { return null; } }
  function rate(c, date, into) { c = String(c || 'USD').toUpperCase(); var to = into || cur(); if (c === to) return 1;
    var d = day(date), k = (to === 'USD' ? '' : to + '>') + c + '@' + d; if (cache[k]) return cache[k];
    if (allowed() && /^[A-Z]{3}$/.test(c) && !busy[k]) { ((want[to] = want[to] || {})[d] = want[to][d] || {})[c] = 1; if (!timer) timer = setTimeout(flush, 40); }
    return to === cur() ? own(c) : null; }
  function flush() { timer = null; var all = want; want = {};
    Object.keys(all).forEach(function (to) { var pre = to === 'USD' ? '' : to + '>';
      Object.keys(all[to]).forEach(function (d) { var cs = Object.keys(all[to][d]).filter(function (c) { return !busy[pre + c + '@' + d]; }); if (!cs.length) return;
        cs.forEach(function (c) { busy[pre + c + '@' + d] = 1; });
        fetch(HOST + (d === today() ? 'latest' : d) + '?base=' + to + '&symbols=' + cs.join(','), { credentials: 'omit', referrerPolicy: 'no-referrer' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) { var n = 0; cs.forEach(function (c) { var v = j && j.rates ? +j.rates[c] : 0; if (v > 0) { cache[pre + c + '@' + d] = 1 / v; n++; } });
            if (!n) return; try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { }
            var T = window.TravelerAi; if (T && T.ext) T.ext().render(); })
          .catch(function () { }); }); }); }
  window.addEventListener('online', function () { busy = {}; });
  window.addEventListener('ta:consent', function () { busy = {}; });
  function conv(n, c, date) { var r = rate(c, date); return r == null ? null : Math.round(n * r * 100) / 100; }
  function shown(n) { var to = cur(); try { return new Intl.NumberFormat(to === 'USD' ? 'en-US' : undefined, { style: 'currency', currency: to }).format(n); } catch (e) { return n.toFixed(2) + ' ' + to; } }
  function label(n, c, date) { var v = conv(n, c, date); if (v == null) return cur() + ' pending'; var d = day(date);
    return shown(v) + (d < today() ? ' on ' + new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ' today'); }
  // always in US dollars, whatever the traveller's own currency (the Booking desk, Logan 2026-12-13 06:49Z), at the rate of the day nearest the price's date
  function inUsd(n, c, date) { var r = rate(c, date, 'USD'); return r == null ? null : Math.round(n * r * 100) / 100; }
  function dollarsUsd(n) { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n); }
  window.TravelerAiFx = { rate: rate, usd: conv, inUsd: inUsd, dollarsUsd: dollarsUsd, conv: conv, label: label, dollars: shown, shown: shown, day: day, cur: cur, signedIn: signedIn };
})();
