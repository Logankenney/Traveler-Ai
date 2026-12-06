// Example_Trip (Logan 2026-12-06 10:36Z, on "See the Travel Map": "see travel map will load the "Example_Trip" to be
// built, i want to build in the system as an initial stress test"). The trip the What it does walkthrough plays, a week
// in Kyoto with Ana and Sam, built as a real trip in the log of the profile in use, through the same save() as any entry
// (so it is credited to that profile, kept on this device, and synced like the rest when signed in). It touches every
// part: transiting cities, two invitees, six ways to travel, every kind of entry, costs in two currencies, who paid and
// who shares, a settled share, reminders and a packing list. No votes: it is a past trip, and votes live on upcoming trips only. Rova's adds from the walkthrough are
// in it, each noted "Rova's pick". Loaded once: the ids are fixed, so a second click opens the map and adds nothing.
// Deleting the trip removes it like any trip. Nothing here is sent anywhere by this file.
(function () {
  'use strict';
  // the trip's pictures (Logan 2026-12-06 11:32Z, "yes" to eight openly licensed Kyoto photos from Wikimedia Commons for
  // Example_Trip). Kept with the site (img/kyoto), never fetched from elsewhere, each with its author and licence as the
  // licence asks. "by" is who took it in the story: Ana, Sam or you. Set before the guard so What it does can show them too.
  var PHOTOS = window.TravelerAiTripPhotos = [
    { src: "img/kyoto/fushimi-inari.jpg", caption: "Up the gates at 7", place: "Fushimi Inari", day: 3, by: "me", credit: { author: "Basile Morin", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0", source: "https://commons.wikimedia.org/wiki/File:Torii_path_with_lantern_at_Fushimi_Inari_Taisha_Shrine,_Kyoto,_Japan.jpg" } },
    { src: "img/kyoto/tea-ceremony.jpg", caption: "Tea ceremony", place: "Kyoto", day: 4, by: "ana", credit: { author: "Atticus nguyen", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0", source: "https://commons.wikimedia.org/wiki/File:A_Japanese_Tea_Ceremony%27s_Host_Preparing_Tea_-_Kyoto,_2023.jpg" } },
    { src: "img/kyoto/nara-deer.jpg", caption: "Deer crackers for the Nara deer", place: "Nara Park", day: 5, by: "sam", credit: { author: "TR15336300101", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0", source: "https://commons.wikimedia.org/wiki/File:Shika_senbei_2017.jpg" } },
    { src: "img/kyoto/arashiyama-bamboo.jpg", caption: "Bamboo grove after the rain", place: "Arashiyama", day: 6, by: "ana", credit: { author: "Basile Morin", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0", source: "https://commons.wikimedia.org/wiki/File:Bamboo_Forest,_Arashiyama,_Kyoto,_Japan.jpg" } },
    { src: "img/kyoto/hozugawa-boat.jpg", caption: "River boat back", place: "Hozu river", day: 6, by: "me", credit: { author: "江戸村のとくぞう", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0", source: "https://commons.wikimedia.org/wiki/File:Hozugawa-Kudari_201126b.jpg" } },
    { src: "img/kyoto/nishiki-market.jpg", caption: "Lunch at Nishiki Market", place: "Nishiki Market", day: 7, by: "sam", credit: { author: "Pitan", licence: "CC BY-SA 3.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/3.0", source: "https://commons.wikimedia.org/wiki/File:Nishiki_ichiba_kyoto.jpg" } },
    { src: "img/kyoto/nijo-ninomaru.jpg", caption: "Ninomaru Palace", place: "Nijo Castle", day: 8, by: "me", credit: { author: "Martin Falbisoner", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0", source: "https://commons.wikimedia.org/wiki/File:Ninomaru_Palace,_November_2016.jpg" } },
    { src: "img/kyoto/gion-yoiyama.jpg", caption: "Lanterns in Gion at dusk", place: "Gion", day: 8, by: "ana", credit: { author: "Stéfan", licence: "CC BY-SA 2.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/2.0", source: "https://commons.wikimedia.org/wiki/File:Yoiyama_-_The_Gion_Festival_-_July_14,_2008.jpg" } }
  ];
  var TA = window.TravelerAi; if (!TA || !TA.ext || /[?&]demo(?:[=&]|$)/.test(location.search)) return;
  var ID = 'ex-kyoto', NAME = 'Example_Trip';

  function has() { return TA.ext().db.trips.some(function (t) { return t.id === ID; }); }
  function load() {
    var x = TA.ext(), db = x.db; if (has()) return false;
    var now = new Date(), y = now.getFullYear(); if (now < new Date(y, 3, 10)) y--;          // the last April that has passed: a trip on record
    var d = function (n) { return y + '-04-0' + n; }, me = TA.profiles ? TA.profiles.active() : 'me', n = 0;
    function id(k) { return ID + '-' + k + '-' + (++n); }
    db.trips.push({ id: ID, name: NAME, origin: 'San Francisco', destination: 'Kyoto', stops: ['Osaka', 'Nara', 'Tokyo'], start: d(2), end: d(9), currency: 'JPY',
      invites: [{ email: 'ana@example.com', status: 'accepted', invited: d(1), profile: '' }, { email: 'sam@example.com', status: 'accepted', invited: d(1), profile: '' }],
      notes: 'The example trip from What it does: Kyoto with Ana and Sam. Delete it like any trip.' });
    function leg(mode, from, to, day, time, carrier, km, cost, cur, notes) {
      db.legs.push({ id: id('leg'), tripId: ID, mode: mode, from: from, to: to, depart: d(day), departTime: time, arrive: '', carrier: carrier, ref: '',
        distanceKm: km ? String(km) : '', distanceEstimated: false, cost: cost ? String(cost) : '', currency: cur, notes: notes || '' }); }
    leg('flight', 'San Francisco', 'Osaka', 2, '11:05', 'Pacific flight', 0, 1180, 'USD');
    leg('train', 'Osaka', 'Kyoto', 3, '10:20', 'JR Special Rapid', 0, 580, 'JPY');
    leg('walk', 'Kyoto', 'Kyoto', 3, '07:00', 'Fushimi Inari, up the gates', 4, 0, 'JPY', "Rova's pick: go at 7, before the crowds");
    leg('train', 'Kyoto', 'Nara', 5, '09:12', 'Kintetsu', 0, 760, 'JPY', 'Platform 4, leave the hotel by 8:40');
    leg('train', 'Nara', 'Kyoto', 5, '17:30', 'Kintetsu', 0, 760, 'JPY');
    leg('boat', 'Kyoto', 'Kyoto', 6, '14:00', 'Hozu river boat', 16, 12000, 'JPY', "Rova's pick: the river boat back from Arashiyama");
    leg('bicycle', 'Kyoto', 'Kyoto', 7, '16:00', 'Along the Kamo river', 8, 1500, 'JPY');
    leg('car', 'Kyoto', 'Kyoto', 8, '22:10', 'Taxi to the hotel', 6, 1800, 'JPY');
    leg('train', 'Kyoto', 'Tokyo', 9, '08:30', 'Shinkansen Nozomi', 0, 14170, 'JPY');
    leg('flight', 'Tokyo', 'San Francisco', 9, '17:00', 'Pacific flight', 0, 0, 'USD');
    function item(cat, name, place, day, end, cost, cur, rating, notes, paidBy, split) {
      var r = { id: id(cat), tripId: ID, category: cat, name: name, place: place, date: d(day), endDate: end ? d(end) : '', cost: String(cost || ''), currency: cur || 'JPY',
        rating: rating ? String(rating) : '', notes: notes || '' };
      if (paidBy) r.paidBy = paidBy; if (split) r.split = split; db.items.push(r); return r.id; }
    item('hotel', 'Hotel by the station', 'Osaka', 2, 3, 24000, 'JPY', 4);
    item('hotel', 'Ryokan in Gion', 'Kyoto', 3, 9, 180000, 'JPY', 5, '', me);   // shared by all three
    item('landmark', 'Fushimi Inari', 'Kyoto', 3, 0, 0, 'JPY', 5, "Rova's pick: go at 7, before the crowds");
    item('activity', 'Tea ceremony', 'Kyoto', 4, 0, 18000, 'JPY', 5, '', 'ana');
    item('food', 'Dango stall on the walk', 'Kyoto', 4, 0, 900, 'JPY', 4, "Rova's pick");
    item('daytrip', 'Nara Park and Todai-ji', 'Nara', 5, 0, 1200, 'JPY', 5);
    item('expense', 'Rail day pass', 'Kyoto', 5, 0, 5400, 'JPY', 0, "Rova's pick: a rail day pass covers it", 'sam');
    item('landmark', 'Arashiyama bamboo grove', 'Kyoto', 6, 0, 0, 'JPY', 5, 'Moved to Friday for the rain (Rova)');
    item('restaurant', 'Nishiki Market lunch', 'Kyoto', 7, 0, 7200, 'JPY', 4, '', 'sam', [{ who: 'sam', share: 1 }, { who: 'ana', share: 1 }]);
    item('landmark', 'Nijo Castle', 'Kyoto', 8, 0, 3000, 'JPY', 4);
    item('bar', 'Gion at dusk', 'Kyoto', 8, 0, 9600, 'JPY', 5, "Rova's pick", me);
    item('restaurant', 'Ramen, Gion', 'Kyoto', 3, 0, 2400, 'JPY', 4);
    item('transport', 'Taxi to the station', 'Kyoto', 9, 0, 1800, 'JPY', 0);
    item('activity', 'Sumo night', 'Osaka', 2, 0, 0, 'JPY', 0, 'Skipped this time');
    db.settles = db.settles || [];
    db.settles.push({ id: id('settle'), tripId: ID, from: 'ana', to: me, amount: 7400, currency: 'JPY', date: d(9) });
    db.reminders.push({ id: id('rem'), kind: 'custom', title: 'Passport valid 6 months past the trip', date: d(1), tripId: ID, notes: '', done: true });
    ['Passport or ID', 'Rail pass on your phone', 'Comfortable shoes', 'Rain layer'].forEach(function (t, i) {
      db.checks.push({ id: id('check'), tripId: ID, text: t, group: 'My own', done: i < 3 }); });
    x.save(); x.render(); return true;
  }
  TA.example = { id: ID, name: NAME, has: has, load: load, photos: PHOTOS };
  // "See the Travel Map" on What it does builds the example once, then opens it on the map
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-example]'); if (!a) return;
    var made = load(); if (location.hash !== '#map') location.hash = '#map';
    setTimeout(function () { if (TA.showMap) TA.showMap(ID); if (made && TA.ext().say) TA.ext().say('rova', NAME + ' is in your log: a week in Kyoto with Ana and Sam.'); }, 60);
  });
})();
