/* Traveler Ai: read boarding passes from screenshots and camera shots (Logan 2026-12-04 08:04Z: "lets add an ocr feature of
   screenshots and camera shots of boarding passes"). Everything runs in the browser: the picture is never sent anywhere.
   1. The barcode first. Almost every boarding pass carries the IATA bar coded boarding pass data (BCBP, Resolution 792) in a
      PDF417, Aztec or QR code: where from, where to, the airline, the flight, the day and the seat. It is exact, so it wins.
      Read with the browser's own BarcodeDetector when it has one, else with zxing-wasm kept beside the site (vendor/).
   2. Else the printed text, read with tesseract.js kept beside the site (vendor/), and picked apart for airport codes or
      cities, the flight number, the date, the time and the seat.
   The person checks every journey before it is added. The passenger name and the booking code are not kept. */
(function () {
  'use strict';
  var AIR = window.TA_AIRPORTS || {}, CITIES = window.TA_CITIES || [];
  var MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  // the readers kept beside the site (vendor/README.md); absolute, because the text reader's worker resolves paths from itself
  function here(p) { try { return new URL(p, location.href).href; } catch (e) { return p; } }
  var VENDOR = { zxing: 'vendor/zxing/reader.js', zxingWasm: here('vendor/zxing/zxing_reader.wasm'), tess: 'vendor/tesseract/' };

  function pad(n) { return String(n).padStart(2, '0'); }
  function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dayOfYear(y, j) { var d = new Date(y, 0, 1); d.setDate(j); return d; }
  function julianOf(d) { return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(d.getFullYear(), 0, 0)) / 864e5); }
  function nearest(cands, ref) { return cands.sort(function (a, b) { return Math.abs(a - ref) - Math.abs(b - ref); })[0]; }

  // ---- 1. the BCBP string ----------------------------------------------------------------------------------------------
  // ref: when the picture was taken (the file's date), used for the year, which the pass gives at most as one digit.
  function parseBCBP(s, ref) {
    s = String(s || '').replace(/\r?\n/g, '');
    if (!/^M[1-4]/.test(s) || s.length < 60) return null;
    ref = ref || new Date();
    var n = +s[1], at = 23, legs = [], issue = null;
    for (var i = 0; i < n && at + 37 <= s.length; i++) {
      var f = function (o, len) { return s.substr(at + o, len); };
      var size = parseInt(f(35, 2), 16) || 0, cond = s.substr(at + 37, size);
      if (i === 0 && cond[0] === '>' && cond.length >= 11 && /^\d{4}$/.test(cond.substr(7, 4))) issue = cond.substr(7, 4);   // date the pass was issued: year digit + day
      var jul = parseInt(f(21, 3), 10), flight = f(16, 5).trim().replace(/^0+(?=\d)/, ''), seat = f(25, 4).trim().replace(/^0+(?=\d)/, '');
      legs.push({ from: f(7, 3).trim(), to: f(10, 3).trim(), carrier: f(13, 3).trim(), flight: flight, julian: jul, cabin: f(24, 1).trim(), seat: seat });
      at += 37 + size;
    }
    if (!legs.length || legs.some(function (l) { return !/^[A-Z]{3}$/.test(l.from) || !/^[A-Z]{3}$/.test(l.to) || !(l.julian >= 1 && l.julian <= 366); })) return null;
    var issued = null;
    if (issue) { var yd = +issue[0], ij = +issue.slice(1), ys = [];
      for (var y = ref.getFullYear() - 12; y <= ref.getFullYear() + 1; y++) if (y % 10 === yd) ys.push(dayOfYear(y, ij));
      issued = nearest(ys, ref); }
    legs.forEach(function (l) {
      var d;
      if (issued) { d = dayOfYear(issued.getFullYear(), l.julian); if (l.julian < julianOf(issued) - 2) d = dayOfYear(issued.getFullYear() + 1, l.julian); }
      else { var y0 = ref.getFullYear(); d = nearest([dayOfYear(y0 - 1, l.julian), dayOfYear(y0, l.julian), dayOfYear(y0 + 1, l.julian)], ref); }
      l.depart = isoOf(d); delete l.julian;
      l.ref = (l.carrier + ' ' + l.flight).trim();
      l.source = 'barcode';
    });
    return legs;
  }

  // ---- 2. the printed text ---------------------------------------------------------------------------------------------
  var STOP = { THE: 1, AND: 1, FOR: 1, YOU: 1, ARE: 1, NOT: 1, ALL: 1, ANY: 1, CAN: 1, MAY: 1, GATE: 1, SEQ: 1, PNR: 1, ETK: 1, BAG: 1, DEP: 1, ARR: 1,
    VIA: 1, NON: 1, USA: 1, MRS: 1, MR: 1, MS: 1, ONE: 1, NEW: 1, OUT: 1, OFF: 1, PRE: 1, TSA: 1, CHK: 1, PAX: 1, FLT: 1, ZONE: 1, SEAT: 1, CLASS: 1 };
  function known(code) { return AIR[code] && !STOP[code]; }
  function cityHits(t) { var hits = [];
    CITIES.forEach(function (c) { var name = String(c[0]).toUpperCase(), i = t.search(new RegExp('\\b' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b'));
      if (i >= 0) hits.push([i, c[0]]); });
    return hits.sort(function (a, b) { return a[0] - b[0]; }).map(function (h) { return h[1]; }); }
  function textDate(t, ref) {
    var m, y = ref.getFullYear(), mon = '(' + MONTHS.join('|') + ')[A-Z]*', d;
    if ((m = t.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/))) return m[1] + '-' + m[2] + '-' + m[3];
    if ((m = t.match(new RegExp('\\b(\\d{1,2})\\s?' + mon + '\\.?\\s?,?\\s?(\\d{4}|\\d{2})?\\b')))) d = [m[3], MONTHS.indexOf(m[2].slice(0, 3)), +m[1]];
    else if ((m = t.match(new RegExp('\\b' + mon + '\\.?\\s(\\d{1,2})(?:ST|ND|RD|TH)?,?\\s?(\\d{4})?\\b')))) d = [m[3], MONTHS.indexOf(m[1].slice(0, 3)), +m[2]];
    else if ((m = t.match(/\b(\d{1,2})[\/.](\d{1,2})[\/.](20\d\d|\d\d)\b/))) { var a = +m[1], b = +m[2]; d = a > 12 ? [m[3], b - 1, a] : [m[3], a - 1, b]; }
    if (!d || d[2] < 1 || d[2] > 31) return '';
    if (d[0]) { var yy = +d[0]; return isoOf(new Date(yy < 100 ? 2000 + yy : yy, d[1], d[2])); }
    return isoOf(nearest([new Date(y - 1, d[1], d[2]), new Date(y, d[1], d[2]), new Date(y + 1, d[1], d[2])], ref));
  }
  function parseText(text, ref) {
    ref = ref || new Date();
    var t = String(text || '').toUpperCase().replace(/[|]/g, 'I').replace(/[–—]/g, '-'), from = '', to = '', m;
    var pair = /\b([A-Z]{3})\s*(?:-|>|→|✈|TO|\/)\s*([A-Z]{3})\b/g;
    while ((m = pair.exec(t))) if (known(m[1]) && known(m[2]) && m[1] !== m[2]) { from = m[1]; to = m[2]; break; }
    if (!from) { var codes = []; (t.match(/\b[A-Z]{3}\b/g) || []).forEach(function (c) { if (known(c) && codes.indexOf(c) < 0) codes.push(c); });
      if (codes.length >= 2) { from = codes[0]; to = codes[1]; } }
    if (!from) { var cs = cityHits(t); if (cs.length >= 2) { from = cs[0]; to = cs[1]; } }
    var fl = t.match(/\b(?:FLIGHT|FLT|FLIGHT NO\.?|VOL|FLUG)\s*[:#.]?\s*([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{1,4}[A-Z]?)\b/) ||
             t.match(/\b([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{2,4})\b(?![:\/.])/);
    var seat = (t.match(/\bSEAT\s*(?:NO\.?)?\s*[:#]?\s*(\d{1,2}[A-K])\b/) || [])[1] || '';
    var time = (t.match(/\b(?:DEP(?:ARTURE|ARTS|ART)?|DEPARTS AT|STD)\s*(?:TIME)?\s*[:.]?\s*(\d{1,2}):(\d{2})/) || []);
    var depart = textDate(t, ref);
    if (!from || !to) return [];
    return [{ from: from, to: to, carrier: fl ? fl[1] : '', flight: fl ? fl[2].replace(/^0+(?=\d)/, '') : '', ref: fl ? fl[1] + ' ' + fl[2].replace(/^0+(?=\d)/, '') : '', depart: depart, seat: seat,
      departTime: time[1] && +time[1] < 24 ? pad(+time[1]) + ':' + time[2] : '', source: 'text' }];
  }

  // ---- reading the picture ---------------------------------------------------------------------------------------------
  function loadScript(src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { no(new Error('missing ' + src)); }; document.head.appendChild(s); }); }
  var zxingReady = null, tessWorker = null;
  function barcodes(bitmap) {
    var native = window.BarcodeDetector ? Promise.resolve(window.BarcodeDetector.getSupportedFormats ? window.BarcodeDetector.getSupportedFormats() : ['pdf417', 'aztec', 'qr_code'])
      .then(function (fm) { var want = ['pdf417', 'aztec', 'qr_code', 'data_matrix'].filter(function (x) { return fm.indexOf(x) >= 0; });
        return want.length ? new window.BarcodeDetector({ formats: want }).detect(bitmap).then(function (r) { return r.map(function (b) { return b.rawValue; }); }) : []; })
      .catch(function () { return []; }) : Promise.resolve([]);
    return native.then(function (found) {
      if (found.length) return found;
      zxingReady = zxingReady || loadScript(VENDOR.zxing).then(function () {
        var Z = window.ZXingWASM; if (!Z) throw new Error('no reader');
        if (Z.prepareZXingModule) Z.prepareZXingModule({ overrides: { locateFile: function (p) { return /\.wasm$/.test(p) ? VENDOR.zxingWasm : p; } }, fireImmediately: true });
        return Z; });
      return zxingReady.then(function (Z) {
        var c = document.createElement('canvas'); c.width = bitmap.width; c.height = bitmap.height; var g = c.getContext('2d'); g.drawImage(bitmap, 0, 0);
        return Z.readBarcodes(g.getImageData(0, 0, c.width, c.height), { formats: ['PDF417', 'Aztec', 'QRCode', 'DataMatrix'], tryHarder: true, maxNumberOfSymbols: 4 });
      }).then(function (r) { return (r || []).filter(function (b) { return b.isValid !== false; }).map(function (b) { return b.text; }); })
        .catch(function () { zxingReady = null; return []; });
    });
  }
  function ocr(file) {
    return loadScript(VENDOR.tess + 'tesseract.min.js').then(function () {
      if (!window.Tesseract) throw new Error('no text reader');
      tessWorker = tessWorker || window.Tesseract.createWorker('eng', 1, { workerPath: here(VENDOR.tess + 'worker.min.js'), corePath: here(VENDOR.tess + 'core/tesseract-core-simd-lstm.wasm.js'),
        langPath: here(VENDOR.tess + 'lang'), workerBlobURL: false, gzip: true, cacheMethod: 'none' });
      return tessWorker; }).then(function (w) { return w.recognize(file); }).then(function (r) { return r.data.text; });
  }
  // file -> Promise of { legs: [...], how: 'barcode' | 'text' | '', note }. opts.barcodeOnly: no text reading (the Windows
  // app's pass inbox looks at every new screenshot: only a boarding pass barcode counts there, so nothing else is guessed at)
  function read(file, opts) {
    opts = opts || {};
    var ref = new Date(file.lastModified || Date.now());
    return createImageBitmap(file).then(function (bm) { return barcodes(bm); }).then(function (codes) {
      for (var i = 0; i < codes.length; i++) { var legs = parseBCBP(codes[i], ref); if (legs) return { legs: legs, how: 'barcode' }; }
      if (opts.barcodeOnly) return { legs: [], how: '', note: 'No boarding pass barcode.' };
      return ocr(file).then(function (text) { var legs = parseText(text, ref); return { legs: legs, how: 'text', note: legs.length ? '' : 'No airports or cities could be read in the text.' }; },
        function () { return { legs: [], how: '', note: codes.length ? 'The barcode is not a boarding pass.' : 'No boarding pass barcode was found, and the text reader is not installed here.' }; });
    }, function () { return { legs: [], how: '', note: 'That file is not a picture this browser can open.' }; });
  }

  window.TravelerAiScan = { bcbp: parseBCBP, text: parseText, read: read };
})();
