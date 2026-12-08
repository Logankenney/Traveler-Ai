// Traveler Profile (Logan 2026-12-05: "build in a Traveler Profile which then track all confirmed travel to the user and
// allow the user to become friends with other users, allow the user to create a handle, attach social media too and decide
// what information they make public or privately viewable to the community"; 01:45Z: "a feature in the traveler profile
// to toggle between mi (default) and km").
//
// One Traveler Profile per travel profile on this device (TravelerAi.profiles), kept in localStorage `ta.traveler`.
// Confirmed travel is worked out from the log every time it is read, never stored: a journey whose date has passed
// (phase 'past') and a trip that has ended. Each field (name, bio, home city, socials, stats, places, badges, past trips,
// upcoming trips, friends) is Public, Friends or Only me. What another traveller sees is a card made on this device from
// the fields they may see, so a private field never leaves it. Upcoming trips are Only me until changed, and even for
// friends show the destination and month, never the dates.
//
// No sign-in is needed: a card goes out as a link (#traveler/@handle?card=...) and a friend is a card you saved. When the
// account service is turned on (account-config.js) and you are signed in, the profile is published under its handle,
// handles are checked for uniqueness, and friend requests are sent and accepted by handle; the database keeps each
// card to the people allowed to see it (supabase/migrations). Trip invites (the trip form's email invite) are
// recorded here through TravelerAi.traveler.invite() so an accepted invite can become a friend with shared travel.
(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext) return;
  var root = document.getElementById('traveler-root'); if (!root) return;
  var DEMO = typeof window.TA_DEMO === 'function', HOOK = DEMO ? null : (window.TA_HOOK || null);
  var KEY = 'ta.traveler', UKEY = 'ta.units', MAX_PAPERS = 60, X = function () { return TA.ext(); }, esc = function (s) { return X().esc(s); };
  var HANDLE = /^(?!.*\.\.)(?!\.)(?!.*\.$)[a-z0-9_.]{3,24}$/, RESERVED = /^(admin|administrator|support|help|traveler|travelerai|traveler_ai|rova|staff|official|root|system|me|you|null|undefined|about|privacy|security)$/;
  // profile pictures (Logan 2026-12-07 11:59Z "a profile picture upload feature for each account profile, it will be displayed
  // to everyone"): a square JPEG made on this device (so no camera or location data goes up), kept in the public avatars
  // bucket under the account's own folder; an older picture is never removed, a new one is a new file
  var PIC = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[a-z0-9][a-z0-9-]{0,39}-\d{10,14}\.jpg$/;
  function picUrl(p) { var C = window.TA_ACCOUNT || {}; return C.url && PIC.test(p || '') ? C.url + '/storage/v1/object/public/avatars/' + p : ''; }
  function avatar(c, fallback) { var u = c && picUrl(c.p); return u ? '<img class="tp-pic" src="' + esc(u) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : esc((c && c.e) || fallback || '🧭'); }
  var NUMBERISH = /(?:\d[ \-]?){6,}\d|\b[A-Za-z]{1,3}\d{5,9}\b/;   // a run of seven or more digits, or letters then digits: a document or membership number
  var LEVELS = [{ id: 'public', label: 'Public', icon: '🌍' }, { id: 'friends', label: 'Friends', icon: '🤝' }, { id: 'private', label: 'Only me', icon: '🔒' }];
  var FIELDS = [['name', 'Name and picture', 'public'], ['bio', 'Bio', 'public'], ['home', 'Home city', 'friends'], ['socials', 'Social links', 'public'],
    ['stats', 'Travel stats', 'public'], ['places', 'Countries and cities', 'public'], ['badges', 'Badges', 'public'], ['trips', 'Past trips', 'friends'],
    ['upcoming', 'Upcoming trips (destination and month only)', 'private'], ['friends', 'Friends list', 'friends']];
  // social networks: a handle (or the page address) is kept; the link is made from it
  var SOCIAL = [
    ['instagram', 'Instagram', 'https://instagram.com/', /^[a-z0-9_.]{1,30}$/i], ['tiktok', 'TikTok', 'https://www.tiktok.com/@', /^[a-z0-9_.]{2,24}$/i],
    ['x', 'X', 'https://x.com/', /^[a-z0-9_]{1,15}$/i], ['threads', 'Threads', 'https://www.threads.net/@', /^[a-z0-9_.]{1,30}$/i],
    ['youtube', 'YouTube', 'https://www.youtube.com/@', /^[a-z0-9_.-]{3,30}$/i], ['facebook', 'Facebook', 'https://www.facebook.com/', /^[a-z0-9.]{5,50}$/i],
    ['strava', 'Strava', 'https://www.strava.com/athletes/', /^[a-z0-9_-]{1,40}$/i], ['linkedin', 'LinkedIn', 'https://www.linkedin.com/in/', /^[a-z0-9-]{3,100}$/i],
    ['website', 'Website', '', /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s<>"']{0,200})?$/i]];
  var EMOJI = ['🧭', '✈️', '🌍', '🏔️', '🏝️', '🚆', '⛵', '🚲', '🚗', '🥾', '🗺️', '📸', '🎒', '🌸', '🦘', '🐧'];

  // ---- storage ------------------------------------------------------------------------------------------------------
  var all = (function () { try { var x = JSON.parse(localStorage.getItem(KEY)); if (x && typeof x === 'object' && x.byProfile) return x; } catch (e) { /* a new store */ } return { version: 1, byProfile: {} }; })();
  function pid() { try { var a = TA.profiles && TA.profiles.active(); return typeof a === 'string' && a ? a : 'me'; } catch (e) { return 'me'; } }
  function blank() { var p = (TA.profiles && TA.profiles.current && TA.profiles.current()) || {}, vis = {};
    FIELDS.forEach(function (f) { vis[f[0]] = f[2]; });
    return { handle: '', name: p.name && p.name !== 'My travels' ? p.name : '', emoji: p.emoji || '🧭', bio: '', home: p.homeCity || '', socials: {}, vis: vis, friends: [], invites: [], created: '', updated: '' }; }
  function me() { var id = pid(), t = all.byProfile[id]; if (!t) t = all.byProfile[id] = blank();
    FIELDS.forEach(function (f) { if (!t.vis || !LEVELS.some(function (l) { return l.id === t.vis[f[0]]; })) { t.vis = t.vis || {}; t.vis[f[0]] = f[2]; } });
    t.friends = Array.isArray(t.friends) ? t.friends : []; t.invites = Array.isArray(t.invites) ? t.invites : []; t.stamps = Array.isArray(t.stamps) ? t.stamps : []; t.papers = Array.isArray(t.papers) ? t.papers : []; t.socials = t.socials || {}; return t; }
  function store(event, detail) {
    var t = me(), now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'); t.updated = now; if (!t.created) t.created = now;
    if (!DEMO) { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* private mode: kept for this visit */ } }
    if (HOOK && HOOK.event && event) { try { HOOK.event(event, Object.assign({ profile: pid(), handle: t.handle || '' }, detail || {})); } catch (e) { /* a sync fault never stops the app */ } }
    cloud.publish();
  }

  // ---- Rewards & bookings accounts (#traveler/accounts; Logan 2026-12-07 07:40Z: "lets add a rewards and accounts portion to
  // the user profile ... make a rewards and bookings accounts link"; 07:42Z: "create rewards with sub tabs for airlines, trains,
  // hotels, Airbnb (and others vrbo etc) and other recommended ... for the booking sites, add all popular linking accounts").
  // Rewards programs by kind (a tab each) and the sites a traveller books on (the popular ones added in one press), for each
  // travel profile. Kept on this device only (ta.rewards): never on a card, never in the account, never sent. No password
  // and no card number is ever kept: a number that is a payment card's is refused. Each record is stamped with the profile in
  // use and its time; nothing is deleted (Archive hides it, Restore brings it back).
  var RKEY = 'ta.rewards', RTABS = [
    ['Airlines', '✈️', ['Delta SkyMiles', 'United MileagePlus', 'American AAdvantage', 'Southwest Rapid Rewards', 'Alaska Mileage Plan', 'JetBlue TrueBlue', 'Hawaiian Miles', 'Air Canada Aeroplan', 'British Airways Club', 'Virgin Atlantic Flying Club',
      'Flying Blue (Air France-KLM)', 'Miles & More (Lufthansa)', 'Emirates Skywards', 'Qatar Privilege Club', 'Etihad Guest', 'Turkish Miles&Smiles', 'Singapore KrisFlyer', 'Cathay Asia Miles', 'ANA Mileage Club', 'JAL Mileage Bank', 'Qantas Frequent Flyer', 'Avianca LifeMiles']],
    ['Trains', '🚆', ['Amtrak Guest Rewards', 'VIA Préférence', 'Eurostar Club', 'SNCF Avantage', 'Deutsche Bahn BahnBonus', 'Trenitalia CartaFRECCIA', 'Italo Più', 'Renfe Más', 'SBB', 'JR East JRE POINT', 'Brightline']],
    ['Hotels', '🏨', ['Marriott Bonvoy', 'Hilton Honors', 'World of Hyatt', 'IHG One Rewards', 'Accor ALL', 'Wyndham Rewards', 'Choice Privileges', 'Best Western Rewards', 'Radisson Rewards', 'GHA Discovery', 'Leaders Club', 'Omni Select Guest',
      'Sonesta Travel Pass', 'Shangri-La Circle', 'Preferred I Prefer', 'Loews', 'Four Seasons', 'Mandarin Oriental Fans of M.O.', 'Rosewood', 'Small Luxury Hotels (SLH Club)', 'Drury Rewards', 'Red Roof RediRewards', 'Meliá Rewards', 'NH Discovery', 'MGM Rewards', 'Caesars Rewards']],
    ['Vacation rentals', '🏡', ['Airbnb', 'Vrbo (One Key)', 'Expedia One Key', 'Hotels.com One Key', 'Booking.com Genius', 'Marriott Homes & Villas', 'Plum Guide', 'Evolve', 'Sonder']],
    ['Car rental', '🚗', ['Hertz Gold Plus Rewards', 'National Emerald Club', 'Enterprise Plus', 'Avis Preferred', 'Budget Fastbreak', 'Sixt Advantage', 'Alamo Insiders', 'Turo']],
    ['Cruises', '🛳️', ['Royal Caribbean Crown & Anchor', 'Carnival VIFP', 'Norwegian Latitudes', 'Celebrity Captain’s Club', 'Princess Captain’s Circle', 'MSC Voyagers Club', 'Disney Castaway Club', 'Viking']],
    ['Security Programs', '🛡️', ['Priority Pass', 'CLEAR', 'TSA PreCheck', 'Global Entry', 'NEXUS', 'SENTRI', 'Mobile Passport Control', 'APEC Business Travel Card']]],   // Logan 2026-12-08 02:44Z: "change this to Security Programs"
    // card points are their own tab beside Rewards and Booking accounts (Logan 2026-12-07 08:03Z: "move card rewards to a seperate tab")
    CARD = ['Card points', '💳', ['Chase Ultimate Rewards', 'Amex Membership Rewards', 'Capital One Miles', 'Citi ThankYou', 'Bilt Rewards', 'Wells Fargo Rewards',
      'Discover Cashback Bonus', 'Bank of America Travel Rewards', 'U.S. Bank Altitude', 'Barclays Arrival', 'Brex Rewards', 'Amazon Prime Rewards']],
    ATABS = [['rewards', 'Rewards', '🎟'], ['cards', 'Card points', '💳'], ['booking', 'Booking accounts', '🧳']],
    RBOOK = [
    ['Stays', [['Booking.com', 'https://www.booking.com'], ['Expedia', 'https://www.expedia.com'], ['Hotels.com', 'https://www.hotels.com'], ['Airbnb', 'https://www.airbnb.com'], ['Vrbo', 'https://www.vrbo.com'], ['Agoda', 'https://www.agoda.com'],
      ['Trip.com', 'https://www.trip.com'], ['Priceline', 'https://www.priceline.com'], ['Hostelworld', 'https://www.hostelworld.com'], ['Hopper', 'https://www.hopper.com']]],
    // the hotel brands' own accounts, in the Stays chips' manner (Logan 2026-12-08 02:31Z: "add Hilton Honors, Marriot Bonvoy, and all other popular hotel brands")
    ['Hotel brands', [['Hilton Honors', 'https://www.hilton.com'], ['Marriott Bonvoy', 'https://www.marriott.com'], ['World of Hyatt', 'https://www.hyatt.com'], ['IHG One Rewards', 'https://www.ihg.com'], ['Wyndham Rewards', 'https://www.wyndhamhotels.com'],
      ['Choice Privileges', 'https://www.choicehotels.com'], ['Accor ALL', 'https://all.accor.com'], ['Best Western Rewards', 'https://www.bestwestern.com'], ['Radisson Rewards', 'https://www.radissonhotels.com'], ['Sonesta Travel Pass', 'https://www.sonesta.com'],
      ['Omni Select Guest', 'https://www.omnihotels.com'], ['Four Seasons', 'https://www.fourseasons.com'], ['Loews', 'https://www.loewshotels.com'], ['Shangri-La Circle', 'https://www.shangri-la.com'], ['GHA Discovery', 'https://www.ghadiscovery.com'],
      ['Preferred I Prefer', 'https://preferredhotels.com'], ['Leaders Club', 'https://www.lhw.com'], ['Mandarin Oriental', 'https://www.mandarinoriental.com'], ['Rosewood', 'https://www.rosewoodhotels.com'], ['Small Luxury Hotels', 'https://slh.com'],
      ['Drury Rewards', 'https://www.druryhotels.com'], ['Red Roof RediRewards', 'https://www.redroof.com'], ['Meliá Rewards', 'https://www.melia.com'], ['NH Discovery', 'https://www.nh-hotels.com'], ['MGM Rewards', 'https://www.mgmresorts.com'], ['Caesars Rewards', 'https://www.caesars.com']]],
    ['Flights', [['Google Flights', 'https://www.google.com/travel/flights'], ['Kayak', 'https://www.kayak.com'], ['Skyscanner', 'https://www.skyscanner.com'], ['Momondo', 'https://www.momondo.com'], ['Kiwi.com', 'https://www.kiwi.com'], ['Going', 'https://www.going.com']]],
    ['Trains and buses', [['Trainline', 'https://www.thetrainline.com'], ['Omio', 'https://www.omio.com'], ['Rail Europe', 'https://www.raileurope.com'], ['Amtrak', 'https://www.amtrak.com'], ['FlixBus', 'https://www.flixbus.com'], ['12Go', 'https://12go.asia']]],
    ['Cars', [['Rentalcars.com', 'https://www.rentalcars.com'], ['Turo', 'https://turo.com'], ['Discover Cars', 'https://www.discovercars.com'], ['Getaround', 'https://www.getaround.com']]],
    ['Restaurants', [['OpenTable', 'https://www.opentable.com'], ['Resy', 'https://resy.com'], ['Tock', 'https://www.exploretock.com'], ['SevenRooms', 'https://sevenrooms.com'], ['TheFork', 'https://www.thefork.com']]],
    ['Tours and activities', [['Viator', 'https://www.viator.com'], ['GetYourGuide', 'https://www.getyourguide.com'], ['Klook', 'https://www.klook.com'], ['Airbnb Experiences', 'https://www.airbnb.com/s/experiences'], ['Tiqets', 'https://www.tiqets.com'], ['Headout', 'https://www.headout.com']]],
    ['Trip planning', [['TripIt', 'https://www.tripit.com'], ['Tripadvisor', 'https://www.tripadvisor.com'], ['Wanderlog', 'https://wanderlog.com'], ['Google Travel', 'https://www.google.com/travel']]]],
    rAll = (function () { try { var x = JSON.parse(localStorage.getItem(RKEY)); if (x && x.byProfile) return x; } catch (e) { /* a new store */ } return { version: 1, byProfile: {} }; })(), rArch = false, aTab = 'rewards', rTab = 'Airlines';
  function rList() { var id = pid(); return Array.isArray(rAll.byProfile[id]) ? rAll.byProfile[id] : (rAll.byProfile[id] = []); }
  function rSave() { if (!DEMO) { try { localStorage.setItem(RKEY, JSON.stringify(rAll)); } catch (e) { /* private mode: kept for this visit */ } } draw(); }
  // Kept with the account when signed in (Logan 2026-12-08 02:36Z: "store Rewards Number, Username, Password, Status and Points
  // within the profile details"; 02:39Z: "every traveler ... via database ... only me"). Each save goes up; on sign-in the
  // account's rows come down and the newer copy of each wins; a row the account lacks goes up. A password is never kept on
  // this device or sent readable: seal() locks it here to the owner's public key (RSA-OAEP, SHA-256; account-config.js
  // `vault`), the account keeps only that sealed text, and nothing gives it back to the traveller.
  var rPulled = {};
  function rRow(r) { return { id: r.id, kind: r.kind, name: r.name, cat: r.cat || '', member: r.member || '', username: r.username || '', tier: r.tier || '', bal: r.bal === '' || r.bal == null ? '' : String(r.bal),
    unit: r.unit || '', exp: r.exp || '', note: r.note || '', archived: !!r.archived }; }
  function rPush(recs, secrets) { if (!cloud.ready() || !recs.length) return Promise.resolve(null);
    return cloud.rewardsPut(recs.map(function (r) { var o = rRow(r), sx = secrets && secrets[r.id]; if (sx) { o.secret = sx.secret; o.secret_key = sx.key; } return o; })); }
  function rPull(force) { var id = pid(); if (!cloud.ready() || (rPulled[id] && !force)) return; rPulled[id] = true;
    cloud.rewardsMine().then(function (rows) { if (id !== pid() || !Array.isArray(rows)) return; var L = rList(), seen = {}, up = [], changed = false;
      rows.forEach(function (w) { if (!w || !w.id) return; seen[w.id] = 1; var r = L.filter(function (q) { return q.id === w.id; })[0], srv = Date.parse(w.updated || '') || 0;
        var take = function (t) { Object.assign(t, { kind: w.kind, name: w.name, cat: w.cat || '', member: w.member || '', username: w.username || '', tier: w.tier || '', bal: w.bal == null ? '' : +w.bal, unit: w.unit || '',
          exp: w.exp || '', note: w.note || '', archived: !!w.archived, hasSecret: !!w.has_secret, at: (w.updated || rNow()).replace(/\.\d+/, '').replace(/\+00:00$/, 'Z'), by: id }); };
        if (!r) { r = { id: w.id, added: w.added || rNow() }; take(r); L.push(r); changed = true; }
        else if (srv > (Date.parse(r.at || '') || 0) + 1500) { take(r); changed = true; }
        else { if (!!r.hasSecret !== !!w.has_secret) { r.hasSecret = !!w.has_secret; changed = true; } if ((Date.parse(r.at || '') || 0) > srv + 1500) up.push(r); } });
      L.forEach(function (r) { if (!seen[r.id]) up.push(r); });
      if (up.length) rPush(up).catch(function () { /* goes up on the next save or visit */ });
      if (changed) rSave(); }, function () { rPulled[id] = false; }); }
  function b64(buf) { var b = new Uint8Array(buf), t = ''; for (var i = 0; i < b.length; i++) t += String.fromCharCode(b[i]); return btoa(t); }
  function seal(text) { var v = cloud.vault(); if (!v) return Promise.reject(new Error('Passwords cannot be kept yet.'));
    var raw = Uint8Array.from(atob(v.spki), function (c) { return c.charCodeAt(0); });
    return window.crypto.subtle.importKey('spki', raw, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
      .then(function (k) { return window.crypto.subtle.encrypt({ name: 'RSA-OAEP' }, k, new TextEncoder().encode(text)); })
      .then(function (ct) { return { secret: b64(ct), key: v.id }; }); }
  function rNow() { return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'); }
  function siteUrl(n) { var u = ''; RBOOK.forEach(function (g) { g[1].forEach(function (s) { if (s[0] === n) u = s[1]; }); }); return u; }
  function luhn(d) { var s = 0; for (var i = 0; i < d.length; i++) { var n = +d[d.length - 1 - i]; if (i % 2) { n *= 2; if (n > 9) n -= 9; } s += n; } return s % 10 === 0; }
  function soon(d) { return !!d && (new Date(d + 'T12:00:00') - new Date()) / 864e5 <= 90; }
  function acctRow(r) { var url = r.kind === 'booking' ? siteUrl(r.name) : '';
    return '<div class="row tp-acct' + (r.archived ? ' is-arch' : '') + '"><div><span class="title">' + esc(r.name) + '</span>' + (r.tier ? ' <span class="pill current">' + esc(r.tier) + '</span>' : '') +
      '<br><span class="meta">' + [r.kind === 'booking' ? esc(r.cat || '') : '', r.bal ? (+r.bal).toLocaleString() + ' ' + esc(r.unit || 'points') : '', r.exp ? (soon(r.exp) ? '<b class="tp-warn">expires ' : 'expires ') + esc(X().fmtDate(r.exp)) + (soon(r.exp) ? '</b>' : '') : '',
        r.member ? '•••• ' + esc(String(r.member).slice(-4)) : '', r.kind === 'reward' && r.username ? esc(r.username) : '', r.hasSecret ? 'password kept' : '', r.note ? esc(r.note) : ''].filter(Boolean).join(' · ') + '</span></div><span class="acts">' +
      (url ? '<a class="btn small ghost" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">Open ↗</a>' : '') +
      '<button type="button" class="btn small ghost" data-tp="acct-edit" data-id="' + esc(r.id) + '">Edit</button><button type="button" class="btn small ghost" data-tp="acct-arch" data-id="' + esc(r.id) + '">' + (r.archived ? 'Restore' : 'Archive') + '</button></span></div>'; }
  function accountsHtml() { var L = rList(), on = L.filter(function (r) { return !r.archived; }), arch = L.length - on.length, shown = function (r) { return rArch || !r.archived; },
      rw = on.filter(function (r) { return r.kind === 'reward'; }), bk = on.filter(function (r) { return r.kind === 'booking'; }),
      pts = rw.reduce(function (s, r) { return s + (r.bal ? +r.bal : 0); }, 0), exp = rw.filter(function (r) { return soon(r.exp); }).length, tab = RTABS.filter(function (x) { return x[0] === rTab; })[0] || RTABS[0];
    var tile = function (b, l) { return '<div class="tile"><b>' + b + '</b><span class="lbl">' + l + '</span></div>'; };
    var progs = function (t) { var inTab = L.filter(function (r) { return r.kind === 'reward' && r.cat === t[0] && shown(r); });   // one kind's programs, then one-press adds
      return (inTab.length ? '<div class="list">' + inTab.map(acctRow).join('') + '</div>' : '<p class="empty">No ' + esc(t[0].toLowerCase()) + ' programs yet.</p>') +
        '<div class="tp-quick">' + t[2].filter(function (n) { return !on.some(function (r) { return r.kind === 'reward' && r.name === n; }); }).map(function (n) { return '<button type="button" class="tp-chip" data-tp="acct-quick" data-k="reward" data-c="' + esc(t[0]) + '" data-n="' + esc(n) + '">+ ' + esc(n) + '</button>'; }).join('') +
        '<button type="button" class="tp-chip" data-tp="acct-add" data-k="reward" data-c="' + esc(t[0]) + '">+ Another</button></div>'; };
    return '<h2 id="traveler-h">Rewards &amp; bookings accounts</h2>' +
      '<p class="small">Your rewards programs and the sites you book on, for this travel profile. ' + (cloud.ready() ? 'Kept with your account, so they follow you to any device. Never on your card, never shown to friends.' : 'Kept on this device. Sign in and they are kept with your account.') + ' No card numbers.</p>' +
      '<div class="map-stats">' + tile(rw.length, 'rewards programs') + tile(pts.toLocaleString(), 'points and miles') + tile(bk.length, 'booking accounts') + (exp ? tile(exp, 'expiring within 90 days') : '') + '</div>' +
      '<div class="tp-atabs" role="tablist" aria-label="Accounts">' + ATABS.map(function (x) { var n = x[0] === 'booking' ? bk.length : rw.filter(function (r) { return (r.cat === CARD[0]) === (x[0] === 'cards'); }).length;
        return '<button type="button" role="tab" data-tp="acct-atab" data-c="' + x[0] + '" aria-selected="' + (x[0] === aTab) + '"><span aria-hidden="true">' + x[2] + '</span> ' + x[1] + (n ? ' <small>' + n + '</small>' : '') + '</button>'; }).join('') + '</div>' +
      '<div role="tabpanel">' + (aTab === 'rewards' ? '<div class="tp-rtabs" role="tablist" aria-label="Kinds of rewards">' + RTABS.map(function (x) { var n = rw.filter(function (r) { return r.cat === x[0]; }).length;
        return '<button type="button" role="tab" data-tp="acct-tab" data-c="' + esc(x[0]) + '" aria-selected="' + (x[0] === tab[0]) + '"><span aria-hidden="true">' + x[1] + '</span> ' + esc(x[0]) + (n ? ' <small>' + n + '</small>' : '') + '</button>'; }).join('') + '</div>' + progs(tab)
      : aTab === 'cards' ? '<p class="small">Points from your credit and charge cards, by program. Only the program, balance and expiry: never a card number.</p>' + progs(CARD)
      : (L.some(function (r) { return r.kind === 'booking' && shown(r); }) ? '<div class="list">' + L.filter(function (r) { return r.kind === 'booking' && shown(r); }).map(acctRow).join('') + '</div>' : '<p class="empty">None yet. Add the sites you book on.</p>') +
      RBOOK.map(function (g) { var left = g[1].filter(function (s) { return !bk.some(function (r) { return r.name === s[0]; }); }); if (!left.length) return '';
        return '<p class="small tp-qh">' + esc(g[0]) + '</p><div class="tp-quick">' + left.map(function (s) { return '<button type="button" class="tp-chip" data-tp="acct-quick" data-k="booking" data-c="' + esc(g[0]) + '" data-n="' + esc(s[0]) + '">+ ' + esc(s[0]) + '</button>'; }).join('') + '</div>'; }).join('') +
      '<div class="tp-quick"><button type="button" class="tp-chip" data-tp="acct-add" data-k="booking" data-c="Other">+ Another site</button></div>') + '</div>' +
      (arch ? '<p class="small"><button type="button" class="link" data-tp="acct-show">' + (rArch ? 'Hide' : 'Show') + ' archived (' + arch + ')</button></p>' : ''); }
  function acctDialog(kind, r, cat, name) { var x = X(), vault = cloud.ready() && cloud.vault(); r = r || {}; kind = r.kind || kind; cat = r.cat || cat;
    // no Kind field (Logan 2026-12-08 02:34Z: "remove kind from all inputs for programs, assume it based on the category it is
    // in"): a listed program or site goes under its own category, anything else under the category it was added from
    var catOf = function (n) { var c = ''; n = String(n).toLowerCase();
          (kind === 'reward' ? RTABS.concat([CARD]).map(function (t) { return [t[0], t[2]]; }) : RBOOK.map(function (g) { return [g[0], g[1].map(function (q) { return q[0]; })]; }))
            .forEach(function (g) { if (!c && g[1].some(function (q) { return q.toLowerCase() === n; })) c = g[0]; }); return c; },
        names = kind === 'reward' ? [].concat.apply([], RTABS.concat([CARD]).map(function (t) { return t[2]; })) : [].concat.apply([], RBOOK.map(function (g) { return g[1].map(function (s) { return s[0]; }); }));
    x.openDialog((r.id ? 'Edit ' : 'Add ') + (kind === 'reward' ? 'a rewards program' : 'a booking account'),
      x.field('name', kind === 'reward' ? 'Program' : 'Site or app', 'text', r.name || name || '', 'required maxlength="60" list="ta-rnames"') + '<datalist id="ta-rnames">' + names.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' +
      x.field('member', kind === 'reward' ? 'Rewards Number' : 'Username', 'text', r.member || '', 'maxlength="60" autocomplete="off" spellcheck="false"') +
      (kind === 'reward' ? x.field('username', 'Username', 'text', r.username || '', 'maxlength="80" autocomplete="off" spellcheck="false"') : '') +
      // the password is asked for only where it can be sealed (signed in, the owner's key set). No note by the field (Logan
      // 2026-12-08 02:43Z: "no disclusures next to password fields. add the note to the privacy page"); the Privacy page says it
      (vault ? x.field('pw', 'Password', 'password', '', 'maxlength="200" autocomplete="new-password"' + (r.hasSecret ? ' placeholder="Kept. Type a new one to replace it"' : '')) +
        (r.hasSecret ? '<p class="small tp-pwnote"><label><input type="checkbox" name="pwdel" value="1"> Remove the kept password</label></p>' : '') : '') +
      (kind === 'reward' ? '<div class="two">' + x.field('tier', 'Status', 'text', r.tier || '', 'maxlength="30"') + x.field('bal', 'Points', 'number', r.bal || '', 'min="0" max="1000000000" step="1"') + '</div>' +
        '<div class="two">' + x.field('unit', 'Counted in', 'select', ['points', 'miles', 'nights', 'credits'].map(function (u) { return '<option' + (u === r.unit ? ' selected' : '') + '>' + u + '</option>'; }).join('')) + x.field('exp', 'Points expire (optional)', 'date', r.exp || '') + '</div>' : '') +
      x.field('note', 'Note (optional)', 'text', r.note || '', 'maxlength="120"'),   // Rewards Number, and no line under the form (Logan 2026-12-08 02:36Z)
      function (o) { var nm = clean(o.name, 60), m = String(o.member || '').trim(), d = m.replace(/[\s-]/g, '');
        if (!nm) return 'Name the ' + (kind === 'reward' ? 'program' : 'site') + '.';
        if (/^\d{13,19}$/.test(d) && luhn(d)) return 'That looks like a payment card number. Traveler Ai never keeps card numbers.';
        if (/pass(word)?\s*[:=]/i.test(m + ' ' + (o.note || ''))) return 'Leave passwords out. They stay with the program or site.';
        var bal = o.bal ? Math.round(+o.bal) : 0; if (o.bal && !(bal >= 0 && bal <= 1e9)) return 'The balance is a whole number.';
        var rec = r.id ? r : { id: 'rw-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), kind: kind, added: rNow() };
        Object.assign(rec, { name: nm, cat: clean(catOf(nm) || (r.id && r.name === nm ? r.cat : '') || cat || r.cat || (kind === 'reward' ? rTab : 'Other'), 30), member: clean(m, 60), username: clean(o.username, 80), tier: clean(o.tier, 30), bal: bal || '', unit: kind === 'reward' ? clean(o.unit, 10) || 'points' : '', exp: /^\d{4}-\d{2}-\d{2}$/.test(o.exp || '') ? o.exp : '', note: clean(o.note, 120), at: rNow(), by: pid() });
        if (!r.id) rList().push(rec);
        // up to the account: the row, and the password sealed here first (never kept on this device, never sent readable)
        var pw = vault ? String(o.pw || '') : '', box = document.querySelector('#dlg-form [name="pwdel"]'), drop = !!(box && box.checked) && !pw;
        (pw ? seal(pw) : Promise.resolve(drop ? { secret: '', key: '' } : null)).then(function (sx) { var m2 = {}; if (sx) { m2[rec.id] = sx; rec.hasSecret = !!sx.secret; }
          return rPush([rec], m2).then(function () { if (sx) rSave(); }); }).catch(function (e) { if (cloud.ready() && !/Could not find the function/.test(e.message)) alertNote('Saved on this device, but not yet in your account: ' + e.message); });
        if (kind === 'reward') { if (rec.cat === CARD[0]) aTab = 'cards'; else { aTab = 'rewards'; rTab = rec.cat || rTab; } } else aTab = 'booking'; setTimeout(rSave, 0); return null; });
    var b = document.getElementById('dlg-ok'); if (b) b.textContent = 'Save'; }
  // for Rova and the trip pages later: what the traveller belongs to, never the numbers in full
  TA.rewards = { list: function () { return rList().filter(function (r) { return !r.archived; }).map(function (r) { return { kind: r.kind, name: r.name, cat: r.cat, tier: r.tier, bal: r.bal, unit: r.unit, exp: r.exp, member: r.member ? '•••• ' + String(r.member).slice(-4) : '' }; }); } };

  // ---- units: miles by default (the site's unit setting when it has one, else this page's own) ---------------------
  function units() { var U = TA.units; if (U && U.get) return U.get() === 'km' ? 'km' : 'mi'; try { return localStorage.getItem(UKEY) === 'km' ? 'km' : 'mi'; } catch (e) { return 'mi'; } }
  function setUnits(u) { u = u === 'km' ? 'km' : 'mi'; var U = TA.units;
    if (U && U.set) U.set(u); else { if (!DEMO) { try { localStorage.setItem(UKEY, u); } catch (e) { /* kept for this visit */ } } try { window.dispatchEvent(new CustomEvent('ta:units', { detail: { units: u } })); } catch (e) { /* old browsers */ } }
    if (HOOK && HOOK.event) { try { HOOK.event('units', { units: u }); } catch (e) { /* never stops the app */ } }
    draw(); }
  function dist(km) { km = Math.round(km || 0); return units() === 'km' ? km.toLocaleString() + ' km' : Math.round(km * 0.621371).toLocaleString() + ' mi'; }

  // ---- confirmed travel: from the log, when read ------------------------------------------------------------------
  function countryOf(name) { var x = X(), row = x.place(name), P = window.TA_PLACES; return row && P && P.of ? P.of(row[0]) : null; }
  function confirmed() {
    var x = X(), db = x.db, today = x.today(), legs = db.legs.filter(function (l) { return l.depart && x.legWhen(l) === 'past'; });
    var s = { journeys: legs.length, km: 0, modes: {}, countries: {}, cities: {}, continents: {}, months: {}, longest: null, years: {},
      trips: db.trips.filter(function (t) { return x.tripStatus(t) === 'past'; }).sort(function (a, b) { return String(b.start || b.end).localeCompare(String(a.start || a.end)); }),
      upcoming: db.trips.filter(function (t) { return x.tripStatus(t) !== 'past'; }).sort(function (a, b) { return String(a.start).localeCompare(String(b.start)); }) };
    var visit = function (name) { var c = countryOf(name); if (!c) { var p = x.place(name); if (p) s.cities[p[0]] = 1; return; }
      s.cities[c.city] = 1; s.countries[c.code] = c.country; s.continents[c.continent] = 1; };
    legs.forEach(function (l) { var k = x.num(l.distanceKm) || x.estimate(l.from, l.to) || 0, m = s.modes[l.mode] = s.modes[l.mode] || { n: 0, km: 0 };
      s.km += k; m.n++; m.km += k; visit(l.from); visit(l.to); s.months[l.depart.slice(5, 7)] = 1; s.years[l.depart.slice(0, 4)] = 1;
      if (!s.longest || k > s.longest.km) s.longest = { km: k, from: l.from, to: l.to, mode: l.mode }; });
    s.trips.forEach(function (t) { if (t.destination) visit(t.destination); s.years[String(t.start || t.end || '').slice(0, 4)] = 1; });
    delete s.years['']; s.first = Object.keys(s.years).sort()[0] || ''; s.today = today; return s;
  }
  // badges: earned from confirmed travel only
  var BADGES = [
    ['first', '🎫', 'First stamp', 'A first journey on record', function (s) { return s.journeys >= 1; }],
    ['explorer', '🧭', 'Explorer', '3 countries', function (s) { return Object.keys(s.countries).length >= 3; }],
    ['globetrotter', '🌍', 'Globetrotter', '10 countries', function (s) { return Object.keys(s.countries).length >= 10; }],
    ['passport', '📕', 'Full passport', '25 countries', function (s) { return Object.keys(s.countries).length >= 25; }],
    ['continental', '🗺️', 'Continental', '3 continents', function (s) { return Object.keys(s.continents).length >= 3; }],
    ['rail', '🚆', 'Rail rover', '1,000 km (620 mi) by train', function (s) { return (s.modes.train || {}).km >= 1000; }],
    ['sea', '⛴', 'Sea legs', '3 boat journeys', function (s) { return (s.modes.boat || {}).n >= 3; }],
    ['pedal', '🚲', 'Pedal power', '100 km (62 mi) by bicycle', function (s) { return (s.modes.bicycle || {}).km >= 100; }],
    ['road', '🚗', 'Road tripper', '1,000 km (620 mi) by car', function (s) { return (s.modes.car || {}).km >= 1000; }],
    ['foot', '🥾', 'On foot', '50 km (31 mi) walked', function (s) { return (s.modes.walk || {}).km >= 50; }],
    ['flyer', '✈', 'Frequent flyer', '25 flights', function (s) { return (s.modes.flight || {}).n >= 25; }],
    ['longhaul', '🛫', 'Long hauler', 'One journey over 8,000 km (4,970 mi)', function (s) { return s.longest && s.longest.km >= 8000; }],
    ['allmodes', '🧳', 'Every way', 'Travelled by all six modes', function (s) { return ['flight', 'train', 'boat', 'bicycle', 'car', 'walk'].every(function (m) { return s.modes[m]; }); }],
    ['earth', '🌐', 'Round the world', '40,075 km (24,901 mi) in all', function (s) { return s.km >= 40075; }],
    ['seasons', '📅', 'All seasons', 'Travelled in all 12 months', function (s) { return Object.keys(s.months).length >= 12; }]];
  function earned(s) { return BADGES.filter(function (b) { try { return b[4](s); } catch (e) { return false; } }); }

  // ---- the card another traveller sees ------------------------------------------------------------------------------
  function clean(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n); }
  function card(level) {                                       // level: 'public' or 'friends'; only the fields that level may see
    var t = me(), s = confirmed(), ok = function (f) { var v = t.vis[f]; return v === 'public' || (level === 'friends' && v === 'friends'); }, c = { v: 1, h: t.handle, lv: level, at: s.today }; if (t.pic && PIC.test(t.pic)) c.p = t.pic;   // the picture is shown to everyone
    if (ok('name')) { c.n = t.name; c.e = t.emoji; }
    if (ok('bio')) c.b = t.bio; if (ok('home')) c.hc = t.home;
    if (ok('socials')) { c.s = {}; SOCIAL.forEach(function (n) { if (t.socials[n[0]]) c.s[n[0]] = t.socials[n[0]]; }); }
    if (ok('stats')) c.st = { j: s.journeys, km: Math.round(s.km), t: s.trips.length, c: Object.keys(s.countries).length, ci: Object.keys(s.cities).length, co: Object.keys(s.continents).length, y: s.first };
    if (ok('places')) { c.cc = Object.keys(s.countries).sort(); c.ci = Object.keys(s.cities).sort().slice(0, 80); }
    if (ok('badges')) c.bd = earned(s).map(function (b) { return b[0]; });
    if (ok('trips')) c.tr = s.trips.slice(0, 30).map(function (x) { return { n: clean(x.name, 60), d: clean(x.destination, 60), m: String(x.start || x.end || '').slice(0, 7) }; });
    if (ok('upcoming')) c.up = s.upcoming.slice(0, 10).map(function (x) { return { d: clean(x.destination || x.name, 60), m: String(x.start || '').slice(0, 7) }; });
    if (ok('friends')) c.fr = t.friends.filter(function (f) { return f.status !== 'blocked'; }).slice(0, 50).map(function (f) { return f.h; });
    return c;
  }
  function enc(o) { return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function dec(s) { try { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(decodeURIComponent(escape(atob(s)))); } catch (e) { return null; } }
  function readCard(o) {                                       // a card from a link is someone else's text: every field checked
    if (!o || typeof o !== 'object' || !HANDLE.test(String(o.h || ''))) return null;
    var c = { v: 1, h: o.h, lv: o.lv === 'friends' ? 'friends' : 'public', at: /^\d{4}-\d\d-\d\d$/.test(o.at) ? o.at : '' };
    if (o.n) c.n = clean(o.n, 40); if (o.e) c.e = clean(o.e, 8); if (typeof o.p === 'string' && PIC.test(o.p)) c.p = o.p; if (o.b) c.b = clean(o.b, 280); if (o.hc) c.hc = clean(o.hc, 80);
    if (o.s && typeof o.s === 'object') { c.s = {}; SOCIAL.forEach(function (n) { var v = clean(o.s[n[0]], 220); if (v && n[3].test(v)) c.s[n[0]] = v; }); }
    if (o.st && typeof o.st === 'object') { c.st = {}; ['j', 'km', 't', 'c', 'ci', 'co'].forEach(function (k) { var n = Math.max(0, Math.min(1e8, Math.round(+o.st[k] || 0))); c.st[k] = n; }); c.st.y = /^\d{4}$/.test(o.st.y) ? o.st.y : ''; }
    if (Array.isArray(o.cc)) c.cc = o.cc.filter(function (k) { var P = window.TA_PLACES; return /^[A-Z]{2}$/.test(k) && (!P || !P.COUNTRY || P.COUNTRY[k]); }).slice(0, 250);
    if (Array.isArray(o.ci)) c.ci = o.ci.map(function (k) { return clean(k, 60); }).filter(Boolean).slice(0, 80);
    if (Array.isArray(o.bd)) c.bd = o.bd.filter(function (k) { return BADGES.some(function (b) { return b[0] === k; }); });
    if (Array.isArray(o.tr)) c.tr = o.tr.slice(0, 30).map(function (x) { return { n: clean(x && x.n, 60), d: clean(x && x.d, 60), m: /^\d{4}-\d\d$/.test(x && x.m) ? x.m : '' }; });
    if (Array.isArray(o.up)) c.up = o.up.slice(0, 10).map(function (x) { return { d: clean(x && x.d, 60), m: /^\d{4}-\d\d$/.test(x && x.m) ? x.m : '' }; });
    if (Array.isArray(o.fr)) c.fr = o.fr.filter(function (h) { return HANDLE.test(String(h)); }).slice(0, 50);
    return c;
  }
  function base() { return location.origin && location.origin !== 'null' && !HOOK ? location.origin + location.pathname : 'https://logankenney.github.io/Traveler-Ai/'; }
  function link(level, extra) { var t = me(); return base() + '#traveler/@' + t.handle + '?card=' + enc(card(level)) + (extra || ''); }

  // ---- the account service, when it is on and you are signed in (supabase/migrations) ------------------------------
  // Each travel profile publishes under its own handle; the database applies the same privacy levels (vis) to the trips
  // it stores, so it gets them too: only the known sections and levels.
  function visOut(t) { var v = {}; FIELDS.forEach(function (f) { var l = (t.vis || {})[f[0]] || f[2]; if (/^(public|friends|private)$/.test(l)) v[f[0]] = l; }); return v; }
  var cloud = (function () {
    var C = window.TA_ACCOUNT || {}, on = !!(C.url && C.key) && !HOOK && !DEMO, t0 = 0;
    function sess() { try { var s = JSON.parse(localStorage.getItem('ta.session') || 'null'); return s && s.token && Date.now() < s.until ? s : null; } catch (e) { return null; } }
    // a live token: the account's own refresh when it has one (an hour-old token is renewed, not skipped)
    function token() { var A = TA.account; if (A && A.fresh) return A.fresh().then(function (s) { return s && s.token; }, function () { return null; });
      var s = sess(); return Promise.resolve(s && s.token); }
    function signed() { try { var s = JSON.parse(localStorage.getItem('ta.session') || 'null'); return !!(s && (s.refresh || (s.token && Date.now() < s.until))); } catch (e) { return false; } }
    function call(path, body, method) { if (!on) return Promise.reject(new Error('Sign in to use this.'));
      return token().then(function (tk) { if (!tk) throw new Error('Sign in to use this.');
        return fetch(C.url + path, { method: method || 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
          headers: { apikey: C.key, Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json', Prefer: 'return=minimal,resolution=merge-duplicates' }, body: body ? JSON.stringify(body) : undefined }); })
        .then(function (r) { return r.text().then(function (x) { var d = null; try { d = x ? JSON.parse(x) : null; } catch (e) { d = x; } if (!r.ok) throw new Error((d && (d.message || d.msg)) || 'Error ' + r.status); return d; }); }); }
    return {
      ready: function () { return on && signed(); },
      free: function (h) { return this.ready() ? call('/rest/v1/rpc/ta_handle_free', { h: h, p_profile: pid() }) : Promise.resolve(null); },
      // every save: the full profile goes to the account (only its owner can read it), the cards go out under the handle
      publish: function () { var t = me(), id = pid(); if (!this.ready() || !t.updated || pulled[id] !== 'done') return; clearTimeout(t0);   // never before the account's copy is read
        t0 = setTimeout(function () { if (id !== pid()) return;
          call('/rest/v1/rpc/ta_profile_keep', { p_profile: id, p_own: t, p_at: t.updated }).catch(function () { /* tried again on the next change or sign-in */ });
          if (t.handle) call('/rest/v1/rpc/ta_profile_publish', { h: t.handle, card_public: card('public'), card_friends: card('friends'), p_profile: id, p_vis: visOut(t) }).catch(function () { /* tried again on the next change */ }); }, 1500); },
      mine: function () { return call('/rest/v1/rpc/ta_profile_mine', { p_profile: pid() }); },
      // rewards programs and booking accounts kept with the account (2026-12-08): my rows up, my rows down (never a sealed password)
      rewardsPut: function (rows) { return call('/rest/v1/rpc/ta_rewards_put', { p_profile: pid(), p_rows: rows }); },
      rewardsMine: function () { return call('/rest/v1/rpc/ta_rewards_mine', { p_profile: pid() }); },
      vault: function () { var v = C.vault; return on && v && /^[a-z0-9-]{4,40}$/.test(v.id || '') && typeof v.spki === 'string' && window.crypto && window.crypto.subtle ? v : null; },
      // a picture: the file goes to <account>/<profile>-<time>.jpg, then the profile row points at it (null: back to the emoji)
      upload: function (blob) { var id = pid(), uid = (sess() || JSON.parse(localStorage.getItem('ta.session') || '{}')).uid || '';
        if (!/^[0-9a-f-]{36}$/.test(uid)) return Promise.reject(new Error('Sign in again to add a picture.'));
        var path = uid + '/' + id + '-' + Date.now() + '.jpg';
        return token().then(function (tk) { if (!tk) throw new Error('Sign in to add a picture.');
          return fetch(C.url + '/storage/v1/object/avatars/' + path, { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
            headers: { apikey: C.key, Authorization: 'Bearer ' + tk, 'Content-Type': 'image/jpeg', 'x-upsert': 'false', 'cache-control': '31536000' }, body: blob }); })
          .then(function (r) { if (!r.ok) return r.text().then(function (x) { var m = ''; try { m = JSON.parse(x).message; } catch (e) { m = x; } throw new Error(m || 'The picture was not uploaded (' + r.status + ').'); }); return path; }); },
      picture: function (path) { var id = pid(); return call('/rest/v1/rpc/ta_profile_picture', { p_profile: id, p_path: path }); },
      request: function (h) { return call('/rest/v1/rpc/ta_friend_request', { h: h, p_from: pid() }); },
      respond: function (h, yes) { return call('/rest/v1/rpc/ta_friend_respond', { h: h, accept: !!yes, p_as: pid() }); },
      friends: function () { return this.ready() ? call('/rest/v1/rpc/ta_my_friends', { p_profile: pid() }) : Promise.resolve(null); },
      find: function (q) { return call('/rest/v1/rpc/ta_find_travelers', { q: q }); },
      // handle, name or profile features (12:16Z); signed out too, on public cards only (12:23Z "allow search without sign in for now")
      searchable: function () { return on; },
      // name, handle or location, any combination of up to four words (12:25Z); cc[i] is the country code of word i or ''
      search: function (q, cc) { return anyone('ta_search_travelers', { q: q, p_cc: cc || [] }); },
      terms: function (q) { return anyone('ta_search_suggest', { q: q }); },   // type-ahead: names, handles and places in the database
      suggest: function () { return this.ready() ? call('/rest/v1/rpc/ta_friend_suggestions', { p_profile: pid() }) : Promise.resolve(null); }
    };
    // signed in: with the session; signed out: with the public key, so only public cards are searched
    function anyone(fn, body) { if (sess()) return call('/rest/v1/rpc/' + fn, body);
      return fetch(C.url + '/rest/v1/rpc/' + fn, { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { apikey: C.key, Authorization: 'Bearer ' + C.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error((d && d.message) || 'Error ' + r.status); return d; }); }); }
  })();
  function syncFriends() {                                     // the account's friendships, merged into the saved cards
    cloud.friends().then(function (rows) { if (!Array.isArray(rows)) return; var t = me(), changed = false;
      rows.forEach(function (r) { var c = readCard(r.card) || { h: r.handle }; if (!HANDLE.test(c.h || '')) return; var f = t.friends.filter(function (x) { return x.h === c.h; })[0];
        var st = r.status === 'accepted' ? 'friends' : r.direction === 'in' ? 'incoming' : 'requested';
        if (!f) { t.friends.push({ h: c.h, card: c, status: st, since: (r.since || '').slice(0, 10) }); changed = true; } else if (f.status !== st || JSON.stringify(f.card) !== JSON.stringify(c)) { f.status = st; f.card = c; changed = true; } });
      if (changed) { store(); draw(); } }, function () { /* offline: the saved cards stand */ });
  }

  // the profile kept with the account (Logan 2026-12-07 "once saved make sure it links to the user account"): at sign-in,
  // on load and on a profile switch, the newer copy wins. A profile built while signed out goes up to the account; on
  // another device the account's copy comes down. Friends saved on this device are kept either way.
  var pulled = {};
  function pullOwn(force) { if (!cloud.ready()) return; var id = pid(); if (pulled[id] && !force) return; pulled[id] = true;
    cloud.mine().then(function (d) { if (id !== pid()) return; pulled[id] = 'done';
      var t = me(), srv = d && d.own && typeof d.own === 'object' ? d.own : null, c = (d && d.card) || {}, changed = false;
      var at = d && d.at ? Date.parse(d.at) : 0, mineAt = t.updated ? Date.parse(t.updated) : 0, blank = !t.handle;
      // travel papers (papers.js) are joined from both copies, the newer save of each winning, so neither device loses one
      var mineP = t.papers.slice(), srvP = srv && Array.isArray(srv.papers) ? srv.papers.filter(function (p) { return p && typeof p.id === 'string'; }) : [], joinP = function (into) { var n = 0;
        mineP.concat(srvP).forEach(function (p) { var i = -1; into.forEach(function (q, k) { if (q.id === p.id) i = k; });
          if (i < 0) { if (into.length < MAX_PAPERS) { into.push(p); n++; } } else if (String(p.at || '') > String(into[i].at || '')) { into[i] = p; n++; } }); return n; };
      // a device without a handle never wins over the account (2026-12-07 09:37Z "my name is not saved to profile")
      if (srv && (at > mineAt || (blank && srv.handle))) {
        var keep = t.friends.filter(function (f) { return !(srv.friends || []).some(function (g) { return g && g.h === f.h; }); });
        all.byProfile[id] = srv; t = me(); t.friends = t.friends.concat(keep); t.updated = t.updated || new Date(at).toISOString();
        var moreP = joinP(t.papers) > 0;                             // a paper this device has that the account's copy lacks, or has older
        if (!DEMO) { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* kept for this visit */ } }
        changed = keep.length > 0 || moreP;
      } else if (blank && d && d.handle) {                          // the account has a handle this device lacks: take it, and its card
        t.handle = String(d.handle);
        if (!t.name) t.name = c.n || (d.name && d.name !== 'My travels' ? d.name : '') || '';
        if (!t.bio && c.b) t.bio = c.b; if (!t.home) t.home = c.hc || d.home || '';
        if (!Object.keys(t.socials).length && c.s && typeof c.s === 'object') t.socials = c.s;
        if (c.e && t.emoji === '🧭') t.emoji = c.e; changed = true;
      } else if (!blank && mineAt > at) { if (joinP(t.papers)) changed = true; else cloud.publish(); }   // this device is newer (or the profile was made signed out)
      if (!me().name && d && d.account) { me().name = d.account; changed = true; }   // the name given at sign-up
      if (changed) store(); draw();
    }, function () { pulled[id] = false; /* offline: tried again next time */ });
  }

  // ---- the page ---------------------------------------------------------------------------------------------------
  var viewAs = 'me', shown = null, tab = 'profile', sugg = null, found = null, findMsg = '', lastQ = '';                             // shown: a card opened from a link, else my own page
  function lvl(id) { return LEVELS.filter(function (l) { return l.id === id; })[0] || LEVELS[2]; }
  function flag(cc) { var P = window.TA_PLACES; return P && P.flag ? P.flag(cc) : cc; }
  function countryName(cc) { var P = window.TA_PLACES, k = P && P.COUNTRY && P.COUNTRY[cc]; return k ? k[0] : cc; }
  function month(m) { if (!m) return ''; var d = new Date(m + '-15T12:00:00'); return isNaN(d) ? m : d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' }); }
  function socialLinks(s) { return SOCIAL.filter(function (n) { return s && s[n[0]]; }).map(function (n) { var v = s[n[0]], url = n[2] ? n[2] + encodeURIComponent(v.replace(/^@/, '')) : v;
    return '<a class="tp-soc" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer nofollow">' + esc(n[1]) + (n[0] === 'website' ? '' : ' <small>@' + esc(v.replace(/^@/, '')) + '</small>') + '</a>'; }).join(''); }
  function tiles(st) { var tile = function (b, l) { return '<div class="tile"><b>' + esc(b) + '</b><span class="lbl">' + esc(l) + '</span></div>'; };
    return '<div class="map-stats">' + tile(st.c, st.c === 1 ? 'country' : 'countries') + tile(st.ci, st.ci === 1 ? 'city' : 'cities') + tile(st.co, st.co === 1 ? 'continent' : 'continents') +
      tile(dist(st.km), 'travelled') + tile(st.j, st.j === 1 ? 'journey' : 'journeys') + tile(st.t, st.t === 1 ? 'trip' : 'trips') + (st.y ? tile(st.y, 'travelling since') : '') + '</div>'; }
  function badgeList(ids) { var on = BADGES.filter(function (b) { return ids.indexOf(b[0]) >= 0; }); return on.length ? '<div class="tp-badges">' + on.map(function (b) { return '<span class="tp-badge" title="' + esc(b[3]) + '"><span aria-hidden="true">' + b[1] + '</span> ' + esc(b[2]) + '</span>'; }).join('') + '</div>' : '<p class="small">No badges yet.</p>'; }
  function stamps(cc) { return cc.length ? '<div class="tp-stamps">' + cc.map(function (k) { return '<span class="tp-stamp" title="' + esc(countryName(k)) + '"><span aria-hidden="true">' + flag(k) + '</span> ' + esc(countryName(k)) + '</span>'; }).join('') + '</div>' : '<p class="small">No countries yet.</p>'; }
  // Journeys, a tab within Past trips on my own profile (Logan 2026-12-08 04:59Z: "remove journeys from trip page. move it to
  // tab within the past trips in the user profile. we will workshop it more later"). Kept simple until then: the journeys
  // already made, newest first, under the trip each belongs to, each a link to its page. Only I see the tab: a card that
  // others open still lists past trips alone, so nothing more is shared. Read from the log; nothing stored or sent.
  var ptTab = 'trips';
  function pastLegs() { var x = TA.ext(); return x.db.legs.filter(function (l) { return x.legWhen(l) !== 'future'; }).sort(function (a, b) { return ((b.depart || '') + (b.departTime || '')).localeCompare((a.depart || '') + (a.departTime || '')); }); }
  function pastTabs(c) { var n = pastLegs().length;
    return '<div class="tp-rtabs" role="tablist" aria-label="Past trips">' + [['trips', 'Trips', c.tr.length], ['journeys', 'Journeys', n]].map(function (q) {
      return '<button type="button" role="tab" data-tp="past-tab" data-c="' + q[0] + '" aria-selected="' + (ptTab === q[0]) + '">' + q[1] + (q[2] ? ' <small>' + q[2] + '</small>' : '') + '</button>'; }).join('') + '</div>'; }
  function journeysHtml() { var x = TA.ext(), legs = pastLegs(), names = {}, order = [], by = {}; if (!legs.length) return '<p class="small">No past journeys yet. A journey shows here once its day has passed.</p>';
    x.db.trips.forEach(function (t) { names[t.id] = t.name; });
    legs.forEach(function (l) { var k = names[l.tripId] ? l.tripId : ''; if (!by[k]) { by[k] = []; order.push(k); } by[k].push(l); });
    return order.map(function (k) { return '<p class="tp-jtrip"><b>' + esc(k ? names[k] : 'Not on a trip') + '</b> <span class="small">' + by[k].length + (by[k].length === 1 ? ' journey' : ' journeys') + '</span></p><ul class="tp-trips tp-journeys">' + by[k].map(function (l) {
      var m = x.modeOf(l.mode), same = String(l.from).trim().toLowerCase() === String(l.to).trim().toLowerCase();
      return '<li><span aria-hidden="true">' + (m.icon || '') + '</span> <a href="#journey/' + encodeURIComponent(l.id) + '"><b>' + (same ? 'Around ' + esc(l.from) : esc(l.from) + ' → ' + esc(l.to)) + '</b></a> <span class="small">' +
        esc([m.label, l.depart ? x.fmtDate(l.depart) : '', +l.distanceKm ? dist(+l.distanceKm) : ''].filter(Boolean).join(' · ')) + '</span></li>'; }).join('') + '</ul>'; }).join(''); }
  // a card, as anyone (me, a friend, the public) sees it
  function cardHtml(c, mine) {
    var tag = function (f) { if (!mine) return ''; var l = lvl(me().vis[f]); return ' <span class="tp-vis" title="Who sees this: ' + l.label + '">' + l.icon + ' ' + l.label + '</span>'; };
    var h = '<div class="tp-head"><div class="tp-avatar" aria-hidden="true">' + avatar(c, '🧭') + '</div><div><h2 id="traveler-h">' + (c.n || c.h ? esc(c.n || '@' + c.h) : '<span class="tp-placeholder">Your name</span>') + '</h2>' +
      (c.h ? '<p class="tp-handle">@' + esc(c.h) + (mine ? ' <span class="tp-vis">🌍 Always public</span>' : '') + '</p>' : '') + '</div></div>';
    if (c.b) h += '<p class="tp-bio">' + esc(c.b) + '</p>';
    if (c.hc) h += '<p class="tp-home"><span aria-hidden="true">📍</span> ' + esc(c.hc) + tag('home') + '</p>';
    // Social is a tab that opens below (Logan 2026-12-07 07:40Z: "make social a tab that opens below")
    // everything social in it on my own profile (07:42Z: "for the social, move all to there"): links, friends, requests, editing
    var ns = c.s ? Object.keys(c.s).length : 0;
    // Social is always shown, with no drop-down (Logan 2026-12-08 02:27Z: "show the socials, do not make it hidden with a drop down")
    if (ns || (mine && c.fx)) h += '<h3>Social' + (ns ? ' <span class="small">' + ns + '</span>' : '') + tag('socials') + '</h3>' +
      (ns ? '<div class="tp-socials">' + socialLinks(c.s) + '</div>' : '<p class="small">No social links yet.</p>') + (mine && c.fx ? c.fx : '');
    if (c.st) h += (mine ? '<h3>Confirmed travel' + tag('stats') + '</h3>' : '') + tiles(c.st);
    if (c.bd) h += '<h3>Badges' + tag('badges') + '</h3>' + badgeList(c.bd);
    if (c.cc) h += '<h3>Countries' + tag('places') + '</h3>' + (mine && TA.passport && TA.passport.chips ? TA.passport.chips(c.cc) : stamps(c.cc)) + (c.ci && c.ci.length ? '<p class="small tp-cities">' + c.ci.map(esc).join(' · ') + '</p>' : '');
    if (c.tr) h += '<h3>Past trips' + tag('trips') + '</h3>' + (mine ? pastTabs(c) : '') + (mine && ptTab === 'journeys' ? journeysHtml() : c.tr.length ? '<ul class="tp-trips">' + c.tr.map(function (x) { return '<li><b>' + esc(x.n) + '</b>' + (x.d ? ' · ' + esc(x.d) : '') + (x.m ? ' <span class="small">' + esc(month(x.m)) + '</span>' : '') + '</li>'; }).join('') + '</ul>' : '<p class="small">None yet.</p>');
    if (c.up) h += '<h3>Coming up' + tag('upcoming') + '</h3>' + (c.up.length ? '<ul class="tp-trips">' + c.up.map(function (x) { return '<li>' + esc(x.d) + (x.m ? ' <span class="small">' + esc(month(x.m)) + '</span>' : '') + '</li>'; }).join('') + '</ul>' : '<p class="small">Nothing planned yet.</p>');
    if (c.fr && !mine) h += '<h3>Friends</h3><p class="small">' + (c.fr.length ? c.fr.map(function (x) { return '@' + esc(x); }).join(' · ') : 'None yet.') + '</p>';
    return h;
  }
  function shared(c) {                                         // places a friend and I have both been
    var s = confirmed(), mine = Object.keys(s.countries), both = (c.cc || []).filter(function (k) { return mine.indexOf(k) >= 0; }),
        theirsOnly = (c.cc || []).filter(function (k) { return mine.indexOf(k) < 0; });
    if (!c.cc) return '';
    return '<div class="tp-compare"><h3>You and @' + esc(c.h) + '</h3><p>' + (both.length ? 'Both been to ' + both.map(function (k) { return flag(k) + ' ' + esc(countryName(k)); }).join(', ') + '.' : 'No country in common yet.') + '</p>' +
      (theirsOnly.length ? '<p class="small">Ask them about ' + theirsOnly.slice(0, 8).map(function (k) { return flag(k) + ' ' + esc(countryName(k)); }).join(', ') + (theirsOnly.length > 8 ? ' and ' + (theirsOnly.length - 8) + ' more' : '') + '.</p>' : '') + '</div>';
  }

  // no tab row (Logan 12:16Z "remove all in red box"): Profile and Friends are in the site header, Settings is on the
  // profile page; the header's Friends link carries the count of friend requests waiting
  function navDot(t) { var a = document.querySelector('nav.primary a[href="#traveler/friends"]'); if (!a) return;
    var n = t.friends.filter(function (f) { return f.status === 'incoming'; }).length, d = a.querySelector('.tp-dot');
    if (!n) { if (d) d.remove(); return; } if (!d) { d = document.createElement('span'); d.className = 'tp-dot'; a.appendChild(d); } d.textContent = n; }
  function privacyHtml(t) {
    return '<h3 class="tp-sec">Privacy</h3><p class="small">Choose who sees each part. Your handle is always public. A field set to Only me never leaves this device.</p><div class="tp-privacy">' +
      FIELDS.map(function (f) { var v = t.vis[f[0]]; return '<label class="tp-pv"><span>' + esc(f[1]) + (f[0] === 'upcoming' && v === 'public' ? ' <span class="pill new" title="Anyone with your card link sees where you are going and when">Careful</span>' : '') + '</span><select data-tp="vis" data-f="' + f[0] + '">' +
        LEVELS.map(function (l) { return '<option value="' + l.id + '"' + (l.id === v ? ' selected' : '') + '>' + l.icon + ' ' + l.label + '</option>'; }).join('') + '</select></label>'; }).join('') + '</div>' +
      '<p class="small">' + (cloud.ready() ? 'Signed in: your public and friend cards are published under @' + esc(t.handle || '…') + ', and the service only shows the friend card to friends you accepted.' : 'No sign-in needed: your profile stays on this device and goes out only as the card links you share. Friend requests by handle come with sign-in.') + '</p>';
  }
  // Profile Settings (#traveler/settings; Logan 02:10Z "put the privacy options within a pass through window that goes to Profile Settings")
  function settingsHtml(t) { var u = units();
    return '<h2 id="traveler-h">Profile Settings</h2>' +
      '<div class="tp-card"><div class="tp-head"><button type="button" class="tp-avatar tp-avatar-btn" data-tp="picture" title="Change your profile picture" aria-label="Change your profile picture">' + avatar({ p: t.pic, e: t.emoji }, '🧭') + '</button><div><h3>' + esc(t.name || 'No name yet') + '</h3>' + (t.handle ? '<p class="tp-handle">@' + esc(t.handle) + '</p>' : '<p class="small">No handle yet</p>') + '</div></div>' +
        '<p class="small">Handle, name, picture, bio, home city and social links.</p><div class="acts tp-acts"><button type="button" class="btn small" data-tp="edit">Edit details</button><button type="button" class="btn small ghost" data-tp="picture">' + (t.pic ? 'Change picture' : 'Upload a picture') + '</button>' + (t.pic ? '<button type="button" class="btn small ghost" data-tp="nopic">Use the emoji instead</button>' : '') + '</div><p class="small">Your picture is shown to everyone, with your handle.</p></div>' +
      (window.TA_THEME ? '<h3 class="tp-sec">Appearance</h3><div class="tp-pv"><span>Theme</span><span class="tp-units" role="group" aria-label="Theme">' + [['light', 'Light'], ['dark', 'Dark'], ['device', 'Match my device']].map(function (o) {
        return '<button type="button" data-tp="theme" data-v="' + o[0] + '" aria-pressed="' + (window.TA_THEME.get() === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</span></div>' : '') +
      '<h3 class="tp-sec">Distance units</h3><div class="tp-pv"><span>Show distances in</span><span class="tp-units" role="group" aria-label="Distance units"><button type="button" data-tp="units" data-u="mi" aria-pressed="' + (u === 'mi') + '">Miles</button><button type="button" data-tp="units" data-u="km" aria-pressed="' + (u === 'km') + '">Kilometres</button></span></div>' +
      privacyHtml(t) + '<p class="small">To check the result, use See it as on your profile.</p>';
  }
  // the profile's own sub-header (Logan 2026-12-07 09:38Z: "the social large app drop down is not at all aligned with the sub
  // header changes which i do not see"): Profile, Rewards & accounts, Friends and Settings, on each of those pages; on the profile
  // it sits at the right of the See it as row (09:41Z: "add friends tab link here that goes to the friends page")
  // no Friends here (Logan 2026-12-08 02:38Z: "remove friends from this header"); Friends is in the site's header
  function subNav() { var n = TA.rewards ? TA.rewards.list().length : 0;
    return '<nav class="tp-subnav" aria-label="Your profile">' + [['profile', '#traveler', 'Profile', '🧭'], ['accounts', '#traveler/accounts', 'Rewards &amp; accounts', '🎟'], ['settings', '#traveler/settings', 'Settings', '⚙']].map(function (x) {
      return '<a href="' + x[1] + '"' + (tab === x[0] ? ' aria-current="page"' : '') + '><span aria-hidden="true">' + x[3] + '</span> ' + x[2] + (x[0] === 'accounts' && n ? ' <small>' + n + '</small>' : '') + '</a>'; }).join('') + '</nav>'; }
  function draw() {
    try { navDot(me()); } catch (e) { /* the header is optional */ }
    if (!document.getElementById('traveler').classList.contains('active') && !shown) return;
    var t = me(), s = confirmed(), u = units();
    if (shown) {                                               // someone's card, from a link
      var f = t.friends.filter(function (x) { return x.h === shown.h; })[0], self = t.handle && shown.h === t.handle;
      // Logan 2026-12-07 11:08-11:10Z: "Update their card" only for the admin ("make that action an admin edit feature only"),
      // no sync or refresh button, the friends-since date shown, and the top link goes to the home page
      var tog = f ? together(f) : [];
      root.innerHTML = '<p class="small"><a href="#features">← Home</a></p><div class="tp-card">' + cardHtml(shown) + '</div>' +
        (self ? '<p class="small">This is your own card.</p>' : '<div class="acts tp-acts">' + (f ? '<span class="pill current">' + (f.status === 'friends' ? 'Friends' : f.status === 'incoming' ? 'Wants to be friends' : 'Saved') + '</span>' +
            (f.since ? ' <span class="small">' + (f.status === 'friends' ? 'Friends since ' : 'Saved on ') + esc(longDay(f.since)) + '</span>' : '') +
            (isAdmin() ? ' <button type="button" class="btn small ghost" data-tp="refresh-friend" title="Admin only">Update their card</button>' : '')
          : '<button type="button" class="btn" data-tp="add-friend">Add @' + esc(shown.h) + ' as a friend</button>') + '</div>' +
          (tog.length ? '<h3 class="tp-sec">Trips together</h3>' + togetherList(tog) : '') + shared(shown)) +
        '<p class="small">This card was made on ' + esc(shown.at || 'an unknown day') + ' by its owner, who chose what it shows.</p>';
      return;
    }
    if (tab === 'settings') { root.innerHTML = subNav() + settingsHtml(t); return; }
    if (tab === 'friends') { root.innerHTML = subNav() + friendsHtml(t, s); return; }
    if (tab === 'accounts') { rPull(); root.innerHTML = subNav() + accountsHtml(); return; }
    var c = viewAs === 'me' ? null : card(viewAs);
    var head = '<div class="tp-bar"><div class="tp-tools">' +
      '<label class="small">See it as <select data-tp="view">' + [['me', 'Me'], ['friends', 'A friend'], ['public', 'The public']].map(function (o) { return '<option value="' + o[0] + '"' + (viewAs === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
      '<span class="tp-units" role="group" aria-label="Distance units"><button type="button" data-tp="units" data-u="mi" aria-pressed="' + (u === 'mi') + '">mi</button><button type="button" data-tp="units" data-u="km" aria-pressed="' + (u === 'km') + '">km</button></span></div>' + subNav() + '</div>';   // the sub-header sits right of See it as (Logan 09:41Z: "add friends tab link here")
    if (c) { root.innerHTML = head + '<div class="tp-card tp-preview">' + cardHtml(c) + '</div><p class="small">This is what ' + (viewAs === 'public' ? 'anyone with your card link' : 'a friend') + ' sees. Change it under Privacy.</p>'; return; }
    var mineCard = { h: t.handle, n: t.name, e: t.emoji, b: t.bio, hc: t.home, s: t.socials,
      st: { j: s.journeys, km: Math.round(s.km), t: s.trips.length, c: Object.keys(s.countries).length, ci: Object.keys(s.cities).length, co: Object.keys(s.continents).length, y: s.first },
      bd: earned(s).map(function (b) { return b[0]; }), cc: Object.keys(s.countries).sort(), ci: Object.keys(s.cities).sort(),
      tr: s.trips.map(function (x) { return { n: x.name, d: x.destination, m: String(x.start || x.end || '').slice(0, 7) }; }),
      up: s.upcoming.map(function (x) { return { d: x.destination || x.name, m: String(x.start || '').slice(0, 7) }; }) };
    var nf = t.friends.filter(function (f) { return f.status === 'friends' || f.status === 'saved'; }).length, nin = t.friends.filter(function (f) { return f.status === 'incoming'; }).length;
    mineCard.fx = '<div class="acts tp-acts"><a class="btn small ghost" href="#traveler/friends">' + (nf ? nf + (nf === 1 ? ' friend' : ' friends') : 'Find friends') + (nin ? ' · ' + nin + ' waiting' : '') + '</a>' +
      '<button type="button" class="btn small ghost" data-tp="edit">' + (Object.keys(t.socials || {}).length ? 'Edit social links' : 'Add social links') + '</button></div>';
    var next = BADGES.filter(function (b) { return mineCard.bd.indexOf(b[0]) < 0; }).slice(0, 3);
    var h = head + (t.handle ? '' : '<div class="tp-start"><p><b>Choose a handle to start.</b> It is how friends find you, and it is the only part of your profile that is always public.</p><button type="button" class="btn" data-tp="edit">Set up my profile</button></div>') +
      '<div class="tp-card">' + cardHtml(mineCard, true) + '</div>' +
      (TA.papers && TA.papers.summary ? TA.papers.summary() : '') +   // travel papers: only on my own page, never on a card
      (next.length ? '<p class="small tp-next">Next badges: ' + next.map(function (b) { return b[1] + ' ' + esc(b[2]) + ' (' + esc(b[3]) + ')'; }).join(' · ') + '</p>' : '') +
      '<div class="acts tp-acts"><a class="btn small" href="#traveler/settings"><span aria-hidden="true">⚙</span> Profile Settings</a>' +
      '<a class="btn small ghost" href="#traveler/accounts"><span aria-hidden="true">🎟</span> Rewards &amp; bookings accounts</a>' +
      (TA.passport ? '<button type="button" class="btn small ghost" data-tp="passport"><span aria-hidden="true">🛂</span> Add to Passport</button>' : '') +
      // a small export on the profile (Logan 2026-12-07 04:20Z "add a small export feature to the profile page"): the log's own Export dialog (JSON, CSV, .ics) for the profile in use
      '<button type="button" class="btn small ghost" data-tp="export" title="Download this profile’s travel log"><span aria-hidden="true">⤓</span> Export</button>' +
      // the header's Profile button comes here (Logan 2026-12-07 06:26Z "just make it profile"): signing in, out and the account's data
      (TA.account && TA.account.open ? '<button type="button" class="btn small ghost" data-tp="account">' + (TA.account.on() ? 'Sign-in &amp; data' : 'Sign in') + '</button>' : '') + '</div>';
    root.innerHTML = h;
  }

  // ---- dialogs --------------------------------------------------------------------------------------------------------
  function editDialog() {
    var x = X(), t = me();
    x.openDialog('Your Traveler Profile',
      x.field('handle', 'Handle (3 to 24 letters, numbers, _ or .)', 'text', t.handle, 'required maxlength="24" autocomplete="username" spellcheck="false" placeholder="e.g. ' + esc(suggest(t.name)) + '"') +
      x.field('name', 'Display name', 'text', t.name, 'maxlength="40"') +
      '<label class="field">Picture<select name="emoji">' + EMOJI.concat(EMOJI.indexOf(t.emoji) < 0 ? [t.emoji] : []).map(function (e) { return '<option' + (e === t.emoji ? ' selected' : '') + '>' + esc(e) + '</option>'; }).join('') + '</select></label>' +
      x.field('bio', 'Bio (up to 280 characters)', 'textarea', t.bio) + x.field('home', 'Home city', 'text', t.home, 'maxlength="80" list="cities"') +
      '<h4 class="tp-sub">Social links</h4><p class="small">Your handle on each, or your full https address for Website.</p><div class="two">' +
      SOCIAL.map(function (n) { return x.field('s_' + n[0], n[1], n[0] === 'website' ? 'url' : 'text', t.socials[n[0]] || '', 'maxlength="220" spellcheck="false" placeholder="' + (n[0] === 'website' ? 'https://' : '@handle') + '"'); }).join('') + '</div>',
      function (o) {
        var h = String(o.handle || '').replace(/^@/, '').toLowerCase();
        if (!HANDLE.test(h)) return 'A handle is 3 to 24 letters, numbers, _ or . (no dot at the start or end, no two dots together).';
        if (RESERVED.test(h)) return '@' + h + ' is kept for Traveler Ai. Choose another.';
        var others = Object.keys(all.byProfile).filter(function (k) { return k !== pid() && all.byProfile[k].handle === h; });
        if (others.length) return 'Another profile on this device uses @' + h + '.';
        if (String(o.bio || '').length > 280) return 'Keep the bio to 280 characters.';
        var soc = {}, bad = '';
        SOCIAL.forEach(function (n) { var v = String(o['s_' + n[0]] || '').trim(); if (!v) return; if (n[0] !== 'website') v = v.replace(/^@/, '').replace(/^https?:\/\/[^/]+\/@?/i, '').replace(/\/.*$/, '');
          if (!n[3].test(v)) bad = bad || n[1] + ' does not look right.'; else soc[n[0]] = v; });
        if (bad) return bad;
        var was = t.handle; t.handle = h; t.name = clean(o.name, 40); t.emoji = clean(o.emoji, 8) || '🧭'; t.bio = clean(o.bio, 280); t.home = clean(o.home, 80); t.socials = soc;
        store(was ? 'traveler_profile_edit' : 'traveler_profile_create', { socials: Object.keys(soc).length });
        if (cloud.ready() && h !== was) cloud.free(h).then(function (free) { if (free === false) { alertNote('@' + h + ' is taken by another traveller. Choose another in Edit profile.'); } });
        setTimeout(draw, 0); return null;
      });
    var b = document.getElementById('dlg-ok'); if (b) b.textContent = 'Save';
  }
  // choose a photo, crop it to a centred square of 400 px, re-encode it as JPEG (no camera or location data), upload it
  function pickPicture() {
    if (!cloud.ready()) { alertNote('Sign in to add a profile picture. It is kept with your account and shown to everyone with your handle.'); return; }
    if (!me().handle) { alertNote('Choose a handle first (Edit details). Your picture is shown with it.'); return; }
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/jpeg,image/png,image/webp,image/heic,image/heif';
    inp.onchange = function () { var f = inp.files && inp.files[0]; if (!f) return;
      if (f.size > 25 * 1024 * 1024) { alertNote('That photo is over 25 MB. Choose a smaller one.'); return; }
      square(f).then(function (blob) { return cloud.upload(blob); }).then(function (path) { return cloud.picture(path).then(function () { return path; }); })
        .then(function (path) { var t = me(); if (t.pic) t.pics = (Array.isArray(t.pics) ? t.pics : []).concat([t.pic]).slice(-50); t.pic = path; store('traveler_picture', { action: 'upload' }); draw(); },
          function (e) { alertNote('Your picture was not saved: ' + e.message); }); };
    inp.click();
  }
  function square(file) { return new Promise(function (ok, no) { var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () { var s = Math.min(img.naturalWidth, img.naturalHeight); if (!s) { URL.revokeObjectURL(url); return no(new Error('That file is not a picture.')); }
      var n = Math.min(400, s), cv = document.createElement('canvas'); cv.width = cv.height = n; var g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, n, n);
      g.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, n, n); URL.revokeObjectURL(url);
      (function enc(q) { cv.toBlob(function (b) { if (!b) return no(new Error('That picture could not be read.')); if (b.size > 480 * 1024 && q > 0.5) return enc(q - 0.1); ok(b); }, 'image/jpeg', q); })(0.86); };
    img.onerror = function () { URL.revokeObjectURL(url); no(new Error('That file could not be opened as a picture. Try a JPEG or PNG.')); }; img.src = url; }); }
  function suggest(name) { var s = String(name || 'traveler').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 18); return (s.length >= 3 ? s : 'traveler') + '_' + (new Date().getFullYear() % 100); }
  function alertNote(text) { var x = X(); if (x.openDialog) x.openDialog('Traveler Profile', '<p>' + esc(text) + '</p>', function () { return null; }); }
  function friendsHtml(t, s) {
    var mine = t.handle ? link('friends') : '', known = {}; t.friends.forEach(function (f) { known[f.h] = 1; }); known[t.handle] = 1;
    // one box and Search (Logan 12:16Z). It finds travellers by name, handle or location, alone or combined (12:25Z), each only as
    // far as their privacy levels let you see. The box stays blank until you type, and suggests as you type; a card link still adds a friend
    var h0 = '<h2 id="traveler-h">Friends</h2>' +
      '<form class="tp-find" data-tp-form="find"><input type="search" name="q" maxlength="2000" spellcheck="false" autocomplete="off" list="tp-find-list" value="' + esc(lastQ) + '" aria-label="Search a friend"><datalist id="tp-find-list"></datalist><button type="submit" class="btn small">Search</button></form>' +
      (findMsg ? '<p class="small" role="status">' + esc(findMsg) + '</p>' : '') +
      (found && found.length ? '<div class="list">' + found.map(function (r) { var c = r.c; return personRow(c, known[c.h] ? '<span class="pill current">Added</span>' : !cloud.ready() ? '<span class="small">Sign in to add</span>' : '<button type="button" class="btn small" data-tp="request" data-h="' + esc(c.h) + '">Add friend</button>', s, r.why); }).join('') + '</div>' : '') +
      (mine ? '<details class="tp-mylink"><summary>Send your card link</summary><p class="small">It shows the parts you set to Public and Friends.</p><textarea readonly rows="3" class="tp-link" aria-label="Your card link">' + esc(mine) + '</textarea><div class="acts tp-acts"><button type="button" class="btn small ghost" data-tp="copy">Copy my link</button>' +
        (navigator.share ? '<button type="button" class="btn small ghost" data-tp="native-share">Share…</button>' : '') + '</div></details>' : '<p class="small">Set up your handle in <a href="#traveler/settings">Settings</a> to get your own card link.</p>');
    var inc = t.friends.filter(function (f) { return f.status === 'incoming'; });
    if (inc.length) h0 += '<h3 class="tp-sec">Friend requests</h3><div class="list">' + inc.map(function (f) { return personRow(f.card || { h: f.h }, '<button type="button" class="btn small" data-tp="accept" data-h="' + esc(f.h) + '">Accept</button><button type="button" class="btn small ghost" data-tp="unfriend" data-h="' + esc(f.h) + '">Decline</button>', s); }).join('') + '</div>';
    // recommendations: friends of your friends (from their cards), the account service's picks, and trip invitees not yet friends
    var fof = {}; t.friends.forEach(function (f) { ((f.card && f.card.fr) || []).forEach(function (x) { if (!known[x]) (fof[x] = fof[x] || []).push(f.h); }); });
    var recs = Object.keys(fof).sort(function (a, b) { return fof[b].length - fof[a].length || a.localeCompare(b); }).slice(0, 12).map(function (x) {
      return { c: { h: x }, why: 'Friend of ' + fof[x].slice(0, 3).map(function (y) { return '@' + y; }).join(', ') + (fof[x].length > 3 ? ' and ' + (fof[x].length - 3) + ' more' : '') }; });
    (sugg || []).forEach(function (g) { if (!known[g.c.h] && !recs.some(function (q) { return q.c.h === g.c.h; })) recs.push(g); });
    var seenE = {}, inv = t.invites.filter(function (v) { if (v.status === 'accepted' || seenE[v.email]) return false; seenE[v.email] = 1; return true; }).slice(0, 8);
    var h2 = '<h3 class="tp-sec">Recommended for you</h3>' + (recs.length || inv.length ? '<div class="list">' + recs.map(function (q) {
        return personRow(q.c, cloud.ready() ? '<button type="button" class="btn small" data-tp="request" data-h="' + esc(q.c.h) + '">Add friend</button>' : '<span class="small">Ask for their card link</span>', s, q.why); }).join('') +
      inv.map(function (v) { var trip = X().db.trips.filter(function (x) { return x.id === v.tripId; })[0];
        return '<div class="row"><div class="ico" aria-hidden="true">✉️</div><div><div class="title">' + esc(v.email) + '</div><div class="meta">You invited them to ' + esc(trip ? trip.name : v.tripName || 'a trip') + '</div></div><div class="acts">' +
          (mine ? '<a class="btn small ghost" href="mailto:' + esc(encodeURIComponent(v.email).replace(/%40/g, '@')) + '?subject=' + encodeURIComponent('Be my friend on Traveler Ai') + '&amp;body=' + encodeURIComponent('Here is my Traveler Ai card: ' + mine) + '">Send my card</a>' : '') + '</div></div>'; }).join('') + '</div>'
      : '<p class="small">Recommendations come from your friends\' friends' + (cloud.ready() ? ', travellers who have been where you have' : '') + ' and the people you invite to trips. Add a friend to get started.</p>');
    var h3 = t.invites.length ? '<h3 class="tp-sec">Trip invites sent</h3><div class="list">' + t.invites.slice().reverse().map(function (v) { var trip = X().db.trips.filter(function (x) { return x.id === v.tripId; })[0];
      return '<div class="row"><div class="ico" aria-hidden="true">🧳</div><div><div class="title">' + esc(trip ? trip.name : v.tripName || 'A trip') + '</div><div class="meta">' + esc(v.email) + ' · sent ' + esc(v.sent) + '</div></div><div class="acts"><span class="pill ' + (v.status === 'accepted' ? 'current' : 'upcoming') + '">' + (v.status === 'accepted' ? 'Joined' : 'Invited') + '</span></div></div>'; }).join('') + '</div>' : '';
    return h0 + friendList(t, s) + togetherHtml(t) + h2 + h3 + (cloud.ready() ? '' : '<p class="small">Sign in to see what friends share with friends, and to add friends from the results.</p>');
  }
  function personRow(c, acts, s, why) { var st = c.st, n = s ? Object.keys(s.countries).filter(function (k) { return (c.cc || []).indexOf(k) >= 0; }).length : 0;
    return '<div class="row"><div class="ico" aria-hidden="true">' + avatar(c, '🙂') + '</div><div><div class="title">' + (c.n ? esc(c.n) + ' <span class="small">@' + esc(c.h) + '</span>' : '@' + esc(c.h)) + '</div><div class="meta">' +
      [why || '', st ? st.c + ' countries · ' + dist(st.km) : '', n ? n + ' countries in common' : ''].filter(Boolean).map(esc).join(' · ') + '</div></div><div class="acts">' + acts + '</div></div>'; }
  // Trips together (Logan 2026-12-07): the trips a friend is on with you, matched by their handle, their card's name or the
  // part of the invite address before the @, newest first
  function together(f) { var c = f.card || {}, h = String(f.h || '').toLowerCase(), n = String(c.n || '').trim().toLowerCase();
    return (X().db.trips || []).filter(function (tr) { return (tr.invites || []).some(function (i) {
      var hh = String(i.handle || '').replace(/^@/, '').toLowerCase(), nm = String(i.name || '').trim().toLowerCase(), em = String(i.email || '').split('@')[0].toLowerCase();
      return (hh && hh === h) || (n && nm === n) || (em && em === h); }); })
      .sort(function (a, b) { return String(b.start || '').localeCompare(String(a.start || '')); }); }
  function togetherList(trips) { var today = X().today();
    return '<div class="list tp-together">' + trips.map(function (tr) { var when = tr.end && tr.end < today ? 'past' : tr.start && tr.start > today ? 'upcoming' : 'current';
      return '<div class="row"><div class="ico" aria-hidden="true">🧳</div><div><a class="title" href="#trip/' + esc(tr.id) + '">' + esc(tr.name || tr.destination || 'A trip') + '</a>' +
        '<div class="meta">' + [tr.destination || '', tr.start ? longDay(tr.start) + (tr.end ? ' to ' + longDay(tr.end) : '') : ''].filter(Boolean).map(esc).join(' · ') + '</div></div>' +
        '<div class="acts"><span class="pill ' + when + '">' + (when === 'past' ? 'Past' : when === 'upcoming' ? 'Upcoming' : 'Under way') + '</span></div></div>'; }).join('') + '</div>'; }
  function togetherHtml(t) { var any = false;
    var h = t.friends.filter(function (f) { return f.status === 'friends' || f.status === 'saved'; }).map(function (f) { var tr = together(f); if (!tr.length) return ''; any = true;
      return '<h4 class="tp-tog-who">' + esc((f.card && f.card.n) || '@' + f.h) + ' <span class="small">@' + esc(f.h) + ' · ' + tr.length + (tr.length === 1 ? ' trip' : ' trips') + '</span></h4>' + togetherList(tr); }).join('');
    return '<h3 class="tp-sec">Trips together</h3>' + (any ? h : '<p class="empty">No trips with friends yet. Invite a friend in Edit trip and the trip shows here.</p>'); }
  function isAdmin() { try { return !!(TA._account && TA._account().admin); } catch (e) { return false; } }
  function longDay(d) { var m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return String(d || '');
    return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1]; }
  function friendList(t, s) {
    var fr = t.friends.filter(function (f) { return f.status !== 'incoming'; }).slice().sort(function (a, b) { var o = { incoming: 0, friends: 1, requested: 2, saved: 3 }; return (o[a.status] || 3) - (o[b.status] || 3) || a.h.localeCompare(b.h); });
    var h = '<h3 class="tp-sec">Your friends <span class="small">' + fr.filter(function (f) { return f.status === 'friends' || f.status === 'saved'; }).length + '</span></h3>' +
      (fr.length > 6 ? '<input type="search" class="tp-filter" data-tp="filter" placeholder="Search your friends" aria-label="Search your friends">' : '') +
      (fr.length ? '<div class="list tp-friends">' + fr.map(function (f) { var c2 = f.card || {}, st = c2.st, n = Object.keys(s.countries).filter(function (k) { return (c2.cc || []).indexOf(k) >= 0; }).length;
        return '<div class="row" data-name="' + esc(((c2.n || '') + ' ' + f.h).toLowerCase()) + '"><div class="ico" aria-hidden="true">' + avatar(c2, '🙂') + '</div><div><button type="button" class="open title" data-tp="open-friend" data-h="' + esc(f.h) + '">' + esc(c2.n || '@' + f.h) + '</button> <span class="small">@' + esc(f.h) + '</span>' +
          (f.status === 'incoming' ? ' <span class="pill upcoming">Wants to be friends</span>' : f.status === 'requested' ? ' <span class="pill past">Request sent</span>' : '') +
          '<div class="meta">' + [st ? st.c + ' countries · ' + dist(st.km) : '', n ? n + ' in common' : '', f.since ? 'friends since ' + esc(longDay(f.since)) : ''].filter(Boolean).join(' · ') + '</div></div><div class="acts">' +
          (f.status === 'incoming' ? '<button type="button" class="btn small" data-tp="accept" data-h="' + esc(f.h) + '">Accept</button>' : '') +
          '</div></div>'; }).join('') + '</div>'      // no Remove on the list (Logan 2026-12-07)
        : '<p class="empty">No friends yet. Find them above, or send your card link.</p>');
    return h;
  }
  function addFriend(c, status) { var t = me(), f = t.friends.filter(function (x) { return x.h === c.h; })[0];
    if (f) { f.card = c; if (f.status === 'requested' && status === 'saved') f.status = 'saved'; } else { if (t.friends.length >= 1000) return; t.friends.push({ h: c.h, card: c, status: status, since: X().today() }); }
    store('traveler_friend_add', { status: status }); draw(); }

  // ---- events -----------------------------------------------------------------------------------------------------------
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-tp]'); if (!b) return; var t = me(), a = b.dataset.tp;
    if (a === 'edit') editDialog();
    else if (a === 'picture') pickPicture();
    else if (a === 'nopic') { if (t.pic) { t.pics = (Array.isArray(t.pics) ? t.pics : []).concat([t.pic]).slice(-50); t.pic = ''; store('traveler_picture', { action: 'emoji' }); cloud.picture(null).catch(function () {}); draw(); } }
    else if (a === 'passport') { if (TA.passport) TA.passport.open(); }
    else if (a === 'country') { if (TA.passport) TA.passport.open({ country: b.dataset.cc }); }
    else if (a === 'papers') { if (TA.passport) TA.passport.open({ page: 1 }); }
    else if (a === 'account') { if (TA.account && TA.account.open) TA.account.open(); }
    else if (a === 'acct-add') acctDialog(b.dataset.k, null, b.dataset.c);
    else if (a === 'acct-quick') acctDialog(b.dataset.k, null, b.dataset.c, b.dataset.n);
    else if (a === 'acct-tab') { rTab = b.dataset.c; draw(); }
    else if (a === 'past-tab') { ptTab = b.dataset.c === 'journeys' ? 'journeys' : 'trips'; draw(); }
    else if (a === 'acct-atab') { aTab = b.dataset.c; draw(); }
    else if (a === 'acct-edit') { var re = rList().filter(function (r) { return r.id === b.dataset.id; })[0]; if (re) acctDialog(re.kind, re); }
    else if (a === 'acct-arch') { var ra = rList().filter(function (r) { return r.id === b.dataset.id; })[0]; if (ra) { ra.archived = !ra.archived; ra.at = rNow(); ra.by = pid(); rSave(); rPush([ra]).catch(function () { /* goes up on the next visit */ }); } }
    else if (a === 'acct-show') { rArch = !rArch; draw(); }
    else if (a === 'export') { var x = document.getElementById('export-open'); if (x) x.click(); }
    else if (a === 'units') setUnits(b.dataset.u);
    else if (a === 'theme') { if (window.TA_THEME) { window.TA_THEME.set(b.dataset.v); t.theme = b.dataset.v; store('traveler_theme', { theme: b.dataset.v }); draw(); } }
    else if (a === 'request') { var rh = b.dataset.h; b.disabled = true; cloud.request(rh).then(function (st) { addFriend((found || []).concat((sugg || []).map(function (g) { return g.c; })).filter(function (c) { return c.h === rh; })[0] || { v: 1, h: rh }, st === 'accepted' ? 'friends' : 'requested'); syncFriends(); }, function (e) { b.disabled = false; alertNote(e.message); }); }
    else if (a === 'sync') syncFriends();
    else if (a === 'copy') { var ta = document.querySelector('.tp-link'); if (ta) { ta.select(); (navigator.clipboard ? navigator.clipboard.writeText(ta.value) : Promise.reject()).then(function () { b.textContent = 'Copied'; }, function () { try { document.execCommand('copy'); b.textContent = 'Copied'; } catch (e) { /* select and copy by hand */ } }); } }
    else if (a === 'native-share') { var l = document.querySelector('.tp-link'); if (l) navigator.share({ title: 'My Traveler Ai profile', text: 'Travel with me on Traveler Ai: @' + t.handle, url: l.value }).catch(function () {}); }
    else if (a === 'add-friend' && shown) { addFriend(shown, 'saved'); }
    else if (a === 'refresh-friend' && shown && isAdmin()) { addFriend(shown, 'saved'); }
    else if (a === 'open-friend') { location.hash = '#traveler/@' + b.dataset.h; }
    else if (a === 'accept') { var h = b.dataset.h; cloud.respond(h, true).then(syncFriends, function (e) { alertNote(e.message); }); }
    else if (a === 'unfriend') { var g = t.friends.filter(function (x) { return x.h === b.dataset.h; })[0]; if (!g || !confirm('Remove @' + g.h + ' from your friends?')) return;
      t.friends = t.friends.filter(function (x) { return x !== g; }); if (cloud.ready()) cloud.respond(g.h, false).catch(function () {}); store('traveler_friend_remove'); draw(); }
  });
  document.addEventListener('change', function (ev) { var s = ev.target; if (!s.dataset || !s.dataset.tp) return;
    if (s.dataset.tp === 'view') { viewAs = s.value; draw(); }
    else if (s.dataset.tp === 'vis') { var t = me(); if (FIELDS.some(function (f) { return f[0] === s.dataset.f; }) && LEVELS.some(function (l) { return l.id === s.value; })) { t.vis[s.dataset.f] = s.value; store('traveler_privacy', { field: s.dataset.f, level: s.value }); draw(); } } });
  window.addEventListener('ta:units', function () { draw(); });
  document.addEventListener('submit', function (ev) { var f = ev.target; if (!f.dataset || f.dataset.tpForm !== 'find') return; ev.preventDefault();
    var v = String(f.q.value || '').trim(); lastQ = v.slice(0, 80); var m = v.match(/[?&]card=([A-Za-z0-9_-]+)/), c = m ? readCard(dec(m[1])) : null; found = null;
    if (c) { lastQ = ''; if (c.h === me().handle) findMsg = 'That is your own card.'; else { addFriend(c, 'saved'); findMsg = '@' + c.h + ' is now in your friends.'; } draw(); return; }
    var q = v.replace(/^@/, '').slice(0, 80);
    if (!cloud.searchable()) { findMsg = 'Search is not on here. Paste the card link your friend sent you.'; draw(); return; }
    if (q.length < 2) { findMsg = 'Type at least two letters.'; draw(); return; }
    findMsg = 'Searching…'; draw(); remember(q);
    cloud.search(q, countriesNamed(q)).then(function (rows) {
      found = (rows || []).map(function (x) { var c = readCard(x.card) || (HANDLE.test(x.handle) ? { v: 1, h: x.handle } : null); return c ? { c: c, why: x.why ? 'Matched: ' + x.why : '' } : null; }).filter(Boolean);
      findMsg = found.length ? '' : 'No traveller found for "' + q + '".'; draw(); }, function (e) { findMsg = e.message; draw(); }); });
  // each word typed that names a country ("japan", "JP", "new zealand") gets its code, in the word's place, so travellers
  // who have been there are found; the server pairs cc[i] with word i
  // a country's code from a typed word. It has its own name: as a second countryOf it replaced the one above (a later function
  // of the same name wins), so no journey found its country and the profile showed no countries, no flag and no stamps.
  function countryCode(t) { var C = window.TA_PLACES && window.TA_PLACES.COUNTRY, best = ''; if (!C || !t) return '';
    Object.keys(C).some(function (k) { var nm = String(C[k][0] || '').toLowerCase(); if (k.toLowerCase() === t || nm === t) { best = k; return true; } if (!best && t.length >= 4 && nm.indexOf(t) === 0) best = k; return false; });
    return best; }
  function countriesNamed(q) { var w = q.toLowerCase().trim().split(/\s+/).slice(0, 4), out = w.map(function () { return ''; });
    w.forEach(function (x, i) { var two = i + 1 < w.length ? countryCode(x + ' ' + w[i + 1]) : ''; if (two) { out[i] = out[i + 1] = two; } else if (!out[i]) out[i] = countryCode(x); });
    return out; }
  // what this profile searched, newest first, kept with the profile on this device (every save tied to a profile)
  function remember(q) { var t = me(), k = q.toLowerCase(); t.recent = [q].concat((Array.isArray(t.recent) ? t.recent : []).filter(function (x) { return String(x).toLowerCase() !== k; })).slice(0, 12);
    if (!DEMO) { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* kept for this visit */ } }
    if (HOOK && HOOK.event) { try { HOOK.event('traveler_search', { profile: pid(), words: q.split(/\s+/).length }); } catch (e) { /* a sync fault never stops the app */ } } }
  // type-ahead (12:25Z "learn and predict text using database and recommendation responses"): the last word typed is
  // completed from this profile's past searches, its friends and recommendations, country names, and the database's
  // names, handles and places; the words before it are kept, so "dana ro" offers "dana Rome"
  var ahead = 0, aheadSeq = 0;
  function predict(inp) { var v = inp.value, list = document.getElementById('tp-find-list'); if (!list) return;
    var m = v.match(/^(.*?)(\S*)$/), pre = m[1], last = m[2].toLowerCase(), t = me(), seen = {}, out = [];
    function add(term) { term = String(term || '').trim(); var k = term.toLowerCase(); if (!term || seen[k] || out.length >= 10) return;
      var hit = k.indexOf(last) === 0 || k.indexOf(' ' + last) > 0 || (k.charAt(0) === '@' && k.indexOf(last.replace(/^@/, ''), 1) === 1); if (!hit || k === last) return; seen[k] = 1; out.push(pre + term); }
    function fill() { list.innerHTML = out.map(function (x) { return '<option value="' + esc(x) + '"></option>'; }).join(''); }
    if (!last) { out = []; if (!pre.trim()) (Array.isArray(t.recent) ? t.recent : []).slice(0, 6).forEach(function (r) { out.push(r); }); fill(); return; }
    (Array.isArray(t.recent) ? t.recent : []).forEach(function (r) { if (String(r).toLowerCase().indexOf(v.toLowerCase()) === 0 && r !== v) { seen[String(r).toLowerCase()] = 1; out.push(r); } });
    t.friends.concat((sugg || []).map(function (g) { return { card: g.c, h: g.c.h }; })).forEach(function (f) { var c = f.card || {}; add(c.n); add('@' + f.h); add(c.hc); });
    var C = window.TA_PLACES && window.TA_PLACES.COUNTRY; if (C && last.length >= 2) Object.keys(C).forEach(function (k) { add(C[k][0]); });
    fill();
    if (last.replace(/^@/, '').length < 1 || !cloud.searchable()) return;
    clearTimeout(ahead); var my = ++aheadSeq;
    ahead = setTimeout(function () { cloud.terms(last.replace(/^@/, '')).then(function (rows) { if (my !== aheadSeq || !Array.isArray(rows)) return; rows.forEach(function (r) { add(r.term); }); fill(); }, function () {}); }, 200); }
  document.addEventListener('input', function (ev) { var s = ev.target; if (s.name === 'q' && s.form && s.form.dataset.tpForm === 'find') { predict(s); return; } if (!s.dataset || s.dataset.tp !== 'filter') return; var q = s.value.trim().toLowerCase();
    Array.prototype.forEach.call(document.querySelectorAll('#traveler-root .tp-friends .row'), function (r) { r.hidden = q && r.dataset.name.indexOf(q) < 0; }); });
  function loadSugg() { if (!cloud.ready()) return; cloud.suggest().then(function (rows) { sugg = (rows || []).map(function (x) { var c = readCard(x.card); if (!c) return null;
      var why = [x.mutual ? x.mutual + ' mutual friend' + (x.mutual === 1 ? '' : 's') : '', x.shared ? 'been to ' + x.shared + ' of your countries' : ''].filter(Boolean).join(' · '); return { c: c, why: why }; }).filter(Boolean); if (tab === 'friends') draw(); }, function () {}); }

  // #traveler (my profile), #traveler/settings and #traveler/@handle?card=... (someone's card)
  function route() { var sub = (location.hash.match(/^#traveler\/(settings|friends|accounts)$/) || [])[1]; tab = sub || 'profile'; if (sub) { shown = null; if (sub === 'friends') { findMsg = ''; found = null; lastQ = ''; loadSugg(); syncFriends(); } draw(); return; }
    var m = location.hash.match(/^#traveler\/@([a-z0-9_.]{3,24})(?:\?(.*))?$/);
    if (m) { var q = (m[2] || '').match(/(?:^|&)card=([A-Za-z0-9_-]+)/), c = q ? readCard(dec(q[1])) : null;
      if (!c) { var f = me().friends.filter(function (x) { return x.h === m[1]; })[0]; c = f && f.card; }
      shown = c && c.h === m[1] ? c : { v: 1, h: m[1], lv: 'public' }; }
    else if (/^#traveler$/.test(location.hash)) { shown = null; viewAs = 'me'; }
    draw(); }
  window.addEventListener('hashchange', route);
  window.addEventListener('ta:account', function () { draw(); });          // Sign in or Sign-in & data follows the account
  TA.hooks.push(function () { pullOwn(); draw(); });                       // a new journey, trip or profile switch updates the page

  // the profile, to the trip form (email invites), Rova and the Windows app
  TA.traveler = {
    me: function () { var t = me(); return { handle: t.handle, name: t.name, emoji: t.emoji }; },
    url: function (h) { return '#traveler/@' + (h || me().handle); },
    cardLink: function (level) { return me().handle ? link(level === 'friends' ? 'friends' : 'public') : ''; },
    invite: function (tripId, email) { var t = me(), e = String(email || '').trim().toLowerCase(), trip = X().db.trips.filter(function (x) { return x.id === tripId; })[0];
      if (typeof tripId !== 'string' || !tripId || !/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(e)) return null;   // a new trip is not saved yet: its name is read when shown
      var v = t.invites.filter(function (x) { return x.tripId === tripId && x.email === e; })[0];
      if (!v) { if (t.invites.length >= 500) t.invites.shift(); v = { id: X().uid(), tripId: tripId, tripName: trip ? clean(trip.name, 60) : '', email: e, sent: X().today(), status: 'sent' }; t.invites.push(v); store('trip_invite', { trip: tripId }); draw(); }
      return { id: v.id, link: t.handle ? link('friends', trip ? '&trip=' + encodeURIComponent(clean(trip.name, 60)) : '') : base() };
    },
    accepted: function (inviteId, handle) { var t = me(), v = t.invites.filter(function (x) { return x.id === inviteId; })[0]; if (!v) return false; v.status = 'accepted'; if (HANDLE.test(handle || '')) v.handle = handle; store('trip_invite_accept', { trip: v.tripId }); draw(); return true; },
    confirmed: function () { var s = confirmed(); return { journeys: s.journeys, km: Math.round(s.km), countries: Object.keys(s.countries).sort(), cities: Object.keys(s.cities).sort(), trips: s.trips.length, badges: earned(s).map(function (b) { return b[2]; }) }; },
    units: units, setUnits: setUnits, dist: dist, countryOf: countryOf,
    holder: function () { var t = me(), s = confirmed(), hc = t.home ? countryOf(t.home) : null; return { handle: t.handle, name: t.name, emoji: t.emoji, home: t.home, homeCC: hc ? hc.code : '', since: s.first, countries: Object.keys(s.countries).length }; },
    // passport stamps added by hand (travel from before the log): country code, city, date, entry (the default) or exit; the rest come from the log
    stamps: { list: function () { return JSON.parse(JSON.stringify(me().stamps)); },
      add: function (cc, city, date, type) { var P = window.TA_PLACES, t = me(); if (!P || !P.COUNTRY[cc] || !/^\d{4}-\d\d-\d\d$/.test(date || '') || t.stamps.length >= 500) return null;
        var st = { id: X().uid(), cc: cc, city: clean(city, 60), date: date }; if (type === 'exit') st.type = 'exit'; t.stamps.push(st); store('passport_stamp_add', { cc: cc }); return st.id; },
      remove: function (id) { var t = me(), n = t.stamps.length; t.stamps = t.stamps.filter(function (x) { return x.id !== id; }); if (t.stamps.length !== n) store('passport_stamp_remove'); return t.stamps.length !== n; } },
    // travel papers (papers.js; Logan 2026-12-07 07:02Z: "passport info - viewable only by the user ... attach all details to the
    // profile details file"): the booklet, trusted-traveller programs, entry approvals and visas of this travel profile, as a
    // kind, a country and dates. They sit in the profile's own record, which never goes on a card: signed in, it is the copy
    // only the owner can read. Never a document number: a note that holds one is refused. Nothing is deleted (archive).
    papers: { list: function (arch) { return JSON.parse(JSON.stringify(me().papers.filter(function (p) { return arch || !p.archived; }))); },
      put: function (o) { var P = window.TA_PLACES, t = me(), day = /^\d{4}-\d\d-\d\d$/, now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'); o = o || {};
        var r = o.id ? t.papers.filter(function (p) { return p.id === o.id; })[0] : null, txt = [o.label, o.note].join(' ').replace(/\b\d{4}-\d\d-\d\d\b/g, '');
        if (o.id && !r) return { error: 'That one is no longer here.' };
        if (!/^[a-z_]{2,20}$/.test(o.kind || '')) return { error: 'Choose what it is.' };
        if (o.cc && !(P && P.COUNTRY[o.cc])) return { error: 'Choose a country from the list.' };
        if ((o.issued && !day.test(o.issued)) || (o.expires && !day.test(o.expires))) return { error: 'Give the dates as dates.' };
        if (o.issued && o.expires && o.expires < o.issued) return { error: 'It expires after it is issued.' };
        if (NUMBERISH.test(txt)) return { error: 'That looks like a document number. Leave it out: Traveler Ai keeps dates, never passport, ID or membership numbers.' };
        if (!r && t.papers.length >= MAX_PAPERS) return { error: 'A profile keeps up to ' + MAX_PAPERS + ' travel papers.' };
        if (!r) { r = { id: 'pa-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), added: now }; t.papers.push(r); }
        Object.assign(r, { kind: o.kind, label: clean(o.label, 60), cc: o.cc || '', issued: o.issued || '', expires: o.expires || '', note: clean(o.note, 200), at: now, by: pid() });
        store('travel_paper_save', { kind: r.kind }); return { id: r.id }; },
      archive: function (id, on) { var r = me().papers.filter(function (p) { return p.id === id; })[0]; if (!r) return false;
        if (on === false) delete r.archived; else r.archived = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'); r.at = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'); store('travel_paper_' + (on === false ? 'restore' : 'archive'), { kind: r.kind }); return true; } },
    redraw: function () { draw(); },
    _test: { readCard: readCard, enc: enc, dec: dec, card: card, HANDLE: HANDLE }
  };
  // Rova knows the profile: "my badges", "how many countries", "my friends"
  if (Array.isArray(TA.rovaHooks)) TA.rovaHooks.push(function (q) { var s = String(q || '').toLowerCase(); if (!/\b(badge|badges|countries|friends?|handle|profile)\b/.test(s)) return null;
    var c = TA.traveler.confirmed(), t = me();
    if (/badge/.test(s)) return c.badges.length ? 'Your badges: ' + c.badges.join(', ') + '.' : 'No badges yet. Your first comes with your first journey on record.';
    if (/countr/.test(s)) return 'You have been to ' + c.countries.length + ' ' + (c.countries.length === 1 ? 'country' : 'countries') + (c.countries.length ? ': ' + c.countries.map(countryName).join(', ') : '') + '.';
    if (/friend/.test(s)) return t.friends.length ? 'Your friends: ' + t.friends.map(function (f) { return '@' + f.h; }).join(', ') + '.' : 'No friends yet. Choose Add a friend on your Traveler Profile.';
    return t.handle ? 'You are @' + t.handle + '. Open your Traveler Profile to edit it or add friends.' : 'You have no handle yet. Set one up in your Traveler Profile.'; });
  if (TA.account && Array.isArray(TA.account.onChange)) TA.account.onChange.push(function (on) { if (on) { pulled = {}; pullOwn(true); syncFriends(); } });
  route(); syncFriends(); pullOwn();
})();
