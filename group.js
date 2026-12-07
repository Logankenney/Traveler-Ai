// Traveler Ai: travelling together (Logan 2026-12-06 10:01Z, on What it does: "add a voting on feature for actities in each
// plan" and "expenses splitting feature"). Inside an open trip:
// - votes: on an upcoming trip only, and only on its places, activities, restaurants, food and drink, bars, day trips and
//   hotels (VOTE_CATS), each traveller votes yes, maybe or no and the group's picks rise to the top. Nowhere else in the
//   site or the app: not on a trip that is on now or past, not on journeys, costs or anything else (Logan 2026-12-06
//   10:55Z: "the vote system should only be a function in the upcoming trips pages in relations to the places,
//   activites, resturants, hotels etc. not in any other function of the site and program"). A vote is the traveller's
//   own, kept on this device (ta.votes) and, when signed in, sent through TravelerAi.cloud.vote(); not in the travel log.
// - split costs: every cost of the trip (its journeys and its log) has who paid (rec.paidBy) and who shares it
//   (rec.split = [{ who, share }], share a weight, default 1; missing means everyone on the trip, evenly). Balances per
//   currency, the fewest payments that settle them, and "Mark paid", which saves a settle record (db.settles).
// "who" is a local profile id (you), "@handle" or a plain name, as the profiles database expects. Every save is credited
// to the active profile by app.js. Nothing here talks to a server by itself.
(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext) return;
  function X() { return TA.ext(); }
  var VKEY = 'ta.votes', VOTES = [[1, '👍', 'Yes'], [0, '🤔', 'Maybe'], [-1, '👎', 'No']];
  var VOTE_CATS = ['landmark', 'activity', 'daytrip', 'restaurant', 'food', 'drink', 'bar', 'hotel'];
  // votes live on upcoming trips only, on their places, activities, restaurants, hotels and the like, and only where the
  // one who proposed it asked the group to vote (i.voteAsk; Logan 2026-12-06 14:28Z "voting (if requested by creator of
  // proposed activity)"; set in Plan the days, spots.js)
  function votable(t) { var x = X(); return !!t && (x.tripStatus ? x.tripStatus(t) === 'upcoming' : true); }
  function voteItems(t) { var x = X(); return votable(t) ? x.db.items.filter(function (i) { return i.tripId === t.id && VOTE_CATS.indexOf(i.category) >= 0 && i.voteAsk && !i.archived; }) : []; }

  function meId() { return TA.profiles ? TA.profiles.active() : 'me'; }
  function meName() { var p = TA.profiles ? TA.profiles.current() : null; return p && p.name && p.name !== 'My travels' ? p.name : 'You'; }
  // the trip's travellers: you, then everyone invited (by name, or the part of the address before the @)
  function travellers(t) { var out = [{ who: meId(), name: meName(), me: true }], seen = {}; seen[meId()] = 1;
    (t.invites || []).forEach(function (i) { var who = i.handle ? '@' + i.handle : String(i.name || String(i.email || '').split('@')[0] || '').slice(0, 40);
      if (who && !seen[who]) { seen[who] = 1; out.push({ who: who, name: who.charAt(0) === '@' ? who : who.charAt(0).toUpperCase() + who.slice(1), invite: i.status || '' }); } }); return out; }
  // beside each invited traveller: has the invite been accepted? (Logan 2026-12-07 10:54Z)
  var ACC = { joined: ['✓ accepted', 'ok'], sent: ['not accepted yet', 'wait'], waiting: ['invite not sent yet', 'wait'], sending: ['sending…', 'wait'], failed: ['invite not sent', 'no'], expired: ['invite expired', 'no'], revoked: ['withdrawn', 'no'] };
  function accepted(p, e) { var a = !p.me && ACC[p.invite]; return a ? ' <span class="g-acc ' + a[1] + '">' + e(a[0]) + '</span>' : ''; }
  function nameOf(t, who) { var p = travellers(t).filter(function (q) { return q.who === who; })[0]; return p ? p.name : String(who || 'Someone'); }

  // ---- votes ------------------------------------------------------------------------------------------------------
  function vAll() { try { return JSON.parse(localStorage.getItem(VKEY)) || {}; } catch (e) { return {}; } }
  function vSave(v) { try { localStorage.setItem(VKEY, JSON.stringify(v)); } catch (e) { /* private mode: the vote shows until reload */ } }
  function votesOf(tripId, itemId) { var v = vAll(); return ((v[tripId] || {})[itemId]) || {}; }
  function vote(tripId, itemId, who, val) { var x = X(), t = x.db.trips.filter(function (q) { return q.id === tripId; })[0];
    if (!voteItems(t).some(function (i) { return i.id === itemId; })) return false;   // not an upcoming trip's place: no vote
    var v = vAll(); v[tripId] = v[tripId] || {}; var m = v[tripId][itemId] = v[tripId][itemId] || {};
    if (m[who] === val) delete m[who]; else m[who] = val; vSave(v);
    // only your own vote goes to your account, and only when signed in; a friend's vote on this device stays here
    var C = TA.cloud; if (who === meId() && C && C.vote && TA.signedIn && TA.signedIn()) {
      try { Promise.resolve(C.vote(tripId, itemId, m[who] == null ? null : val, '')).catch(function () { /* offline: kept here */ }); } catch (e) { /* kept here */ } } }
  function tally(m) { var n = { up: 0, maybe: 0, down: 0 }; Object.keys(m).forEach(function (k) { n[m[k] > 0 ? 'up' : m[k] < 0 ? 'down' : 'maybe']++; }); n.score = n.up - n.down; return n; }
  var voter = {};   // per trip: who is voting on this device (you, or a friend passing the phone round)

  // ---- split costs ------------------------------------------------------------------------------------------------
  function costed(t) { var x = X(); return x.db.legs.concat(x.db.items).filter(function (r) { return r.tripId === t.id && x.num(r.cost) > 0; }); }
  function payer(r) { return r.paidBy || r.by || meId(); }
  function shares(t, r) { var s = Array.isArray(r.split) && r.split.length ? r.split : travellers(t).map(function (p) { return { who: p.who, share: 1 }; });
    return s.filter(function (q) { return q && q.who && +q.share > 0; }); }
  // rounded to the currency's own smallest unit: no cents in yen (Example_Trip stress test, 12-06)
  function dp(cur) { try { return new Intl.NumberFormat('en', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits; } catch (e) { return 2; } }
  function rnd(v, cur) { var f = Math.pow(10, dp(cur)); return Math.round(v * f) / f; }
  function balances(t) { var x = X(), m = {};   // { currency: { who: { paid, share } } }
    function at(cur, who) { cur = (cur || t.currency || 'USD').toUpperCase(); m[cur] = m[cur] || {}; return m[cur][who] = m[cur][who] || { paid: 0, share: 0 }; }
    costed(t).forEach(function (r) { var c = x.num(r.cost), s = shares(t, r), w = s.reduce(function (a, q) { return a + +q.share; }, 0) || 1;
      at(r.currency, payer(r)).paid += c; s.forEach(function (q) { at(r.currency, q.who).share += c * q.share / w; }); });
    (x.db.settles || []).filter(function (s) { return s.tripId === t.id; }).forEach(function (s) { var a = x.num(s.amount); at(s.currency, s.from).paid += a; at(s.currency, s.to).paid -= a; });
    var out = []; Object.keys(m).forEach(function (cur) { Object.keys(m[cur]).forEach(function (who) { var b = m[cur][who];
      out.push({ who: who, currency: cur, paid: b.paid, share: b.share, net: rnd(b.paid - b.share, cur) }); }); });
    return out; }
  function settle(list) { var by = {}, out = [];   // the fewest payments: the biggest debtor pays the biggest creditor, again and again
    list.forEach(function (b) { (by[b.currency] = by[b.currency] || []).push({ who: b.who, net: b.net }); });
    Object.keys(by).forEach(function (cur) { var d = by[cur].filter(function (b) { return b.net < -0.005; }).sort(function (a, b) { return a.net - b.net; }),
      c = by[cur].filter(function (b) { return b.net > 0.005; }).sort(function (a, b) { return b.net - a.net; });
      while (d.length && c.length) { var amt = Math.min(-d[0].net, c[0].net); amt = rnd(amt, cur);
        out.push({ from: d[0].who, to: c[0].who, amount: amt, currency: cur }); d[0].net += amt; c[0].net -= amt;
        if (d[0].net > -0.005) d.shift(); if (c[0].net < 0.005) c.shift(); } });
    return out; }

  // ---- inside an open trip ----------------------------------------------------------------------------------------
  function draw(t, det) { var x = X(), e = x.esc, ppl = travellers(t), v = voter[t.id] && ppl.some(function (p) { return p.who === voter[t.id]; }) ? voter[t.id] : meId();
    // votes on each place, activity, restaurant and hotel row, on an upcoming trip only
    var vis = voteItems(t), up = votable(t);
    vis.forEach(function (i) {
      var b = det.querySelector('[data-edit-item="' + i.id.replace(/["\\]/g, '') + '"]'), row = b && b.closest('.row'); if (!row) return;
      var m = votesOf(t.id, i.id), n = tally(m), box = document.createElement('div'); box.className = 'gv'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Vote on ' + i.name);
      box.innerHTML = VOTES.map(function (q) { var k = q[0] > 0 ? 'up' : q[0] < 0 ? 'down' : 'maybe';
        return '<button type="button" data-gv="' + e(i.id) + '" data-val="' + q[0] + '" aria-pressed="' + (m[v] === q[0]) + '" title="' + q[2] + '">' + q[1] + ' <b>' + n[k] + '</b></button>'; }).join('') +
        (n.score >= 2 ? '<span class="pill gv-in">Group pick</span>' : '');
      row.querySelector('div').appendChild(box); });
    // the group panel: who is voting, the picks, and the split
    var acts = vis
      .map(function (i) { return { i: i, n: tally(votesOf(t.id, i.id)) }; }).filter(function (o) { return o.n.up + o.n.maybe + o.n.down; })
      .sort(function (a, b) { return b.n.score - a.n.score; }).slice(0, 3);
    // with today's conversion beside each amount (12:57Z). The panel was not drawn since that change: the comment had swallowed
    // "sec = …", so the panel stopped with an error (found 2026-12-07 10:58Z while adding invite acceptance).
    var bal = balances(t), pay = settle(bal), money = function (a, c) { return x.money(a, c, true); }, sec = document.createElement('div');
    sec.className = 'sub group'; sec.id = 'trip-group';
    sec.innerHTML = '<div class="detail-head"><h3>Together</h3><span class="g-ppl">' + ppl.map(function (p) { return '<span class="g-who' + (p.me ? ' me' : '') + '">' + e(p.name) + accepted(p, e) + '</span>'; }).join('') + '</span></div>' +
      '<div class="g-cols">' + (up ? '<div><h4>Votes</h4><label class="inline">Voting as <select id="g-voter">' + ppl.map(function (p) { return '<option value="' + e(p.who) + '"' + (p.who === v ? ' selected' : '') + '>' + e(p.name) + '</option>'; }).join('') + '</select></label>' +
      (acts.length ? '<ol class="g-picks">' + acts.map(function (o) { return '<li><b>' + e(o.i.name) + '</b> <span class="meta">👍 ' + o.n.up + ' · 🤔 ' + o.n.maybe + ' · 👎 ' + o.n.down + '</span></li>'; }).join('') + '</ol>'
        : '<p class="small">When whoever proposed a place asks the group to vote (in the Daily Itinerary), vote 👍 🤔 👎 on it. The group’s picks show here.</p>') + '</div>' : '') +
      '<div><h4>Split costs</h4>' + (bal.length ? '<ul class="g-bal">' + bal.filter(function (b) { return Math.abs(b.net) >= 0.01 || b.paid; }).map(function (b) {
          return '<li><span>' + e(nameOf(t, b.who)) + '</span><span class="meta">paid ' + e(money(b.paid, b.currency)) + '</span><b class="' + (b.net >= 0 ? 'pos' : 'neg') + '">' + (b.net >= 0 ? '+' : '−') + e(money(Math.abs(b.net), b.currency)) + '</b></li>'; }).join('') + '</ul>' +
        (pay.length ? '<ul class="g-pay">' + pay.map(function (p, k) { return '<li>' + e(nameOf(t, p.from)) + (p.from === meId() ? ' pay ' : ' pays ') + e(p.to === meId() ? 'you' : nameOf(t, p.to)) + ' <b>' + e(money(p.amount, p.currency)) + '</b> <button type="button" class="btn small ghost" data-g-settle="' + k + '">Mark paid</button></li>'; }).join('') + '</ul>'
          : '<p class="small">All square.</p>') +
        '<button type="button" class="btn small ghost" id="g-edit-split">Who paid, who shares</button>'
        : '<p class="small">Add costs to the trip and they are split evenly among ' + ppl.length + (ppl.length === 1 ? ' traveller' : ' travellers') + '. Invite friends in Edit trip.</p>') + '</div></div>';
    var log = det.querySelectorAll('.sub'); (log[log.length - 1] || det).insertAdjacentElement('afterend', sec);
    cur = { t: t, pay: pay };
    if (det.dataset.group) return; det.dataset.group = '1';   // one set of listeners on the trip panel, reading the trip drawn last
    det.addEventListener('click', function (ev) { var x = X(), t = cur.t;
      var b = ev.target.closest('[data-gv]'); if (b) { vote(t.id, b.getAttribute('data-gv'), voter[t.id] || meId(), +b.getAttribute('data-val')); x.render(); return; }
      var s = ev.target.closest('[data-g-settle]'); if (s) { var p = cur.pay[+s.getAttribute('data-g-settle')]; if (!p) return;
        x.db.settles = x.db.settles || []; x.db.settles.push({ id: x.uid(), tripId: t.id, from: p.from, to: p.to, amount: p.amount, currency: p.currency, date: x.today() }); x.save(); x.render(); return; }
      if (ev.target.closest('#g-edit-split')) splitDialog(t); });
    det.addEventListener('change', function (ev) { if (ev.target.id === 'g-voter' && votable(cur.t)) { voter[cur.t.id] = ev.target.value; X().render(); } }); }
  var cur = { t: null, pay: [] };

  // who paid and who shares, cost by cost
  function splitDialog(t) { var x = X(), e = x.esc, ppl = travellers(t), recs = costed(t);
    x.openDialog('Who paid, who shares',
      '<p class="small">Each cost is shared evenly by the ticked travellers.</p><div class="g-split">' + recs.map(function (r, k) { var s = shares(t, r).map(function (q) { return q.who; });
        return '<fieldset><legend>' + e(r.name || ((r.from || '') + ' → ' + (r.to || ''))) + ' <span class="meta">' + e(x.money(x.num(r.cost), r.currency, r.date || r.depart || true)) + '</span></legend>' +
          '<label class="inline">Paid by <select name="paid-' + k + '">' + ppl.map(function (p) { return '<option value="' + e(p.who) + '"' + (p.who === payer(r) ? ' selected' : '') + '>' + e(p.name) + '</option>'; }).join('') + '</select></label> ' +
          ppl.map(function (p) { return '<label class="inline"><input type="checkbox" name="sh-' + k + '-' + e(p.who) + '"' + (s.indexOf(p.who) >= 0 ? ' checked' : '') + '> ' + e(p.name) + '</label>'; }).join(' ') + '</fieldset>'; }).join('') + '</div>',
      function () { var f = document.getElementById('dlg-body'); recs.forEach(function (r, k) { var sel = f.querySelector('[name="paid-' + k + '"]'); if (sel) r.paidBy = sel.value;
        var on = ppl.filter(function (p) { var c = f.querySelector('[name="sh-' + k + '-' + p.who.replace(/["\\]/g, '') + '"]'); return c && c.checked; });
        r.split = on.length === ppl.length ? [] : on.map(function (p) { return { who: p.who, share: 1 }; }); if (!r.split.length) delete r.split; }); }); }

  TA.tripHooks.push(draw);
  TA.group = { votable: votable, VOTE_CATS: VOTE_CATS, vote: vote, votesOf: votesOf,  travellers: travellers, balances: balances, settle: settle, tally: tally };
})();
