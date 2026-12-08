(function () {
  'use strict';
  var TA = window.TravelerAi, C = window.TA_ACCOUNT || {};
  if (!TA || !TA.ext || !TA.rovaHooks || !C.url || typeof window.TA_DEMO === 'function' || window.TA_HOOK) return;
  var A = TA.account, PID = /^[a-z0-9][a-z0-9-]{0,39}$/, pack = [], WAIT = 120000, EVERY = 4000;
  function X() { return TA.ext(); }
  function pid() { try { var a = TA.profiles && TA.profiles.active(); a = a && typeof a === 'object' ? a.id : a; return PID.test(a || '') ? a : 'me'; } catch (e) { return 'me'; } }
  function signedIn() { return !!(A && A.on && A.on()); }
  function rpc(name, body) { return A.fresh().then(function (s) { if (!s) throw new Error('Sign in first.'); return A.call('/rest/v1/rpc/' + name, { method: 'POST', body: body || {} }, s.token); }); }

  function summary() { var x = X(), db = x.db, out = ['Today is ' + x.today() + '.'], trips = {};
    db.trips.forEach(function (t) { trips[t.id] = t; out.push('Trip ' + (t.name || '') + ': ' + (t.destination || '') + ', ' + (t.start || '?') + ' to ' + (t.end || '?') + (t.budget ? ', budget ' + t.budget + ' ' + (t.budgetCurrency || t.currency || '') : '')); });
    db.legs.slice().sort(function (a, b) { return String(a.depart || '').localeCompare(String(b.depart || '')); }).forEach(function (l) {
      out.push('Journey ' + (l.mode || '') + ' ' + (l.from || '') + ' to ' + (l.to || '') + ' on ' + (l.depart || '') + (l.cost ? ', ' + l.cost + ' ' + (l.currency || '') : '') + (trips[l.tripId] ? ' (trip ' + trips[l.tripId].name + ')' : '')); });
    db.items.forEach(function (i) { if (i.plan === 'idea' || i.archived) return;
      out.push((i.category || '') + ': ' + (i.name || '') + (i.place ? ' at ' + i.place : '') + ', ' + (i.date || '') + (i.cost ? ', ' + i.cost + ' ' + (i.currency || '') : '') + (trips[i.tripId] ? ' (trip ' + trips[i.tripId].name + ')' : '')); });
    var t = out.join('\n'); return t.length > 6000 ? t.slice(0, 6000) + '\n(log cut short)' : t; }

  function poll(id, until, cb) {
    rpc('ta_rova_reply', { p_id: id }).then(function (r) { r = Array.isArray(r) ? r[0] : r;
      if (r && r.status === 'answered' && r.answer) return cb(String(r.answer), { id: id, route: r.route || '' });
      if (r && r.status === 'failed') return cb('', null);
      if (Date.now() > until) return cb('', null);
      setTimeout(function () { poll(id, until, cb); }, EVERY); }, function () { cb('', null); }); }

  TA.rovaLive = {
    ready: function () { return signedIn(); },
    ask: function (q, cb) { rpc('ta_rova_ask', { p_profile: pid(), p_question: String(q).slice(0, 300), p_context: summary() })
      .then(function (id) { id = Array.isArray(id) ? id[0] : id; id = id && id.ta_rova_ask ? id.ta_rova_ask : id;
        if (!id) return cb('', null); poll(String(id), Date.now() + WAIT, cb); }, function () { cb('', null); }); },
    rate: function (id, v) { rpc('ta_rova_vote', { p_id: id, p_vote: v > 0 ? 1 : -1 }).catch(function () { }); }
  };

  function grams(s) { var g = {}; String(s || '').toLowerCase().replace(/[^\w\s]/g, ' ').split(/\s+/).filter(Boolean).forEach(function (w) {
    g['w:' + w] = (g['w:' + w] || 0) + 1; var p = ' ' + w + ' '; for (var i = 0; i < p.length - 2; i++) g['c:' + p.substr(i, 3)] = (g['c:' + p.substr(i, 3)] || 0) + 0.3; }); return g; }
  function sim(a, b) { var d = 0, na = 0, nb = 0, k; for (k in a) { na += a[k] * a[k]; if (b[k]) d += a[k] * b[k]; } for (k in b) nb += b[k] * b[k]; return na && nb ? d / Math.sqrt(na * nb) : 0; }
  A.call('/rest/v1/ta_rova_answers?select=question,answer,score&order=score.desc&limit=500').then(function (rows) {
    pack = (Array.isArray(rows) ? rows : []).map(function (r) { return { g: grams(r.question), a: String(r.answer || '') }; }).filter(function (r) { return r.a; }); }, function () { });
  TA.rovaHooks.push(function (q) { if (!pack.length) return null; var g = grams(q), best = null, bs = 0;
    pack.forEach(function (r) { var s = sim(g, r.g); if (s > bs) { bs = s; best = r; } });
    return best && bs >= 0.86 ? [best.a, 'thumb'] : null; });
})();
