(function () {
  'use strict';
  var TA = window.TravelerAi, C = window.TA_ACCOUNT || {}, D = window.TA_MICHELIN;
  if (!TA || !TA.account || !C.url || !D || typeof window.TA_DEMO === 'function') return;
  TA.account.call('/rest/v1/ta_michelin_pack?select=rev,pack&id=eq.1').then(function (r) {
    var p = Array.isArray(r) && r[0] && r[0].pack;
    if (!p || !Array.isArray(p.rows) || String(p.published || '') <= String(D.published || '')) return;
    D.rows = p.rows; D.sources = p.sources || D.sources; D.updated = p.updated || D.updated; D.published = p.published; D.rev = +r[0].rev;
    try { window.dispatchEvent(new CustomEvent('ta:michelin', { detail: { rev: D.rev, rows: D.rows.length } })); } catch (e) { }
  }, function () { });
})();
