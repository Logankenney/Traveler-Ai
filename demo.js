// The sample Travel Map on the open page (64h edit 25; Logan 2026-12-04 11:20Z "on the open page, show a sample travel
// project travel map that displays the robustness of the app"). The open page holds the real Travel Map in a frame,
// opened as index.html?demo: this file then gives app.js a sample log of four trips (TA_DEMO) in place of the visitor's,
// nothing is saved (app.js skips save() and the Windows app's sync), the page shows only the map's stage, and the route
// plays round and round. Every control works, so a visitor can pause, step, zoom, follow, change the map look, open a
// place or make a picture. The visitor's own log is never read or changed. Loaded before app.js; does nothing without ?demo.
(function () {
  'use strict';
  if (!/[?&]demo(?:[=&]|$)/.test(location.search)) return;
  document.documentElement.classList.add('ta-demo');
  var n = 0;
  function id() { return 'demo-' + (++n); }
  window.TA_DEMO = function () {
    var y = new Date().getFullYear(), a = (y - 1) + '-', b = (y + 1) + '-',
        d = { version: 1, trips: [], legs: [], items: [], reminders: [], checks: [], settings: [] };
    function trip(name, dest, start, end, cur) { var t = { id: id(), name: 'Sample: ' + name, destination: dest, start: start, end: end, currency: cur, notes: 'Sample trip on the open page.' }; d.trips.push(t); return t.id; }
    function leg(t, mode, from, to, depart, carrier, km, cost, cur) {
      d.legs.push({ id: id(), tripId: t, mode: mode, from: from, to: to, depart: depart, departTime: '', arrive: '', carrier: carrier, ref: '',
        distanceKm: km ? String(km) : '', distanceEstimated: false, cost: cost ? String(cost) : '', currency: cur, notes: '' });
    }
    function item(t, category, name, place, date, cost, cur, rating) {
      d.items.push({ id: id(), tripId: t, category: category, name: name, place: place, date: date, endDate: '', cost: String(cost || ''), currency: cur, rating: rating ? String(rating) : '', notes: '' });
    }
    var eu = trip('Europe by rail', 'Rome', a + '04-02', a + '04-20', 'EUR');                    // flight, train, boat, car
    leg(eu, 'flight', 'New York', 'London', a + '04-02', 'Sample Air', 0, 520, 'USD');
    leg(eu, 'train', 'London', 'Paris', a + '04-05', 'Eurostar', 0, 89, 'EUR');
    leg(eu, 'train', 'Paris', 'Zurich', a + '04-08', 'TGV Lyria', 0, 74, 'EUR');
    leg(eu, 'train', 'Zurich', 'Venice', a + '04-10', 'EuroCity', 0, 66, 'EUR');
    leg(eu, 'boat', 'Venice', 'Venice', a + '04-11', 'Grand Canal vaporetto', 7, 9, 'EUR');
    leg(eu, 'train', 'Venice', 'Florence', a + '04-13', 'Frecciarossa', 0, 39, 'EUR');
    leg(eu, 'car', 'Florence', 'Rome', a + '04-15', 'Tuscany drive', 0, 60, 'EUR');
    leg(eu, 'flight', 'Rome', 'Athens', a + '04-18', 'Sample Air', 0, 95, 'EUR');
    leg(eu, 'boat', 'Athens', 'Santorini', a + '04-19', 'Island ferry', 0, 70, 'EUR');
    item(eu, 'hotel', 'Canal-side hotel', 'Venice', a + '04-10', 640, 'EUR', 5); item(eu, 'restaurant', 'Trattoria lunch', 'Florence', a + '04-14', 48, 'EUR', 5);
    item(eu, 'landmark', 'Colosseum', 'Rome', a + '04-16', 24, 'EUR', 5); item(eu, 'bar', 'Sunset bar in Oia', 'Santorini', a + '04-19', 30, 'EUR', 4);
    var ice = trip('Iceland ring road', 'Reykjavik', a + '08-10', a + '08-18', 'ISK');            // a loop by car, a walk
    leg(ice, 'flight', 'New York', 'Reykjavik', a + '08-10', 'Sample Air', 0, 410, 'USD');
    leg(ice, 'car', 'Reykjavik', 'Reykjavik', a + '08-11', 'Ring Road', 1322, 90000, 'ISK');
    leg(ice, 'walk', 'Reykjavik', 'Reykjavik', a + '08-17', 'Old harbour walk', 5, 0, 'ISK');
    item(ice, 'activity', 'Glacier hike', 'Reykjavik', a + '08-13', 18000, 'ISK', 5);
    var jp = trip('Japan and Korea', 'Kyoto', a + '10-20', a + '11-04', 'JPY');                 // train, bicycle, walk
    leg(jp, 'flight', 'New York', 'Tokyo', a + '10-20', 'Sample Air', 0, 980, 'USD');
    leg(jp, 'train', 'Tokyo', 'Kyoto', a + '10-24', 'Shinkansen', 0, 14000, 'JPY');
    leg(jp, 'bicycle', 'Kyoto', 'Kyoto', a + '10-26', 'Kamo river ride', 16, 1500, 'JPY');
    leg(jp, 'train', 'Kyoto', 'Osaka', a + '10-28', 'JR line', 0, 580, 'JPY');
    leg(jp, 'flight', 'Osaka', 'Seoul', a + '10-30', 'Sample Air', 0, 22000, 'JPY');
    leg(jp, 'walk', 'Seoul', 'Seoul', a + '11-01', 'Bukchon walk', 6, 0, 'KRW');
    item(jp, 'hotel', 'Machiya stay', 'Kyoto', a + '10-24', 96000, 'JPY', 5); item(jp, 'food', 'Ramen counter', 'Osaka', a + '10-28', 1200, 'JPY', 5);
    item(jp, 'landmark', 'Fushimi Inari', 'Kyoto', a + '10-25', 0, 'JPY', 5);
    var oz = trip('New Zealand and Sydney', 'Queenstown', b + '02-06', b + '02-22', 'NZD');       // planned: drawn light blue
    leg(oz, 'flight', 'New York', 'Sydney', b + '02-06', 'Sample Air', 0, 1450, 'USD');
    leg(oz, 'flight', 'Sydney', 'Auckland', b + '02-12', 'Sample Air', 0, 320, 'AUD');
    leg(oz, 'flight', 'Auckland', 'Queenstown', b + '02-15', 'Sample Air', 0, 180, 'NZD');
    leg(oz, 'walk', 'Queenstown', 'Queenstown', b + '02-17', 'Lake Wakatipu trail', 12, 0, 'NZD');
    item(oz, 'hotel', 'Lakeside lodge', 'Queenstown', b + '02-15', 1100, 'NZD', 0);
    return d;
  };
  // the frame on the open page takes the height of the map, so nothing inside it scrolls
  function fit() { var f = window.frameElement; if (f) { var m = document.getElementById('map'), h = m ? Math.ceil(m.getBoundingClientRect().bottom + window.scrollY) : 0; if (h > 200 && Math.abs(f.clientHeight - h) > 2) f.style.height = h + 'px'; } }
  try { if (window.frameElement) { addEventListener('load', fit); addEventListener('resize', fit); setInterval(fit, 1500); } } catch (e) { /* not framed by this site */ }
  // round and round: once the route has played to the end and stopped, start again after a pause (a visitor's pause mid-way stays)
  var idle = 0, still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!still)
  setInterval(function () {
    var play = document.getElementById('map-play'), seek = document.getElementById('map-seek'), again = document.getElementById('map-restart');
    if (!play || !seek || !again) return;
    var ended = play.getAttribute('aria-pressed') !== 'true' && +seek.value >= +seek.max;
    idle = ended ? idle + 1 : 0;
    if (idle >= 3) { idle = 0; again.click(); }
  }, 1000);
})();
