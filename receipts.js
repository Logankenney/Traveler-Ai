// Traveler Ai receipts (2026-12-04, Logan 09:10Z: "within the trips add a function to upload, hotel reciepts, uber-lyft-taxi
// etc reciepts, activity reciepts etc for ALL potential informatin grabs"). On a trip's page, **Add receipts** takes photos
// or screenshots (read by the text reader scan.js keeps beside the site), PDFs, saved emails (.eml, .html, .txt) or pasted
// text, and reads each one on this device: the kind (hotel, ride, restaurant, bar, café, activity, tour, transport, other),
// the merchant, date and time, check-in and check-out and nights, pickup and drop-off, distance and duration, total,
// subtotal, tax, tip and fees, currency, confirmation number, guests and address. A review screen shows every receipt
// with its fields to correct; each one either fills the trip's matching stay, plan or journey (its cost, dates and place)
// or becomes a new one. The picture and the text are never kept or sent, and card numbers are never read.
// The receipt agent (09:11Z: "review inputs via agent and assign the log to the potenial trip input for dating, placing
// and cost basis"; Travel's trv_ta_import, running here on the page): for each receipt it picks the likeliest trip by
// date, place and currency, the day of that trip and where the traveller was that day, and the entry whose cost the
// receipt is, and puts that to Logan on the review screen with its reasons. Receipts can be added from a trip's page
// or from Trips (Add receipts), where the agent chooses the trip.
(function () {
  'use strict';
  var TA = window.TravelerAi; if (!TA || !TA.ext) return;
  function X() { return TA.ext(); }
  var CUR = { 'US$': 'USD', 'C$': 'CAD', 'CA$': 'CAD', 'A$': 'AUD', 'AU$': 'AUD', 'NZ$': 'NZD', 'HK$': 'HKD', 'S$': 'SGD', 'R$': 'BRL', 'MX$': 'MXN', '€': 'EUR', '£': 'GBP', '¥': 'JPY', '₹': 'INR', '₩': 'KRW', '฿': 'THB', '₱': 'PHP', '₫': 'VND', '₺': 'TRY', 'zł': 'PLN', 'kr': 'SEK', 'Fr.': 'CHF' };
  var CODES = 'USD|EUR|GBP|JPY|CAD|AUD|NZD|CHF|SEK|NOK|DKK|PLN|CZK|HUF|MXN|BRL|INR|CNY|HKD|SGD|KRW|THB|TRY|ZAR|AED|ILS|PHP|VND|IDR|MYR|TWD|ISK';
  var AMT = new RegExp('(US\\$|CA?\\$|AU?\\$|NZ\\$|HK\\$|S\\$|R\\$|MX\\$|[$€£¥₹₩฿₱₫₺]|\\b(?:' + CODES + ')\\b)?\\s?(-?\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?(?!\\d)|-?\\d+(?:[.,]\\d{1,2})?(?!\\d))\\s?(\\b(?:' + CODES + ')\\b|zł|kr|€)?', 'g');
  var BRAND = /\b(uber|lyft|bolt|grab|didi|free ?now|ola|careem|cabify|curb|yellow cab|addison lee|blacklane|gett)(?=\b|[A-Z])/i;
  var RIDE = /\b(uber\w*|lyft|taxi|cab\b|bolt|grab|didi|free ?now|ola\b|careem|cabify|via\b|curb|yellow cab|addison lee|blacklane|gett|kapten|rideshare|your ride|thanks for riding|trip with)\b/i;
  var KINDS = [   // [category, test]: the first that fits names the receipt's kind
    ['ride', RIDE],
    ['hotel', /\b(hotel|motel|inn\b|resort|suites?\b|hostel|lodge|guest ?house|b&b|airbnb|vrbo|booking\.com|check-?in|check-?out|folio|room (?:charge|rate|no)|nights?\b|occupancy tax|city tax|tourist tax)\b/i],
    ['bar', /\b(bar\b|pub\b|tavern|brewery|taproom|cocktail|wine bar|speakeasy|beer|pint)\b/i],
    ['drink', /\b(caf[eé]|coffee|espresso|latte|cappuccino|starbucks|tea ?house|bakery)\b/i],
    ['restaurant', /\b(restaurant|bistro|brasserie|trattoria|osteria|taberna|tasca|cantina|izakaya|diner|grill|kitchen|eatery|sushi|ramen|pizzeria|server:?|table\s*#?\s*\d|covers|gratuity|dine-?in|food)\b/i],
    ['daytrip', /\b(day trip|excursion|tour\b|guided|getyourguide|viator|klook|cruise|boat trip|safari)\b/i],
    ['landmark', /\b(museum|gallery|cathedral|castle|palace|temple|shrine|tower|monument|observatory|zoo|aquarium)\b/i],
    ['activity', /\b(ticket|admission|entry|entrance|pass\b|experience|activity|show|concert|theatre|theater|park|spa|class|lesson|rental)\b/i],
    ['transport', /\b(train|rail|metro|subway|bus\b|coach|ferry|tram|parking|toll|fuel|gas station|petrol|car rental|scooter|bike share|airport transfer|shuttle)\b/i]];

  function amount(raw) { var s = String(raw).replace(/\s/g, ''), n;
    if (/\d[.,]\d{3}[.,]\d{2}$/.test(s)) n = s.replace(/[.,](?=\d{3}[.,])/g, '').replace(',', '.');   // 1.234,56 or 1,234.56
    else if (/,\d{2}$/.test(s)) n = s.replace(/\./g, '').replace(',', '.');                         // 12,50
    else n = s.replace(/,(?=\d{3}\b)/g, '');
    var v = parseFloat(n); return isFinite(v) ? Math.round(v * 100) / 100 : null; }
  function amounts(line) { var out = [], m; AMT.lastIndex = 0;
    while ((m = AMT.exec(line))) { if (!m[1] && !m[3] && !/[.,]\d{1,2}$/.test(m[2])) continue;   // a bare whole number is not money
      var v = amount(m[2]); if (v != null) out.push({ v: v, cur: CUR[m[1]] || CUR[m[3]] || (m[1] && /^[A-Z]{3}$/.test(m[1]) ? m[1] : '') || (m[3] && /^[A-Z]{3}$/.test(m[3]) ? m[3] : '') || (m[1] === '$' ? '$' : '') }); }
    return out; }
  function clean(text) { return String(text || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').slice(0, 40000)
    .replace(/\b(?:\d[ -]?){12,19}\b/g, '')                                                  // card-like numbers are dropped before anything is read
    .split('\n').filter(function (l) { return !/(card (?:number|ending|no)|ending in|[x*•]{4}|visa|mastercard|amex|american express|discover|cvv|exp(?:iry|\.)? date)/i.test(l); }).join('\n'); }
  function labelled(lines, re, skip) { var hit = null;   // the last amount on a line whose label matches (and, if the amount is on the next line, that one)
    lines.forEach(function (l, i) { if (!re.test(l) || (skip && skip.test(l))) return; var a = amounts(l.replace(re, ' '));
      if (!a.length && lines[i + 1] && !/[a-z]{4}/i.test(lines[i + 1].replace(/\b(?:[A-Z]{3})\b/g, ''))) a = amounts(lines[i + 1]);
      if (a.length) hit = a[a.length - 1]; });
    return hit; }
  function sum(lines, re, skip) { var t = 0, n = 0, cur = '';
    lines.forEach(function (l) { if (re.test(l) && !(skip && skip.test(l))) { var a = amounts(l); if (a.length) { t += a[a.length - 1].v; cur = cur || a[a.length - 1].cur; n++; } } });
    return n ? { v: Math.round(t * 100) / 100, cur: cur } : null; }
  var dateIn0 = function (l, y) { var S = TA.smart; return S ? S.dates(l, y)[0] || '' : ((l.match(/\b(\d{4})-(\d{2})-(\d{2})\b/) || [])[0] || ''); };
  function timeIn(l) { var m = String(l).match(/\b(\d{1,2}):(\d{2})\s*(am|pm|a\.m\.|p\.m\.)?/i); if (!m) return ''; var h = +m[1];
    if (m[3]) { var pm = /p/i.test(m[3]); if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; } return h < 24 ? String(h).padStart(2, '0') + ':' + m[2] : ''; }
  function addr(l) { return /\b\d{1,5}[a-z]?\s+[\w'.-]+(?:\s[\w'.-]+){0,4}\s(st|street|ave|avenue|rd|road|blvd|boulevard|ln|lane|dr|drive|way|pl|place|sq|square|ct|court|hwy|highway|pkwy|parkway|terrace|row|strasse|straße|rue|via|calle|avenida)\b\.?/i.test(l) || /\b\d{4,5}(?:-\d{4})?\b.*\b[A-Z][a-z]+/.test(l) && /,/.test(l); }
  function days(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }

  // ---- one receipt's text -> its fields -----------------------------------------------------------------------------
  // ref: { year, currency } (the trip's start year and main currency: a receipt without a year or with a bare "$")
  function read(text, ref) { ref = ref || {}; var dateIn = dateIn0; text = clean(text); var lines = text.split('\n').map(function (l) { return l.trim(); }).filter(Boolean), all = lines.join('\n');
    if (!lines.length) return null;
    var y = +((all.match(/\b(20\d\d)\b/) || [])[1] || ref.year || new Date().getFullYear()), kind = 'expense';
    for (var k = 0; k < KINDS.length; k++) if (KINDS[k][1].test(all)) { kind = KINDS[k][0]; break; }
    var r = { kind: kind, category: kind === 'ride' ? 'transport' : kind, merchant: '', date: '', time: '', endDate: '', nights: '', total: '', subtotal: '', tax: '', tip: '', fees: '', currency: '',
      pickup: '', dropoff: '', distance: '', duration: '', address: '', confirmation: '', guests: '', items: 0 };
    // the merchant: a ride brand, a line naming a hotel, else the first line that is a name (not a date, amount or heading)
    var brand = all.match(BRAND); if (kind === 'ride' && brand) r.merchant = brand[1].replace(/^\w/, function (c) { return c.toUpperCase(); }).replace(/^Free ?now$/i, 'FREENOW').replace(/^Didi$/i, 'DiDi');
    if (!r.merchant && kind === 'hotel') r.merchant = (lines.filter(function (l) { return /\b(hotel|inn|resort|suites|hostel|lodge|motel)\b/i.test(l) && l.length < 60 && !/tax|charge|folio|room/i.test(l); })[0] || '');
    if (!r.merchant) r.merchant = lines.filter(function (l) { return l.length > 2 && l.length < 50 && /[a-z]{3}/i.test(l) && !amounts(l).length && !dateIn(l, y) &&
      !/^(receipt|invoice|tax invoice|order|thank|thanks|welcome|customer copy|merchant copy|bill|check|guest|date|time|tel|phone|www|http|vat|gst|page)\b/i.test(l) && !addr(l); })[0] || '';
    r.merchant = r.merchant.replace(/\s{2,}/g, ' ').slice(0, 80);
    // money: total (not subtotal), subtotal, tax, tip, fees
    var tot = labelled(lines, /\b(grand total|total (?:due|paid|charged|amount|price|cost)|amount (?:paid|due|charged)|balance (?:due|paid)?|you paid|total|charged|paid)\b/i, /sub-?total|total (?:tax|vat|savings|discount)|before tax|excl/i),
      sub = labelled(lines, /\b(sub-?total|net amount|before tax|amount before|room charges?)\b/i),
      tax = sum(lines, /\b(tax|vat|gst|hst|pst|qst|iva|tva|mwst|ust|occupancy|tourism|city tax|tourist tax|levy)\b/i, /incl(?:uded|\.)?\s+(?:in|tax)|tax ?id|tax ?no|vat (?:no|number|reg)|before tax|total|excl/i),
      tip = labelled(lines, /\b(tips?|gratuity|driver tip)\b/i, /not included|suggested|guide|%\s*=?$/i),
      fee = sum(lines, /\b(booking fee|service fee|service charge|resort fee|cleaning fee|destination fee|facility fee|surcharge|tolls?|airport fee|wait time|booking charge|processing fee)\b/i, /total|not included/i);
    if (!tot) { var every = []; lines.forEach(function (l) { every = every.concat(amounts(l)); }); every.sort(function (a, b) { return b.v - a.v; }); tot = every[0] || null; }
    var curs = [tot, sub, tax, tip, fee].filter(function (a) { return a && a.cur; }).map(function (a) { return a.cur; }), code = curs.filter(function (c) { return c !== '$'; })[0] || (all.match(new RegExp('\\b(' + CODES + ')\\b')) || [])[1];
    r.currency = code || (curs.indexOf('$') >= 0 ? (/^(USD|CAD|AUD|NZD|HKD|SGD|MXN)$/.test(ref.currency || '') ? ref.currency : 'USD') : (ref.currency || ''));
    if (r.currency && !/^(USD|PHP)$/.test(r.currency)) dateIn = function (l, yy) {   // 12/05/2025 is 12 May outside the US
      l = String(l).replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/g, function (q, a, b, c) { return +a <= 12 ? b + '/' + a + '/' + c : q; }); return dateIn0(l, yy); };
    function m(a) { return a ? String(a.v) : ''; }
    r.total = m(tot); r.subtotal = sub && tot && sub.v <= tot.v ? m(sub) : ''; r.tax = tax && (!tot || tax.v < tot.v) ? m(tax) : ''; r.tip = tip && (!tot || tip.v < tot.v) ? m(tip) : ''; r.fees = fee && (!tot || fee.v < tot.v) ? m(fee) : '';
    // when: check-in and check-out for a stay, else the first date and time
    var ci = lines.filter(function (l) { return /\b(check-?in|arrival|arrive|from)\b/i.test(l) && dateIn(l, y); })[0], co = lines.filter(function (l) { return /\b(check-?out|departure|depart|until|to)\b/i.test(l) && dateIn(l, y); })[0];
    if (kind === 'hotel' && ci) { r.date = dateIn(ci, y); if (co) { var all2 = TA.smart ? TA.smart.dates(co, y) : [dateIn(co, y)]; r.endDate = all2[all2.length - 1] || ''; } }
    if (kind === 'hotel' && !r.endDate) { var range = lines.map(function (l) { return TA.smart ? TA.smart.dates(l, y) : []; }).filter(function (d) { return d.length >= 2; })[0];
      if (range && !r.date) { r.date = range[0]; r.endDate = range[1]; } }
    if (!r.date) { var dl = lines.filter(function (l) { return dateIn(l, y); })[0]; if (dl) r.date = dateIn(dl, y); }
    var nn = all.match(/\b(\d{1,2})\s*(?:nights?|nts?\b)/i); if (nn) r.nights = nn[1];
    if (r.date && r.endDate && r.endDate > r.date) r.nights = r.nights || String(days(r.date, r.endDate)); else r.endDate = '';
    if (r.date && !r.endDate && r.nights && kind === 'hotel' && TA.plan) r.endDate = TA.plan.addDays(r.date, +r.nights);
    // rides: pickup and drop-off (labelled, or the two "time · address" lines Uber and Lyft print), distance and duration
    if (kind === 'ride') {
      var pu = lines.filter(function (l) { return /\b(pick-?up|pickup location|from|start(?:ed)?|origin)\b/i.test(l); })[0], dn = lines.filter(function (l) { return /\b(drop-?off|dropoff location|destination|end(?:ed)?|to)\b\s*[:\-]/i.test(l) || /\bdrop-?off\b/i.test(l); })[0];
      var stops = []; lines.forEach(function (l, i) { if (!timeIn(l) || amounts(l).length || /\b(trip|ride|date|requested|total|on)\b/i.test(l)) return;
        var rest = l.replace(/\b\d{1,2}:\d{2}\s*(am|pm)?/i, '').replace(/^[\s|·•\-–]+/, '');
        if (/[a-z]{3}/i.test(rest)) stops.push(l); else if (lines[i + 1] && /[a-z]{3}/i.test(lines[i + 1]) && !timeIn(lines[i + 1]) && !amounts(lines[i + 1]).length) stops.push(l + ' ' + lines[i + 1]); });
      function place(l) { return String(l || '').replace(/^.*?\b(pick-?up(?: location)?|drop-?off(?: location)?|from|to|destination|start(?:ed)?|end(?:ed)?|origin)\b\s*[:\-]?\s*/i, '').replace(/^\s*\d{1,2}[:.]\d{2}\s*(am|pm)?\s*[|·•\-–]?\s*/i, '').trim().slice(0, 120); }
      r.pickup = place(pu || stops[0]); r.dropoff = place(dn && dn !== pu ? dn : stops[1]);
      var d = all.match(/(\d+(?:[.,]\d+)?)\s*(km|kilomet(?:er|re)s?|mi\b|miles?)/i); if (d) r.distance = (parseFloat(d[1].replace(',', '.')) * (/^mi/i.test(d[2]) ? 1.609 : 1)).toFixed(1);
      var t = all.match(/(?:(\d+)\s*h(?:ours?|rs?)?\s*)?(\d+)\s*min/i); if (t) r.duration = String((+t[1] || 0) * 60 + +t[2]);
      if (pu || stops[0]) r.time = timeIn(pu || stops[0]); }
    if (!r.time) { var tl = lines.filter(function (l) { return timeIn(l) && !/check-?(in|out)/i.test(l); })[0]; if (tl) r.time = timeIn(tl); }
    r.address = (lines.filter(addr)[0] || '').slice(0, 120);
    var cre = /\b(?:confirmation|conf\.?|booking|reservation|itinerary|order|folio|receipt|invoice)[ \t]*(?:number|no\.?|code|id|#)?[ \t]*[:#]?[ \t]*([A-Z0-9][A-Z0-9-]{4,19})\b/gi, cf;
    while ((cf = cre.exec(all))) if (/\d/.test(cf[1])) { r.confirmation = cf[1].toUpperCase(); break; }
    var g = all.match(/\b(?:guests?|covers|party of|pax)[ \t]*[:#]?[ \t]*(\d{1,2})\b/i) || all.match(/\b(\d{1,2})[ \t]*(?:guests?|adults?|people|persons?|pax|covers)\b/i); if (g) r.guests = g[1];
    var PL = window.TA_PLACES; r.cities = [];
    if (PL && PL.CITY) Object.keys(PL.CITY).forEach(function (c) { if (c.length > 3 && new RegExp('\\b' + c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(all) && r.cities.indexOf(c) < 0) r.cities.push(c); });
    r.cities = r.cities.slice(0, 5);
    r.items = lines.filter(function (l) { return /^\d{1,2}\s*x?\s+[A-Za-z]/.test(l) && amounts(l).length; }).length;
    if (!r.total && !r.date && !r.merchant) return null;
    return r; }

  function details(r) { var x = X(), c = r.currency || 'USD', bits = [];
    if (r.kind === 'ride' && (r.pickup || r.dropoff)) bits.push((r.pickup || '?') + ' → ' + (r.dropoff || '?'));
    if (r.nights) bits.push(r.nights + ' night' + (r.nights === '1' ? '' : 's')); if (r.guests) bits.push(r.guests + ' guest' + (r.guests === '1' ? '' : 's'));
    if (r.distance) bits.push(X().dist(+r.distance)); if (r.duration) bits.push(r.duration + ' min'); if (r.time) bits.push('at ' + r.time);
    if (r.subtotal) bits.push('subtotal ' + x.money(+r.subtotal, c)); if (r.tax) bits.push('tax ' + x.money(+r.tax, c)); if (r.tip) bits.push('tip ' + x.money(+r.tip, c)); if (r.fees) bits.push('fees ' + x.money(+r.fees, c));
    if (r.confirmation) bits.push('no. ' + r.confirmation); if (r.items) bits.push(r.items + ' line' + (r.items === 1 ? '' : 's'));
    return bits.join(' · '); }
  function sim(a, b) { a = String(a || '').toLowerCase().replace(/[^a-z0-9 ]/g, ''); b = String(b || '').toLowerCase().replace(/[^a-z0-9 ]/g, ''); if (!a || !b) return 0;
    if (a.indexOf(b) >= 0 || b.indexOf(a) >= 0) return 1; var wa = a.split(' ').filter(function (w) { return w.length > 2; }), wb = b.split(' ');
    return wa.filter(function (w) { return wb.indexOf(w) >= 0; }).length / Math.max(1, wa.length); }
  // what a receipt fills on the trip: its stay, plan or journey (same kind, a close date, a like name, no cost yet first), else new
  function match(r, trip) { var x = X(), its = x.db.items.filter(function (i) { return i.tripId === trip.id; }), best = null, score = 0;
    its.forEach(function (i) { var s = (i.category === r.category ? 2 : 0) + 2 * sim(i.name, r.merchant) + (r.date && i.date === r.date ? 2 : r.date && i.date && Math.abs(days(i.date, r.date)) <= 1 ? 1 : 0) + (i.cost ? 0 : 1);
      if (i.category === r.category && s > score && s >= 5) { best = 'item:' + i.id; score = s; } });
    if (!best && (r.category === 'transport')) x.db.legs.filter(function (l) { return l.tripId === trip.id && !l.cost && r.date && l.depart === r.date && l.mode !== 'flight'; })
      .forEach(function (l) { if (!best) best = 'leg:' + l.id; });
    return best || 'new'; }

  // ---- the receipt agent: which trip, which day, where, which entry ------------------------------------------------
  function cityKey(s) { var x = X(), p = x.place(String(s || '').split(',')[0]); return (p ? p[0] : String(s || '').split(',')[0]).toLowerCase().trim(); }
  function stopsOf(t) { var x = X(), out = {}; [t.destination].concat(x.db.legs.filter(function (l) { return l.tripId === t.id; }).reduce(function (a, l) { return a.concat([l.from, l.to]); }, []))
    .concat(x.db.items.filter(function (i) { return i.tripId === t.id; }).map(function (i) { return i.place; })).forEach(function (c) { if (c) out[cityKey(c)] = 1; }); return out; }
  function assign(r, only) { var x = X(), best = null;
    x.db.trips.filter(function (t) { return !only || t.id === only; }).forEach(function (t) { var score = 0, why = [], st = stopsOf(t), lo = t.start || '', hi = t.end || t.start || '';
      if (r.date && lo) { if (r.date >= lo && r.date <= hi) { score += 6; why.push('dated within the trip'); } else if (r.date >= TA.plan.addDays(lo, -3) && r.date <= TA.plan.addDays(hi, 3)) { score += 3; why.push('dated just ' + (r.date < lo ? 'before' : 'after') + ' it'); } else score -= 4; }
      var hit = (r.cities || []).concat([r.address, r.pickup, r.dropoff]).filter(function (c) { return c && st[cityKey(c)]; })[0]; if (hit) { score += 4; why.push('in ' + hit.split(',')[0]); }
      if (r.currency && t.currency && r.currency === t.currency.toUpperCase()) { score += 1; why.push('paid in ' + r.currency); }
      if (!best || score > best.score) best = { trip: t, score: score, why: why }; });
    if (!best || (!only && best.score < 3)) return { tripId: '', why: 'no trip fits its date or place', day: '', where: '' };
    var t = best.trip, ds = r.date ? TA.plan.days(t) : [], k = -1; ds.forEach(function (d, i) { if (d.date === r.date) k = i; });
    var where = k >= 0 ? ds[k].where || '' : '', day = k >= 0 ? 'day ' + (k + 1) + (where ? ', in ' + where : '') : '';
    return { tripId: t.id, why: best.why.join(', ') || 'the trip you added it to', day: day, where: where }; }

  // ---- files -> text (on this device) -------------------------------------------------------------------------------
  function decodeQP(s) { return s.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, function (m, h) { return String.fromCharCode(parseInt(h, 16)); }); }
  function utf8(s) { try { return decodeURIComponent(escape(s)); } catch (e) { return s; } }
  function html(s) { return s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d|table)>/gi, '\n').replace(/<\/t[dh]>/gi, ' ').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); }).replace(/&[a-z]+;/g, ' '); }
  function eml(s) { var parts = s.split(/\n--[^\n]+\n/), best = '';   // the text (or html) part of a saved email, decoded
    parts.forEach(function (p) { var h = p.split(/\r?\n\r?\n/)[0] || '', body = p.slice(h.length).trim(); if (!/content-type:\s*text\/(plain|html)/i.test(h) && parts.length > 1) return;
      if (/transfer-encoding:\s*base64/i.test(h)) { try { body = utf8(atob(body.replace(/\s/g, ''))); } catch (e) { return; } } else if (/quoted-printable/i.test(h)) body = utf8(decodeQP(body));
      if (/text\/html/i.test(h) || /<html|<table|<div/i.test(body)) body = html(body); if (body.length > best.length || /text\/plain/i.test(h) && body.length > 40) best = body; });
    return best || html(s); }
  function inflate(bytes) { return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
  function latin(b) { var s = ''; for (var i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; }
  function pdfText(buf) { var raw = latin(new Uint8Array(buf)), re = /<<([^]*?)>>\s*stream\r?\n/g, m, jobs = [];   // the text a simple PDF draws (Tj, TJ), page order
    while ((m = re.exec(raw))) { var start = m.index + m[0].length, end = raw.indexOf('endstream', start); if (end < 0) break;
      var data = new Uint8Array(buf.slice(start, end)); jobs.push(/FlateDecode/.test(m[1]) ? inflate(data).then(latin, function () { return ''; }) : Promise.resolve(/Filter/.test(m[1]) ? '' : latin(data))); re.lastIndex = end; }
    return Promise.all(jobs).then(function (streams) { var out = [];
      streams.forEach(function (s) { if (!/\bBT\b/.test(s)) return; var line = '';
        s.replace(/(\[(?:[^\]\\]|\\.)*\]\s*TJ|\((?:[^)\\]|\\.)*\)\s*(?:Tj|'|")|T\*|Td|TD|Tm|ET)/g, function (op) {
          if (/^(T\*|Td|TD|Tm|ET)$/.test(op)) { if (line.trim()) out.push(line.trim()); line = ''; return op; }
          op.replace(/\(((?:[^)\\]|\\.)*)\)|(-?\d+(?:\.\d+)?)/g, function (q, str, gap) { if (str != null) line += str.replace(/\\(\d{3})/g, function (a, o) { return String.fromCharCode(parseInt(o, 8)); }).replace(/\\n/g, ' ').replace(/\\(.)/g, '$1'); else if (gap && +gap < -200) line += ' '; return q; });
          return op; }); if (line.trim()) out.push(line.trim()); });
      return out.join('\n'); }); }
  function fileText(f) { var name = f.name || '', S = window.TravelerAiScan;
    if (/^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|bmp|heic)$/i.test(name)) {
      if (!S || !S.ocr) return Promise.resolve({ note: 'The text reader is not on this page, so ' + name + ' could not be read. Paste its text instead.' });
      return S.ocr(f).then(function (t) { return { text: t, how: 'photo' }; }, function () { return { note: name + ': the text reader is not installed here. Paste the receipt\'s text instead.' }; }); }
    if (/pdf$/i.test(f.type) || /\.pdf$/i.test(name)) return f.arrayBuffer().then(pdfText).then(function (t) {
      return /[a-z]{3}.*\d/i.test(t) ? { text: t, how: 'PDF' } : { note: name + ': this PDF holds a picture of the receipt, not its text. Take a screenshot of it and add that.' }; }, function () { return { note: name + ' could not be opened.' }; });
    return f.text().then(function (t) { return { text: /\.eml$/i.test(name) || /^(received|from|mime-version|return-path):/im.test(t.slice(0, 2000)) ? eml(t) : /<html|<body|<table/i.test(t) ? html(t) : t, how: 'file' }; }); }

  // ---- the dialog, the review, into the trip ------------------------------------------------------------------------
  var ACCEPT = 'image/*,.pdf,.eml,.html,.htm,.txt,.mht';
  function tripOf(id) { return X().db.trips.filter(function (t) { return t.id === id; })[0]; }
  function addDialog(tripId) { var x = X(), t = tripId ? tripOf(tripId) : null;
    x.openDialog(t ? 'Add receipts to ' + t.name : 'Add receipts', '<p class="hint">Hotel folios, Uber, Lyft and taxi receipts, tickets, tours, restaurants and bars, parking, anything with a total. Add photos or screenshots, PDFs or saved emails, or paste the text. Everything is read on this device; the files and text are not kept, and card numbers are never read. ' + (t ? '' : ' The receipt agent finds the trip, day and place each one belongs to.') + ' You check every receipt before it is added.</p>' +
      '<label class="field">Receipts (photos, screenshots, PDFs, saved emails)<input type="file" id="rcpt-files" multiple accept="' + ACCEPT + '"></label>' +
      '<label class="field">Or paste a receipt (one at a time, or several with a line of three dashes --- between them)<textarea name="text" rows="6" placeholder="e.g. Thanks for riding with Uber … Total $23.40"></textarea></label><p class="small" id="rcpt-status" aria-live="polite"></p>',
      function (f) { var input = document.getElementById('rcpt-files'), files = input && input.files ? Array.prototype.slice.call(input.files, 0, 40) : [], texts = String(f.text || '').split(/\n-{3,}\n/).filter(function (s) { return s.trim(); });
        if (!files.length && !texts.length) return 'Choose a file or paste a receipt.';
        var status = document.getElementById('rcpt-status'); if (status) status.textContent = 'Reading ' + (files.length + texts.length) + ' receipt' + (files.length + texts.length === 1 ? '' : 's') + '…';
        Promise.all(files.map(function (file) { return fileText(file).then(function (r) { r.name = file.name; return r; }, function () { return { name: file.name, note: file.name + ' could not be read.' }; }); }))
          .then(function (got) { got = got.concat(texts.map(function (s, i) { return { text: s, how: 'pasted', name: 'Pasted receipt' + (texts.length > 1 ? ' ' + (i + 1) : '') }; }));
            var ref = t ? { year: +(String(t.start || '').slice(0, 4)) || 0, currency: t.currency } : {}, rows = [], notes = [];
            got.forEach(function (g) { var r = g.text ? read(g.text, ref) : null; if (r) { r.source = g.name; r.how = g.how; r.pick = assign(r, tripId); rows.push(r); } else notes.push(g.note || g.name + ': no receipt found in it.'); });
            setTimeout(function () { review(tripId, rows, notes, files.length); }, 60); });
        return null; });
    document.getElementById('dlg-ok').textContent = 'Read them'; }

  function targets(tripId, sel) { var x = X(), esc = x.esc, o = '<option value="new"' + (sel === 'new' ? ' selected' : '') + '>Add as new</option>';
    x.db.items.filter(function (i) { return i.tripId === tripId; }).forEach(function (i) { o += '<option value="item:' + esc(i.id) + '"' + (sel === 'item:' + i.id ? ' selected' : '') + '>Fill ' + esc(x.catOf(i.category).icon + ' ' + i.name + (i.date ? ', ' + x.fmtDate(i.date) : '') + (i.cost ? ' (has a cost)' : '')) + '</option>'; });
    x.db.legs.filter(function (l) { return l.tripId === tripId; }).forEach(function (l) { o += '<option value="leg:' + esc(l.id) + '"' + (sel === 'leg:' + l.id ? ' selected' : '') + '>Cost of ' + esc(x.modeOf(l.mode).icon + ' ' + l.from + ' → ' + l.to + ', ' + x.fmtDate(l.depart)) + '</option>'; });
    return o; }
  // the receipt agent's sub-category: from what was bought, the merchant and the time on the receipt (TA-PAGE-09)
  // future or past (TA-PAGE-10, x.phase, the one rule): a receipt for a trip still to come is paid in advance; one for a
  // day gone is the actual cost, ready to rate. Neither is stored as a status: it is worked out when read.
  function past(x, d, tripId) { return x.phase ? x.phase(d, tripId) === 'past' : !!d && d < x.today(); }
  function phaseLine(x, d, tripId) { var L = TA.lists && TA.lists(); if (d && L && L.phaseHead) return L.phaseHead(d);   // the site's header, the same rule
    var p = past(x, d, tripId); return '<p class="phase small"><span class="pill ' + (p ? 'past' : 'upcoming') + '">' + (p ? 'Past' : 'Upcoming') + '</span> ' +
    (p ? 'The actual cost. Rate it below if you like.' : 'Paid in advance: it counts in the budget now, and you can rate it after.') + '</p>'; }
  function subGuess(r) { var x = X(); if (!x.subOf) return ''; var cat = r.category === 'transport' || r.category === 'hotel' ? 'expense' : r.category;
    return x.subOf({ category: cat, name: r.merchant || '', receiptTime: r.time || '', notes: '' }).id; }
  function review(only, rows, notes, nFiles) { var x = X(), esc = x.esc;
    if (!rows.length) { x.openDialog('No receipts found', '<p>' + (notes.length ? notes.map(esc).join('<br>') : 'Nothing in that looked like a receipt.') + '</p>', function () { return null; }); return; }
    var trips = function (sel) { return x.db.trips.map(function (t) { return '<option value="' + esc(t.id) + '"' + (t.id === sel ? ' selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '<option value=""' + (sel ? '' : ' selected') + '>No trip (keep it out)</option>'; };
    x.openDialog('Check ' + rows.length + ' receipt' + (rows.length === 1 ? '' : 's'),
      (notes.length ? '<p class="small">' + notes.map(esc).join('<br>') + '</p>' : '') + '<p class="hint">The receipt agent has put each receipt on the trip, day and entry it fits best, with its reasons. Correct anything read or placed wrong. Tax, tip, fees and the rest go into the entry\'s notes.</p>' +
      rows.map(function (r, i) { var p = 'r' + i + '_', k = r.pick || {}, t = tripOf(k.tripId), sel = t ? match(r, t) : 'new';
        return '<fieldset class="receipt"><legend><label><input type="checkbox" name="' + p + 'keep" value="1"' + (t ? ' checked' : '') + '> ' + esc(r.source) + ' <span class="small">(' + esc(r.how) + ')</span></label></legend>' +
          phaseLine(x, r.date, k.tripId) + '<p class="small agent">🧭 ' + (t ? esc('Agent: ' + t.name + (k.day ? ', ' + k.day : '') + '. ' + k.why.replace(/^./, function (c) { return c.toUpperCase(); }) + '.') : esc('Agent: ' + k.why + '. Choose a trip, or leave it out.')) + '</p>' +
          '<div class="two">' + x.field(p + 'trip', 'Trip', 'select', trips(k.tripId)) + x.field(p + 'to', 'Put it on', 'select', targets(k.tripId, sel)) + '</div>' +
          '<div class="two">' + x.field(p + 'category', 'Kind', 'select', x.opts(x.CATS, r.category, 'one')) + x.field(p + 'name', r.kind === 'ride' ? 'Ride with' : 'Name', 'text', r.kind === 'ride' ? (r.merchant || 'Taxi') + ' ride' : r.merchant, 'maxlength="80"') + '</div>' +
          x.field(p + 'place', r.kind === 'ride' ? 'From → to' : 'Where', 'text', r.kind === 'ride' && (r.pickup || r.dropoff) ? (r.pickup || '?') + ' → ' + (r.dropoff || '?') : r.address || k.where || (r.cities || [])[0] || '', 'maxlength="120"') +
          '<div class="three">' + x.field(p + 'date', r.kind === 'hotel' ? 'Check-in' : 'Date', 'date', r.date) + x.field(p + 'endDate', 'Check-out (stays)', 'date', r.endDate) + x.field(p + 'cost', 'Total', 'number', r.total, 'min="0" step="0.01"') + '</div>' +
          '<div class="two">' + x.field(p + 'currency', 'Currency', 'text', r.currency || (t && t.currency) || 'USD', 'maxlength="3"') + x.field(p + 'notes', 'Details (kept in its notes)', 'text', details(r), 'maxlength="300"') + '</div>' +
          '<div class="two">' + (x.subs ? x.field(p + 'sub', 'Sub-category (activities, food, nights out)', 'select', x.opts(x.subs(), subGuess(r))) : '') +
          (past(x, r.date, k.tripId) ? x.field(p + 'rating', 'Rate it (done)', 'select', '<option value="">not now</option>' + [5, 4, 3, 2, 1].map(function (n) { return '<option value="' + n + '">' + '★'.repeat(n) + '</option>'; }).join('')) : '') + '</div></fieldset>'; }).join(''),
      function (f) { var made = 0, filled = 0, open = '';
        rows.forEach(function (r, i) { var p = 'r' + i + '_', box = document.querySelector('#dlg-body [name="' + p + 'keep"]'), tid = f[p + 'trip']; if (!box || !box.checked || !tid) return; open = open || tid;
          var t = tripOf(tid) || {}, cur = (f[p + 'currency'] || t.currency || 'USD').toUpperCase().slice(0, 3), note = 'Receipt: ' + (f[p + 'notes'] || 'read ' + x.today()), to = f[p + 'to'] || 'new', cost = f[p + 'cost'];
          var extra = { receipt: r.kind, receiptTime: r.time || '', tax: r.tax || '', tip: r.tip || '', fees: r.fees || '' }, sub = x.SUB_CATS && x.SUB_CATS.indexOf(f[p + 'category'] || r.category) >= 0 ? f[p + 'sub'] || '' : '';
          extra.costKind = past(x, f[p + 'date'] || r.date, tid) ? 'actual' : 'paid'; var rate = f[p + 'rating'] || '';   // flat fields: the breakdown and budgets read them
          var join = function (a) { return a ? (a.indexOf(note) >= 0 ? a : (a + '\n' + note)).slice(0, 2000) : note; };
          if (/^leg:/.test(to)) { var l = x.db.legs.filter(function (q) { return 'leg:' + q.id === to && q.tripId === tid; })[0]; if (l) { l.cost = cost || l.cost; l.currency = cur; l.notes = join(l.notes); Object.assign(l, extra); filled++; return; } }
          if (/^item:/.test(to)) { var it = x.db.items.filter(function (q) { return 'item:' + q.id === to && q.tripId === tid; })[0];
            if (it) { if (sub && x.SUB_CATS.indexOf(it.category) >= 0 && !it.sub) it.sub = sub; if (rate) it.rating = rate;
              if (it.costKind === 'booked' && it.cost && cost && String(it.cost) !== String(cost)) it.notes = join(it.notes ? it.notes + '\nBooked at ' + it.cost : 'Booked at ' + it.cost); it.cost = cost || it.cost; it.currency = cur; it.date = it.date || f[p + 'date']; it.endDate = it.endDate || f[p + 'endDate'] || ''; it.place = it.place || f[p + 'place'] || ''; it.notes = join(it.notes); Object.assign(it, extra); filled++; return; } }
          x.db.items.push({ id: x.uid(), tripId: tid, category: f[p + 'category'] || r.category, name: (f[p + 'name'] || r.merchant || 'Receipt').slice(0, 80), place: (f[p + 'place'] || '').slice(0, 120),
            date: f[p + 'date'] || '', endDate: f[p + 'endDate'] && f[p + 'endDate'] > (f[p + 'date'] || '') ? f[p + 'endDate'] : '', cost: cost || '', currency: cur, costKind: extra.costKind, rating: rate, notes: note, receipt: extra.receipt, receiptTime: extra.receiptTime, tax: extra.tax, tip: extra.tip, fees: extra.fees, sub: sub }); if (!sub) delete x.db.items[x.db.items.length - 1].sub; made++; });
        if (!made && !filled) return 'Tick at least one receipt and give it a trip.';
        if (window.TA_HOOK && window.TA_HOOK.event) window.TA_HOOK.event('receipts', { receipts: rows.length, created: made, updated: filled, files: nFiles });
        setTimeout(function () { x.openTrip(only || open); }, 0); return null; });
    var body = document.getElementById('dlg-body');   // a new trip choice brings that trip's entries into "Put it on"
    if (body) body.addEventListener('change', function (e) { var n = e.target.name || '', m = n.match(/^(r\d+_)trip$/); if (!m) return;
      var to = body.querySelector('[name="' + m[1] + 'to"]'), r = rows[+m[1].slice(1, -1)], t = tripOf(e.target.value); if (to) to.innerHTML = targets(e.target.value, t ? match(r, t) : 'new');
      var box = body.querySelector('[name="' + m[1] + 'keep"]'); if (box && e.target.value) box.checked = true; });
    document.getElementById('dlg-ok').textContent = 'Add to trips'; }

  TA.tripHooks.push(function (t, det) { var b = document.createElement('button'); b.type = 'button'; b.className = 'btn small'; b.dataset.receipts = t.id; b.textContent = '🧾 Add receipts';
    var strip = det.querySelector('.plan-strip'); if (strip) strip.appendChild(b); else det.appendChild(b); });
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-receipts]'); if (b) addDialog(b.dataset.receipts || ''); });
  TA.receipts = { read: read, assign: assign, details: details, match: match, pdfText: pdfText, eml: eml, open: addDialog };
})();
