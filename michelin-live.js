// The Michelin Guide, live (2026-12-07, Logan: "make it an editable document and live update to the site - map").
// The guide is an editable document kept with the Windows app's records; each saved edit is published to the account
// service as one pack (table ta_michelin_pack). On every visit this reads the newest pack and, when it is newer than the
// copy that came with the site (michelin-data.js), puts its rows in place, so the Michelin list, Rova's suggestions and
// the Travel Map's Michelin layer show the edit without waiting for a site update. Nothing is sent but the read; nothing
// is stored on the device. Off in the demo.
(function () {
  'use strict';
  var TA = window.TravelerAi, C = window.TA_ACCOUNT || {}, D = window.TA_MICHELIN;
  if (!TA || !TA.account || !C.url || !D || typeof window.TA_DEMO === 'function') return;
  TA.account.call('/rest/v1/ta_michelin_pack?select=rev,pack&id=eq.1').then(function (r) {
    var p = Array.isArray(r) && r[0] && r[0].pack;
    if (!p || !Array.isArray(p.rows) || String(p.published || '') <= String(D.published || '')) return;   // the newer publish wins
    D.rows = p.rows; D.sources = p.sources || D.sources; D.updated = p.updated || D.updated; D.published = p.published; D.rev = +r[0].rev;
    try { window.dispatchEvent(new CustomEvent('ta:michelin', { detail: { rev: D.rev, rows: D.rows.length } })); } catch (e) { /* old browser */ }
  }, function () { /* the copy that came with the site stays */ });
})();
