// Weather for a trip's days (Logan 2026-12-07 04:39Z: "In the daily itinerary show the anticipate weather for each day and
// location in the top of the day detail"). Open-Meteo (open-meteo.com, no key, CC BY 4.0): the forecast for days up to 15
// days ahead, and for later days the typical weather, the average of the same dates over the last three years (its
// historical archive), marked typical (the page shows no word for it). Only a city's coordinates and the dates are sent, never anything from the log,
// for everyone, signed in or not and whatever the cookie choice (Logan 2026-12-07 04:50Z); never in demo mode. The place is the trip's own city for that day, never the visitor's location. Answers
// are kept in memory for the visit only (nothing is written to the browser's storage). Each answer that arrives fires
// "ta:weather" so the page can draw it.
(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA) return;
  var FC = 'https://api.open-meteo.com/v1/forecast', AR = 'https://archive-api.open-meteo.com/v1/archive', YEARS = 3, AHEAD = 15;
  var cache = {}, want = {}, busy = {}, timer = null, zone = {};
  function demo() { return !!window.TA_DEMO; }
  // Logan 2026-12-07 04:49Z: "once logged in remove cookie allow requirement, otherwise use the project information to pull the
  // location for the weather"; 04:50Z (card): weather for everyone, "device only" too. Only the trip's own city and dates go out.
  function allowed() { return !!window.fetch && !demo(); }
  function f() { var x = TA.ext && TA.ext(); return !(x && x.unit && x.unit() === 'km'); }          // miles by default, so °F by default
  function iso(d) { return d.toISOString().slice(0, 10); }
  function add(d, n) { var t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return iso(t); }
  function today() { return iso(new Date()); }
  function spanDays(a, b) { return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5); }
  function locKey(lat, lon) { return (+lat).toFixed(2) + ',' + (+lon).toFixed(2) + (f() ? 'F' : 'C'); }

  // WMO weather codes, as Open-Meteo gives them
  function look(c) { c = +c;
    return c === 0 ? ['☀️', 'Clear'] : c <= 2 ? ['🌤', 'Partly cloudy'] : c === 3 ? ['☁️', 'Cloudy'] : c <= 48 ? ['🌫', 'Fog'] : c <= 57 ? ['🌦', 'Drizzle'] :
      c <= 67 ? ['🌧', 'Rain'] : c <= 77 ? ['🌨', 'Snow'] : c <= 82 ? ['🌦', 'Showers'] : c <= 86 ? ['🌨', 'Snow showers'] : ['⛈', 'Thunderstorms']; }

  // what is known for a place on a day: { icon, word, hi, lo, rain (chance %, forecast) or wet (share of years with rain,
  // typical), typical, unit } or null while it is not known (and asked for, when allowed)
  function day(lat, lon, d) { if (lat == null || lon == null || !/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return null;
    var k = locKey(lat, lon), hit = cache[k] && cache[k][d]; if (hit) return hit;
    if (allowed() && !(busy[k] && busy[k][d])) { (want[k] = want[k] || { lat: lat, lon: lon, days: {} }).days[d] = 1; if (!timer) timer = setTimeout(flush, 60); }
    return null; }
  function put(k, d, v) { (cache[k] = cache[k] || {})[d] = v; }
  function get(url) { return fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  function q(p, a, b) { return '?latitude=' + (+p.lat).toFixed(2) + '&longitude=' + (+p.lon).toFixed(2) + '&start_date=' + a + '&end_date=' + b + '&timezone=auto' + (f() ? '&temperature_unit=fahrenheit' : ''); }
  function flush() { timer = null; var all = want; want = {};
    Object.keys(all).forEach(function (k) { var p = all[k], ds = Object.keys(p.days).sort(), t = today(), last = add(t, AHEAD), soon = [], later = [];
      ds.forEach(function (d) { (busy[k] = busy[k] || {})[d] = 1; (d >= t && d <= last ? soon : later).push(d); });
      var unit = f() ? '°F' : '°C';
      if (soon.length) get(FC + q(p, soon[0], soon[soon.length - 1]) + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max').then(function (j) {
        var dl = j && j.daily; if (!dl || !dl.time) return; if (j.timezone_abbreviation) zone[k.slice(0, -1)] = j.timezone_abbreviation;
        dl.time.forEach(function (d, i) { var w = look(dl.weather_code[i]); put(k, d, { icon: w[0], word: w[1], hi: Math.round(dl.temperature_2m_max[i]), lo: Math.round(dl.temperature_2m_min[i]), rain: dl.precipitation_probability_max ? dl.precipitation_probability_max[i] : null, typical: false, unit: unit }); });
        fire(); });
      // later days: the same dates in each of the last three years (the archive runs a few days behind, so whole past years)
      if (later.length) { var a = later[0], b = later[later.length - 1]; if (spanDays(a, b) > 60) b = add(a, 60);
        var y0 = +t.slice(0, 4), jobs = [];
        for (var n = 1; n <= YEARS; n++) (function (n) { var back = +a.slice(0, 4) - (y0 - n), sa = (+a.slice(0, 4) - back) + a.slice(4), sb = (+b.slice(0, 4) - back) + b.slice(4);
          if (sa.slice(5) === '02-29') sa = sa.slice(0, 5) + '02-28'; if (sb.slice(5) === '02-29') sb = sb.slice(0, 5) + '02-28';
          jobs.push(get(AR + q(p, sa, sb) + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum').then(function (j) { if (j && j.timezone_abbreviation) zone[k.slice(0, -1)] = j.timezone_abbreviation; return j && j.daily ? { back: back, d: j.daily } : null; })); })(n);
        Promise.all(jobs).then(function (rs) { var by = {};
          rs.forEach(function (r) { if (!r || !r.d.time) return; r.d.time.forEach(function (d, i) { var md = (+d.slice(0, 4) + r.back) + d.slice(4), o = by[md] = by[md] || { hi: [], lo: [], code: [], wet: 0 };
            if (r.d.temperature_2m_max[i] != null) o.hi.push(r.d.temperature_2m_max[i]); if (r.d.temperature_2m_min[i] != null) o.lo.push(r.d.temperature_2m_min[i]);
            if (r.d.weather_code[i] != null) o.code.push(+r.d.weather_code[i]); if (+r.d.precipitation_sum[i] >= 1) o.wet++; }); });
          later.forEach(function (d) { var o = by[d] || (d.slice(5) === '02-29' ? by[d.slice(0, 5) + '02-28'] : null); if (!o || !o.hi.length) return;
            var avg = function (l) { return Math.round(l.reduce(function (s, v) { return s + v; }, 0) / l.length); }, tally = {}, top = o.code[0];
            o.code.forEach(function (c) { var g = look(c)[1]; tally[g] = (tally[g] || 0) + 1; if (tally[g] > (tally[look(top)[1]] || 0)) top = c; });
            var w = look(top); put(k, d, { icon: w[0], word: w[1], hi: avg(o.hi), lo: avg(o.lo), wet: Math.round(100 * o.wet / o.hi.length), typical: true, unit: unit }); });
          fire(); }); } }); }
  function fire() { try { window.dispatchEvent(new Event('ta:weather')); } catch (e) { /* old browsers: the next draw shows it */ } }
  // "☀️ Clear 58°/44°F, rain 20%" style text for a day, for the page and for Rova
  function line(w) { if (!w) return ''; return w.icon + ' ' + w.word + ' ' + w.hi + '°/' + w.lo + w.unit + (w.rain != null ? ', rain ' + w.rain + '%' : w.wet != null ? ', rain on ' + w.wet + '% of past years' : ''); }
  // the place's time zone as Open-Meteo named it with its answer ("JST", "GMT+1"), so the page can say whose clock its times are on
  function tz(lat, lon) { return lat == null || lon == null ? '' : zone[locKey(lat, lon).slice(0, -1)] || ''; }
  window.addEventListener('ta:consent', function () { busy = {}; });
  TA.weather = { day: day, line: line, look: look, allowed: allowed, tz: tz };
})();
