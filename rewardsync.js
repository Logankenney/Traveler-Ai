// Traveler Ai: rewards kept up to date from the programs (Logan 2026-12-12 09:37Z, "AwardWallet connect + email backup").
// Signed in, a travel profile links its AwardWallet account once and the reward-sync function copies each program's points,
// status and expiry into Rewards & bookings accounts. Any program can also be filled from one of its own emails: the email
// is read here, in the browser, only what was found is shown for the traveller to check, and the email is never kept or sent.
(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext) return;
  var DEMO = typeof window.TA_DEMO === 'function', X = function () { return TA.ext(); }, esc = function (s) { return X().esc(s); };
  var st = { prof: '', at: 0, links: {}, rows: {}, busy: '', note: '' }, PID = /^[a-z0-9][a-z0-9-]{0,39}$/, DAY = 864e5;
  function A() { return TA.account; }
  function pid() { try { var a = TA.profiles && TA.profiles.active(); a = a && typeof a === 'object' ? a.id : a; return PID.test(a || '') ? a : 'me'; } catch (e) { return 'me'; } }
  function signed() { return !DEMO && !!(A() && A().on && A().on() && (window.TA_ACCOUNT || {}).url); }
  function withToken(fn) { return A().fresh().then(function (s) { if (!s) throw new Error('Sign in first.'); return fn(s.token); }); }
  function rpc(name, body) { return withToken(function (t) { return A().call('/rest/v1/rpc/' + name, { method: 'POST', body: body }, t); }); }
  function fn(action) { return withToken(function (t) { return A().call('/functions/v1/reward-sync', { method: 'POST', body: { action: action, profile: pid() } }, t); }); }
  function redraw() { if (TA.traveler && TA.traveler.redraw) TA.traveler.redraw(); }
  function ago(iso) { var m = Math.round((Date.now() - Date.parse(iso)) / 6e4); return !(m >= 0) ? '' : m < 2 ? 'just now' : m < 90 ? m + ' min ago' : m < 2160 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago'; }

  // ---- the link's state, read once a minute at most, per profile -------------------------------------------------------
  function load(force) { var p = pid(); if (!signed() || (!force && st.prof === p && Date.now() - st.at < 6e4)) return Promise.resolve();
    st.prof = p; st.at = Date.now();
    return rpc('ta_reward_sync_state', { p_profile: p }).then(function (d) { if (p !== pid() || !d) return; st.links = {}; st.rows = {};
      (d.links || []).forEach(function (l) { st.links[l.provider] = l; }); (d.rows || []).forEach(function (r) { st.rows[r.id] = r; });
      var aw = st.links.awardwallet; if (aw && aw.state === 'linked' && (!aw.last_sync || Date.now() - Date.parse(aw.last_sync) > DAY / 2)) sync(true); else redraw(); },
      function () { st.at = 0; }); }
  function sync(quiet) { if (st.busy) return; st.busy = 'sync'; if (!quiet) redraw();
    fn('sync').then(function (r) { st.busy = ''; st.note = r && r.on === false ? '' : r && r.why === 'recent' ? 'Synced a few minutes ago. Try again shortly.' : r && r.programs != null ? 'Synced ' + r.programs + ' program' + (r.programs === 1 ? '' : 's') + ' from AwardWallet.' : '';
      if (TA.rewards && TA.rewards.refresh) TA.rewards.refresh(); return load(true); }, function (e) { st.busy = ''; st.note = quiet ? '' : e.message; redraw(); }); }

  // ---- the bar above the programs --------------------------------------------------------------------------------------
  function bar() { load(); var aw = st.links.awardwallet, linked = aw && aw.state === 'linked', b = function (a, t, cls) { return '<button type="button" class="btn small' + (cls || ' ghost') + '" data-tp="' + a + '"' + (st.busy ? ' disabled' : '') + '>' + t + '</button>'; };
    var line = !signed() ? 'Sign in to keep points, status and expiry up to date from AwardWallet.'
      : linked ? 'Linked to AwardWallet' + (aw.last_sync ? ' · synced ' + esc(ago(aw.last_sync)) + (aw.last_count != null ? ', ' + aw.last_count + ' program' + (aw.last_count === 1 ? '' : 's') : '') : '') + (aw.last_error ? ' · <b class="tp-warn">' + esc(aw.last_error) + '</b>' : '')
      : aw && aw.state === 'pending' ? 'Waiting for you to approve the link on AwardWallet.' : 'Link AwardWallet once and your programs’ points, status and expiry come in by themselves. AwardWallet never shares your passwords with us.';
    return '<div class="tp-rsync"><p class="small"><b>Keep them up to date.</b> ' + line + (st.note ? '<br>' + esc(st.note) : '') + '</p><div class="acts">' +
      (signed() ? (linked ? b('rs-sync', st.busy === 'sync' ? 'Syncing…' : 'Sync now', ' ') + b('rs-unlink', 'Unlink') : b('rs-link', st.busy === 'link' ? 'Opening AwardWallet…' : 'Link AwardWallet', ' ')) : '') +
      b('rs-email', 'Fill from an email') + '</div></div>'; }
  function tag(r) { var s = st.rows[r.id]; if (!s || !s.src) return ''; return (s.src === 'awardwallet' ? 'from AwardWallet' : 'from an email') + (s.synced_at ? ' ' + esc(ago(s.synced_at)) : ''); }

  // ---- the email backup: read one of the program's own emails in this browser -------------------------------------------
  var DOMAINS = { 'hilton.com': 'Hilton Honors', 'hiltonhonors.com': 'Hilton Honors', 'marriott.com': 'Marriott Bonvoy', 'hyatt.com': 'World of Hyatt', 'ihg.com': 'IHG One Rewards',
    'wyndhamhotels.com': 'Wyndham Rewards', 'choicehotels.com': 'Choice Privileges', 'accor.com': 'Accor ALL', 'bestwestern.com': 'Best Western Rewards', 'radissonhotels.com': 'Radisson Rewards',
    'sonesta.com': 'Sonesta Travel Pass', 'omnihotels.com': 'Omni Select Guest', 'shangri-la.com': 'Shangri-La Circle', 'ghadiscovery.com': 'GHA Discovery', 'melia.com': 'Meliá Rewards',
    'mgmresorts.com': 'MGM Rewards', 'caesars.com': 'Caesars Rewards', 'delta.com': 'Delta SkyMiles', 'united.com': 'United MileagePlus', 'aa.com': 'American AAdvantage',
    'southwest.com': 'Southwest Rapid Rewards', 'alaskaair.com': 'Alaska Mileage Plan', 'jetblue.com': 'JetBlue TrueBlue', 'aircanada.com': 'Air Canada Aeroplan', 'aeroplan.com': 'Air Canada Aeroplan',
    'britishairways.com': 'British Airways Club', 'virginatlantic.com': 'Virgin Atlantic Flying Club', 'flyingblue.com': 'Flying Blue (Air France-KLM)', 'miles-and-more.com': 'Miles & More (Lufthansa)',
    'emirates.com': 'Emirates Skywards', 'qatarairways.com': 'Qatar Privilege Club', 'etihad.com': 'Etihad Guest', 'turkishairlines.com': 'Turkish Miles&Smiles', 'singaporeair.com': 'Singapore KrisFlyer',
    'cathaypacific.com': 'Cathay Asia Miles', 'qantas.com': 'Qantas Frequent Flyer', 'lifemiles.com': 'Avianca LifeMiles', 'amtrak.com': 'Amtrak Guest Rewards', 'hertz.com': 'Hertz Gold Plus Rewards',
    'nationalcar.com': 'National Emerald Club', 'enterprise.com': 'Enterprise Plus', 'avis.com': 'Avis Preferred', 'sixt.com': 'Sixt Advantage', 'royalcaribbean.com': 'Royal Caribbean Crown & Anchor',
    'carnival.com': 'Carnival VIFP', 'ncl.com': 'Norwegian Latitudes', 'chase.com': 'Chase Ultimate Rewards', 'americanexpress.com': 'Amex Membership Rewards', 'capitalone.com': 'Capital One Miles',
    'citi.com': 'Citi ThankYou', 'bilt.com': 'Bilt Rewards' };
  var TIERS = 'Lifetime Diamond|Diamond Elite|Diamond|Titanium Elite|Titanium|Ambassador|Platinum Elite|Platinum Medallion|Platinum Pro|Platinum|Gold Elite|Gold Medallion|Gold|Silver Elite|Silver Medallion|Silver|Diamond Medallion|Globalist|Explorist|Discoverist|Club Elite|Spire Elite|MVP Gold 100K|MVP Gold 75K|MVP Gold|MVP|A-List Preferred|A-List|Mosaic|Executive Platinum|Premier 1K|Premier Platinum|Premier Gold|Premier Silver|Emerald|Sapphire|Ruby|Blue|Member';
  var MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function catalog() { return TA.rewards && TA.rewards.catalog ? TA.rewards.catalog() : []; }
  function num(s) { var n = +String(s).replace(/[,.\s](?=\d{3}\b)/g, ''); return isFinite(n) && n >= 0 && n <= 1e9 ? Math.round(n) : null; }
  function isoOf(s) { var m = String(s).match(/(\d{4})-(\d{1,2})-(\d{1,2})/), p = function (y, mo, d) { return y > 1990 && y < 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0') : ''; };
    if (m) return p(+m[1], +m[2], +m[3]);
    if ((m = String(s).match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2}),? (\d{4})/i))) return p(+m[3], MON[m[1].toLowerCase()], +m[2]);
    if ((m = String(s).match(/\b(\d{1,2}) (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{4})/i))) return p(+m[3], MON[m[2].toLowerCase()], +m[1]);
    if ((m = String(s).match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/))) return p(+m[3], +m[1], +m[2]);
    return ''; }
  function program(text) { var from = (text.match(/^(?:from|reply-to|sender):.*?@([a-z0-9.-]+\.[a-z]{2,})/im) || text.match(/@((?:[a-z0-9-]+\.)*[a-z0-9-]+\.[a-z]{2,})\b/i) || [])[1] || '';
    from = from.toLowerCase(); var labels = from.split('.').slice(0, -1);
    for (var d in DOMAINS) { var base = d.split('.')[0]; if (from === d || from.slice(-d.length - 1) === '.' + d || (base.length > 3 && labels.some(function (l) { return l === base || l.slice(-base.length - 1) === '-' + base; }))) return DOMAINS[d]; }
    var low = text.toLowerCase(), best = '', names = catalog(); if (!names.length) names = [['', Object.keys(DOMAINS).map(function (k) { return DOMAINS[k]; })]];
    names.forEach(function (g) { g[1].forEach(function (n) { var core = n.replace(/\s*\(.*\)$/, '').toLowerCase(); if (low.indexOf(core) >= 0 && core.length > best.length) best = n; }); });
    return best; }
  // what one email says: the program, its points or miles, the status, the Rewards Number (never a masked one) and expiry
  function parse(text) { var raw = String(text || '').slice(0, 200000), who = (raw.match(/^(?:from|reply-to|sender):.*$/im) || [''])[0]; text = raw.replace(/=\r?\n/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ').slice(0, 200000);
    var o = { name: program(who + '\n' + text), bal: null, unit: '', tier: '', member: '', exp: '' }, m;
    m = text.match(/(points?|miles?|nights?)\s*balance\s*(?:is|of)?\s*[:\-]?\s*([\d][\d,.\s]{0,13}\d|\d)/i)
      || text.match(/(?:balance|you have|available|total)\D{0,40}?([\d][\d,.]{0,13}\d|\d)\s*(?:[A-Z][A-Za-z]+\s)?(points?|miles?|nights?)\b/i)
      || text.match(/([\d][\d,.]{2,13}\d)\s*(?:[A-Z][A-Za-z]+\s)?(points?|miles?)\s*(?:balance|available)/i);
    if (m) { var unitFirst = /^(points?|miles?|nights?)$/i.test(m[1]), n = num(unitFirst ? m[2] : m[1]); if (n != null) { o.bal = n; o.unit = (unitFirst ? m[1] : m[2]).toLowerCase().replace(/s?$/, 's'); } }
    m = text.match(new RegExp('(?:status|tier|elite level|member level|membership level)\\s*(?:is|:|-)?\\s*(' + TIERS + ')\\b', 'i')) || text.match(new RegExp('\\b(' + TIERS + ')\\s+(?:status|member|elite)\\b', 'i'));
    if (m) o.tier = m[1].replace(/\b\w/g, function (c) { return c.toUpperCase(); }).slice(0, 30);
    m = text.match(/(?:member(?:ship)?|account|rewards|loyalty|honors|bonvoy|skymiles|aadvantage|mileageplus|frequent flyer)\s*(?:number|no\.?|#|id)\s*(?:is|:|-)?\s*([A-Z0-9]{5,16})\b/i);
    if (m && /\d/.test(m[1]) && !/[x*•]{2}/i.test(m[1])) { var d = m[1].replace(/\D/g, ''); if (!(d.length >= 13 && TA.rewards && TA.rewards.cardLike && TA.rewards.cardLike(d))) o.member = m[1].toUpperCase(); }
    m = text.match(/expir(?:e|es|ing|ation)(?: date)?\D{0,40}?((?:\d{4}-\d{1,2}-\d{1,2})|(?:[A-Z][a-z]{2,8}\.? \d{1,2},? \d{4})|(?:\d{1,2} [A-Z][a-z]{2,8}\.? \d{4})|(?:\d{1,2}\/\d{1,2}\/\d{4}))/);
    if (m) o.exp = isoOf(m[1]);
    return o.name || o.bal != null ? o : null; }

  function emailDialog() { var x = X();
    x.openDialog('Fill from an email',
      '<p class="small">Paste one of the program’s own emails, such as a monthly statement or a points update, or open a saved email (.eml or .txt). It is read here, on this device; only the program, points, status, Rewards Number and expiry are kept, never the email.</p>' +
      x.field('mail', 'The email', 'textarea', '') + '<label class="field">Or open a saved email<input name="mailfile" type="file" accept=".eml,.txt,.html,.htm,message/rfc822,text/plain,text/html"></label>' +
      '<div data-rs-found class="small" aria-live="polite"></div>',
      function (o) { var f = parse(o.mail); if (!f) return 'No rewards program or balance found in that email.'; if (!f.name) return 'Which program is it? Paste an email that names the program.';
        var rec = TA.rewards && TA.rewards.upsert ? TA.rewards.upsert({ name: f.name, bal: f.bal, unit: f.unit, tier: f.tier, member: f.member, exp: f.exp }) : null;
        if (!rec) return 'Could not keep it. Try again.';
        st.rows[rec.id] = { id: rec.id, src: 'email', synced_at: new Date().toISOString() }; st.note = 'Filled ' + f.name + ' from an email.';
        if (signed()) rpc('ta_rewards_from_email', { p_profile: pid(), p_ids: [rec.id], p_names: [f.name] }).catch(function () { });
        if (window.TA_HOOK && window.TA_HOOK.event && !DEMO) { try { window.TA_HOOK.event('rewards_email', { profile: pid(), program: f.name }); } catch (e) { } }
        redraw(); return null; });
    var ta = document.querySelector('#dlg-form [name="mail"]'), file = document.querySelector('#dlg-form [name="mailfile"]'), out = document.querySelector('[data-rs-found]');
    var show = function () { var f = parse(ta.value); out.innerHTML = !ta.value.trim() ? '' : !f ? 'Nothing found yet.' : 'Found: ' + [f.name ? '<b>' + esc(f.name) + '</b>' : 'program not named', f.bal != null ? f.bal.toLocaleString() + ' ' + esc(f.unit) : '',
      f.tier ? esc(f.tier) + ' status' : '', f.member ? 'Rewards Number •••• ' + esc(f.member.slice(-4)) : '', f.exp ? 'expires ' + esc(f.exp) : ''].filter(Boolean).join(' · '); };
    if (ta) { ta.setAttribute('rows', '8'); ta.addEventListener('input', show); }
    if (file) file.addEventListener('change', function () { var f = file.files && file.files[0]; if (!f || f.size > 2e6) { out.textContent = f ? 'That file is too large.' : ''; return; }
      f.text().then(function (t) { ta.value = t; show(); }); });
    var ok = document.getElementById('dlg-ok'); if (ok) ok.textContent = 'Keep these'; }

  function act(a) { if (a === 'rs-email') return emailDialog();
    if (!signed()) return;
    if (a === 'rs-sync') return sync(false);
    if (a === 'rs-link') { st.busy = 'link'; redraw();
      fn('link').then(function (r) { st.busy = ''; if (r && r.on === false) { st.note = 'Linking AwardWallet is coming soon.'; redraw(); return; } if (r && r.url) location.assign(r.url); },
        function (e) { st.busy = ''; st.note = e.message; redraw(); }); return; }
    if (a === 'rs-unlink' && window.confirm('Unlink AwardWallet? Your programs stay here; they just stop updating by themselves.')) {
      fn('unlink').then(function () { st.note = 'Unlinked. Your programs stay here.'; return load(true); }, function (e) { st.note = e.message; redraw(); }); } }

  // back from AwardWallet: ?aw=linked|failed|expired, then tidy the address
  (function () { var m = location.search.match(/[?&]aw=(linked|failed|expired)\b/); if (!m) return;
    st.note = m[1] === 'linked' ? 'AwardWallet is linked. Your programs are coming in.' : m[1] === 'expired' ? 'That link took too long. Press Link AwardWallet again.' : 'AwardWallet did not link. Try again.';
    try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { } })();

  TA.rewardSync = { bar: bar, tag: tag, act: act, parse: parse, refresh: function () { return load(true); } };
})();
