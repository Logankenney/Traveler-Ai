// The sample Travel Map on the open page (64h edit 25; Logan 2026-12-04 11:20Z "on the open page, show a sample travel
// project travel map that displays the robustness of the app"). The open page holds the real Travel Map in a frame,
// opened as index.html?demo: this file then gives app.js a sample log of four trips (TA_DEMO) in place of the visitor's,
// nothing is saved (app.js skips save() and the Windows app's sync), the page shows only the map's stage, and the route
// plays round and round. Every control works, so a visitor can pause, step, zoom, follow, change the map look, open a
// place or make a picture. The visitor's own log is never read or changed. Loaded before app.js; does nothing without ?demo.
(function () {
  'use strict';
  // The sample log is also the Travel Map page's own demo (maptools.js; Logan 2026-12-06 13:30Z): TravelerAiSample() is
  // always here, and only ?demo makes it the whole page's log (TA_DEMO).
  var n = 0;
  function id() { return 'demo-' + (++n); }
  window.TravelerAiSample = function () {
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
    var eu = trip('Europe by rail', 'Rome', a + '04-02', a + '04-20', 'USD');                    // flight, train, boat, car
    leg(eu, 'flight', 'New York', 'London', a + '04-02', 'Sample Air', 0, 520, 'USD');
    leg(eu, 'train', 'London', 'Paris', a + '04-05', 'Eurostar', 0, 96, 'USD');
    leg(eu, 'train', 'Paris', 'Zurich', a + '04-08', 'TGV Lyria', 0, 80, 'USD');
    leg(eu, 'train', 'Zurich', 'Venice', a + '04-10', 'EuroCity', 0, 71, 'USD');
    leg(eu, 'boat', 'Venice', 'Venice', a + '04-11', 'Grand Canal vaporetto', 7, 10, 'USD');
    leg(eu, 'train', 'Venice', 'Florence', a + '04-13', 'Frecciarossa', 0, 42, 'USD');
    leg(eu, 'car', 'Florence', 'Rome', a + '04-15', 'Tuscany drive', 0, 65, 'USD');
    leg(eu, 'flight', 'Rome', 'Athens', a + '04-18', 'Sample Air', 0, 103, 'USD');
    leg(eu, 'boat', 'Athens', 'Santorini', a + '04-19', 'Island ferry', 0, 76, 'USD');
    item(eu, 'hotel', 'Canal-side hotel', 'Venice', a + '04-10', 691, 'USD', 5); item(eu, 'restaurant', 'Trattoria lunch', 'Florence', a + '04-14', 52, 'USD', 5);
    item(eu, 'landmark', 'Colosseum', 'Rome', a + '04-16', 26, 'USD', 5); item(eu, 'bar', 'Sunset bar in Oia', 'Santorini', a + '04-19', 32, 'USD', 4);
    var ice = trip('Iceland ring road', 'Reykjavik', a + '08-10', a + '08-18', 'USD');            // a loop by car, a walk
    leg(ice, 'flight', 'New York', 'Reykjavik', a + '08-10', 'Sample Air', 0, 410, 'USD');
    leg(ice, 'car', 'Reykjavik', 'Reykjavik', a + '08-11', 'Ring Road', 1322, 652, 'USD');
    leg(ice, 'walk', 'Reykjavik', 'Reykjavik', a + '08-17', 'Old harbour walk', 5, 0, 'USD');
    item(ice, 'activity', 'Glacier hike', 'Reykjavik', a + '08-13', 130, 'USD', 5);
    var jp = trip('Japan and Korea', 'Kyoto', a + '10-20', a + '11-04', 'USD');                 // train, bicycle, walk
    leg(jp, 'flight', 'New York', 'Tokyo', a + '10-20', 'Sample Air', 0, 980, 'USD');
    leg(jp, 'train', 'Tokyo', 'Kyoto', a + '10-24', 'Shinkansen', 0, 93, 'USD');
    leg(jp, 'bicycle', 'Kyoto', 'Kyoto', a + '10-26', 'Kamo river ride', 16, 10, 'USD');
    leg(jp, 'train', 'Kyoto', 'Osaka', a + '10-28', 'JR line', 0, 4, 'USD');
    leg(jp, 'flight', 'Osaka', 'Seoul', a + '10-30', 'Sample Air', 0, 147, 'USD');
    leg(jp, 'walk', 'Seoul', 'Seoul', a + '11-01', 'Bukchon walk', 6, 0, 'USD');
    item(jp, 'hotel', 'Machiya stay', 'Kyoto', a + '10-24', 640, 'USD', 5); item(jp, 'food', 'Ramen counter', 'Osaka', a + '10-28', 8, 'USD', 5);
    item(jp, 'landmark', 'Fushimi Inari', 'Kyoto', a + '10-25', 0, 'USD', 5);
    var oz = trip('New Zealand and Sydney', 'Queenstown', b + '02-06', b + '02-22', 'USD');       // planned: drawn light blue
    leg(oz, 'flight', 'New York', 'Sydney', b + '02-06', 'Sample Air', 0, 1450, 'USD');
    leg(oz, 'flight', 'Sydney', 'Auckland', b + '02-12', 'Sample Air', 0, 211, 'USD');
    leg(oz, 'flight', 'Auckland', 'Queenstown', b + '02-15', 'Sample Air', 0, 108, 'USD');
    leg(oz, 'walk', 'Queenstown', 'Queenstown', b + '02-17', 'Lake Wakatipu trail', 12, 0, 'USD');
    item(oz, 'hotel', 'Lakeside lodge', 'Queenstown', b + '02-15', 660, 'USD', 0);
    return d;
  };
  if (!/[?&]demo(?:[=&]|$)/.test(location.search)) return;
  document.documentElement.classList.add('ta-demo');
  window.TA_DEMO = window.TravelerAiSample;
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
