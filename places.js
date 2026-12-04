// Traveler Ai places (Rev 3, 2026-12-04, "Make Traveler AI 100x better"): the country and time zone of each known place
// in cities.js, and quick facts per country (continent, currency, plug types, the side of the road, the emergency number).
// Public facts, general only: the page says to check official sources before a trip. Nothing here is fetched.
window.TA_PLACES = (function () {
  var E = 'America/New_York', C = 'America/Chicago', P = 'America/Los_Angeles';
  // city: [country code, IANA time zone]
  var CITY = {
    'New York': ['US', E], 'Boston': ['US', E], 'Philadelphia': ['US', E], 'Washington DC': ['US', E], 'Baltimore': ['US', E],
    'Pittsburgh': ['US', E], 'Charlotte': ['US', E], 'Raleigh': ['US', E], 'Atlanta': ['US', E], 'Nashville': ['US', C], 'Miami': ['US', E],
    'Orlando': ['US', E], 'Tampa': ['US', E], 'Jacksonville': ['US', E], 'Fort Lauderdale': ['US', E], 'Key West': ['US', E],
    'New Orleans': ['US', C], 'Houston': ['US', C], 'Dallas': ['US', C], 'Austin': ['US', C], 'San Antonio': ['US', C], 'Chicago': ['US', C],
    'Detroit': ['US', 'America/Detroit'], 'Minneapolis': ['US', C], 'St. Louis': ['US', C], 'Kansas City': ['US', C],
    'Denver': ['US', 'America/Denver'], 'Salt Lake City': ['US', 'America/Denver'], 'Phoenix': ['US', 'America/Phoenix'],
    'Las Vegas': ['US', P], 'Los Angeles': ['US', P], 'San Diego': ['US', P], 'San Francisco': ['US', P], 'Seattle': ['US', P], 'Portland': ['US', P],
    'Anchorage': ['US', 'America/Anchorage'], 'Honolulu': ['US', 'Pacific/Honolulu'], 'Toronto': ['CA', 'America/Toronto'],
    'Montreal': ['CA', 'America/Toronto'], 'Vancouver': ['CA', 'America/Vancouver'], 'Quebec City': ['CA', 'America/Toronto'],
    'Mexico City': ['MX', 'America/Mexico_City'], 'Cancun': ['MX', 'America/Cancun'], 'Havana': ['CU', 'America/Havana'],
    'Nassau': ['BS', 'America/Nassau'], 'San Juan': ['PR', 'America/Puerto_Rico'], 'Panama City': ['PA', 'America/Panama'],
    'Bogota': ['CO', 'America/Bogota'], 'Lima': ['PE', 'America/Lima'], 'Cusco': ['PE', 'America/Lima'], 'Quito': ['EC', 'America/Guayaquil'],
    'Santiago': ['CL', 'America/Santiago'], 'Buenos Aires': ['AR', 'America/Argentina/Buenos_Aires'], 'Rio de Janeiro': ['BR', 'America/Sao_Paulo'],
    'Sao Paulo': ['BR', 'America/Sao_Paulo'], 'London': ['GB', 'Europe/London'], 'Edinburgh': ['GB', 'Europe/London'], 'Dublin': ['IE', 'Europe/Dublin'],
    'Paris': ['FR', 'Europe/Paris'], 'Nice': ['FR', 'Europe/Paris'], 'Lyon': ['FR', 'Europe/Paris'], 'Brussels': ['BE', 'Europe/Brussels'],
    'Amsterdam': ['NL', 'Europe/Amsterdam'], 'Berlin': ['DE', 'Europe/Berlin'], 'Munich': ['DE', 'Europe/Berlin'], 'Frankfurt': ['DE', 'Europe/Berlin'],
    'Hamburg': ['DE', 'Europe/Berlin'], 'Zurich': ['CH', 'Europe/Zurich'], 'Geneva': ['CH', 'Europe/Zurich'], 'Vienna': ['AT', 'Europe/Vienna'],
    'Prague': ['CZ', 'Europe/Prague'], 'Budapest': ['HU', 'Europe/Budapest'], 'Warsaw': ['PL', 'Europe/Warsaw'], 'Krakow': ['PL', 'Europe/Warsaw'],
    'Copenhagen': ['DK', 'Europe/Copenhagen'], 'Stockholm': ['SE', 'Europe/Stockholm'], 'Oslo': ['NO', 'Europe/Oslo'], 'Helsinki': ['FI', 'Europe/Helsinki'],
    'Reykjavik': ['IS', 'Atlantic/Reykjavik'], 'Madrid': ['ES', 'Europe/Madrid'], 'Barcelona': ['ES', 'Europe/Madrid'], 'Seville': ['ES', 'Europe/Madrid'],
    'Lisbon': ['PT', 'Europe/Lisbon'], 'Porto': ['PT', 'Europe/Lisbon'], 'Rome': ['IT', 'Europe/Rome'], 'Milan': ['IT', 'Europe/Rome'],
    'Venice': ['IT', 'Europe/Rome'], 'Florence': ['IT', 'Europe/Rome'], 'Naples': ['IT', 'Europe/Rome'], 'Athens': ['GR', 'Europe/Athens'],
    'Santorini': ['GR', 'Europe/Athens'], 'Istanbul': ['TR', 'Europe/Istanbul'], 'Dubrovnik': ['HR', 'Europe/Zagreb'], 'Split': ['HR', 'Europe/Zagreb'],
    'Cairo': ['EG', 'Africa/Cairo'], 'Marrakesh': ['MA', 'Africa/Casablanca'], 'Cape Town': ['ZA', 'Africa/Johannesburg'],
    'Johannesburg': ['ZA', 'Africa/Johannesburg'], 'Nairobi': ['KE', 'Africa/Nairobi'], 'Dubai': ['AE', 'Asia/Dubai'], 'Abu Dhabi': ['AE', 'Asia/Dubai'],
    'Doha': ['QA', 'Asia/Qatar'], 'Tel Aviv': ['IL', 'Asia/Jerusalem'], 'Delhi': ['IN', 'Asia/Kolkata'], 'Mumbai': ['IN', 'Asia/Kolkata'],
    'Bangkok': ['TH', 'Asia/Bangkok'], 'Phuket': ['TH', 'Asia/Bangkok'], 'Singapore': ['SG', 'Asia/Singapore'], 'Kuala Lumpur': ['MY', 'Asia/Kuala_Lumpur'],
    'Bali': ['ID', 'Asia/Makassar'], 'Hanoi': ['VN', 'Asia/Ho_Chi_Minh'], 'Ho Chi Minh City': ['VN', 'Asia/Ho_Chi_Minh'], 'Hong Kong': ['HK', 'Asia/Hong_Kong'],
    'Shanghai': ['CN', 'Asia/Shanghai'], 'Beijing': ['CN', 'Asia/Shanghai'], 'Seoul': ['KR', 'Asia/Seoul'], 'Tokyo': ['JP', 'Asia/Tokyo'],
    'Kyoto': ['JP', 'Asia/Tokyo'], 'Osaka': ['JP', 'Asia/Tokyo'], 'Taipei': ['TW', 'Asia/Taipei'], 'Manila': ['PH', 'Asia/Manila'],
    'Sydney': ['AU', 'Australia/Sydney'], 'Melbourne': ['AU', 'Australia/Melbourne'], 'Brisbane': ['AU', 'Australia/Brisbane'],
    'Auckland': ['NZ', 'Pacific/Auckland'], 'Queenstown': ['NZ', 'Pacific/Auckland']
  };
  // code: [name, continent, currency, plug types, drives on, emergency number]
  var NA = 'North America', SA = 'South America', EU = 'Europe', AF = 'Africa', AS = 'Asia', OC = 'Oceania', R = 'right', L = 'left';
  var COUNTRY = {
    US: ['United States', NA, 'USD', 'A, B', R, '911'], CA: ['Canada', NA, 'CAD', 'A, B', R, '911'], MX: ['Mexico', NA, 'MXN', 'A, B', R, '911'],
    CU: ['Cuba', NA, 'CUP', 'A, B, C, L', R, '106 police, 104 ambulance'], BS: ['Bahamas', NA, 'BSD', 'A, B', L, '911 or 919'],
    PR: ['Puerto Rico', NA, 'USD', 'A, B', R, '911'], PA: ['Panama', NA, 'USD (and PAB)', 'A, B', R, '911'],
    CO: ['Colombia', SA, 'COP', 'A, B', R, '123'], PE: ['Peru', SA, 'PEN', 'A, C', R, '105 police, 106 ambulance'], EC: ['Ecuador', SA, 'USD', 'A, B', R, '911'],
    CL: ['Chile', SA, 'CLP', 'C, L', R, '133 police, 131 ambulance'], AR: ['Argentina', SA, 'ARS', 'C, I', R, '911 (107 ambulance)'],
    BR: ['Brazil', SA, 'BRL', 'C, N', R, '190 police, 192 ambulance'],
    GB: ['United Kingdom', EU, 'GBP', 'G', L, '999 or 112'], IE: ['Ireland', EU, 'EUR', 'G', L, '112 or 999'], FR: ['France', EU, 'EUR', 'C, E', R, '112'],
    BE: ['Belgium', EU, 'EUR', 'C, E', R, '112'], NL: ['Netherlands', EU, 'EUR', 'C, F', R, '112'], DE: ['Germany', EU, 'EUR', 'C, F', R, '112'],
    CH: ['Switzerland', EU, 'CHF', 'C, J', R, '112'], AT: ['Austria', EU, 'EUR', 'C, F', R, '112'], CZ: ['Czechia', EU, 'CZK', 'C, E', R, '112'],
    HU: ['Hungary', EU, 'HUF', 'C, F', R, '112'], PL: ['Poland', EU, 'PLN', 'C, E', R, '112'], DK: ['Denmark', EU, 'DKK', 'C, E, F, K', R, '112'],
    SE: ['Sweden', EU, 'SEK', 'C, F', R, '112'], NO: ['Norway', EU, 'NOK', 'C, F', R, '112'], FI: ['Finland', EU, 'EUR', 'C, F', R, '112'],
    IS: ['Iceland', EU, 'ISK', 'C, F', R, '112'], ES: ['Spain', EU, 'EUR', 'C, F', R, '112'], PT: ['Portugal', EU, 'EUR', 'C, F', R, '112'],
    IT: ['Italy', EU, 'EUR', 'C, F, L', R, '112'], GR: ['Greece', EU, 'EUR', 'C, F', R, '112'], TR: ['Türkiye', EU, 'TRY', 'C, F', R, '112'],
    HR: ['Croatia', EU, 'EUR', 'C, F', R, '112'],
    EG: ['Egypt', AF, 'EGP', 'C, F', R, '122 police, 123 ambulance'], MA: ['Morocco', AF, 'MAD', 'C, E', R, '19 police, 15 ambulance'],
    ZA: ['South Africa', AF, 'ZAR', 'C, D, M, N', L, '10111 police, 10177 ambulance, 112 from a mobile'], KE: ['Kenya', AF, 'KES', 'G', L, '999 or 112'],
    AE: ['United Arab Emirates', AS, 'AED', 'C, D, G', R, '999 police, 998 ambulance'], QA: ['Qatar', AS, 'QAR', 'D, G', R, '999'],
    IL: ['Israel', AS, 'ILS', 'C, H, M', R, '100 police, 101 ambulance'], IN: ['India', AS, 'INR', 'C, D, M', L, '112'],
    TH: ['Thailand', AS, 'THB', 'A, B, C, F, O', L, '191 police, 1669 ambulance'], SG: ['Singapore', AS, 'SGD', 'G', L, '999 police, 995 ambulance'],
    MY: ['Malaysia', AS, 'MYR', 'G', L, '999'], ID: ['Indonesia', AS, 'IDR', 'C, F', L, '112'], VN: ['Vietnam', AS, 'VND', 'A, C, F', R, '113 police, 115 ambulance'],
    HK: ['Hong Kong', AS, 'HKD', 'G', L, '999'], CN: ['China', AS, 'CNY', 'A, C, I', R, '110 police, 120 ambulance'],
    KR: ['South Korea', AS, 'KRW', 'C, F', R, '112 police, 119 ambulance'], JP: ['Japan', AS, 'JPY', 'A, B', L, '110 police, 119 ambulance'],
    TW: ['Taiwan', AS, 'TWD', 'A, B', R, '110 police, 119 ambulance'], PH: ['Philippines', AS, 'PHP', 'A, B, C', R, '911'],
    AU: ['Australia', OC, 'AUD', 'I', L, '000'], NZ: ['New Zealand', OC, 'NZD', 'I', L, '111']
  };
  var FLAG = function (cc) { return cc.replace(/./g, function (ch) { return String.fromCodePoint(127397 + ch.charCodeAt(0)); }); };
  function of(name) { var c = CITY[name]; if (!c) return null; var k = COUNTRY[c[0]];
    return { city: name, code: c[0], tz: c[1], country: k[0], continent: k[1], currency: k[2], plugs: k[3], drives: k[4], emergency: k[5], flag: FLAG(c[0]) }; }
  // minutes ahead of UTC in a time zone on a day (daylight saving included, from the browser's own time zone data)
  function offset(tz, when) { try { var d = when || new Date();
      var parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(d);
      var v = {}; parts.forEach(function (p) { v[p.type] = +p.value; });
      return Math.round((Date.UTC(v.year, v.month - 1, v.day, v.hour % 24, v.minute) - d.getTime()) / 60000); } catch (e) { return null; } }
  function localTime(tz) { try { return new Intl.DateTimeFormat(undefined, { timeZone: tz, weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date()); } catch (e) { return ''; } }
  return { CITY: CITY, COUNTRY: COUNTRY, of: of, offset: offset, localTime: localTime, flag: FLAG };
})();
