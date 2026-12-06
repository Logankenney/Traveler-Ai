// Known places for Traveler Ai's distance estimates: name, latitude, longitude (city centres, rounded). Public facts.
// A journey between two of these gets a straight-line (great-circle) distance; anything else is typed by the traveller.
window.TA_CITIES = [
  ["New York", 40.71, -74.01], ["Boston", 42.36, -71.06], ["Philadelphia", 39.95, -75.17], ["Washington DC", 38.91, -77.04],
  ["Baltimore", 39.29, -76.61], ["Pittsburgh", 40.44, -80.0], ["Charlotte", 35.23, -80.84], ["Raleigh", 35.78, -78.64],
  ["Atlanta", 33.75, -84.39], ["Nashville", 36.16, -86.78], ["Miami", 25.76, -80.19], ["Orlando", 28.54, -81.38],
  ["Tampa", 27.95, -82.46], ["Jacksonville", 30.33, -81.66], ["Fort Lauderdale", 26.12, -80.14], ["Key West", 24.56, -81.78],
  ["New Orleans", 29.95, -90.07], ["Houston", 29.76, -95.37], ["Dallas", 32.78, -96.8], ["Austin", 30.27, -97.74],
  ["San Antonio", 29.42, -98.49], ["Chicago", 41.88, -87.63], ["Detroit", 42.33, -83.05], ["Minneapolis", 44.98, -93.27],
  ["St. Louis", 38.63, -90.2], ["Kansas City", 39.1, -94.58], ["Denver", 39.74, -104.99], ["Salt Lake City", 40.76, -111.89],
  ["Phoenix", 33.45, -112.07], ["Las Vegas", 36.17, -115.14], ["Los Angeles", 34.05, -118.24], ["San Diego", 32.72, -117.16],
  ["San Francisco", 37.77, -122.42], ["Seattle", 47.61, -122.33], ["Portland", 45.52, -122.68], ["Anchorage", 61.22, -149.9],
  ["Honolulu", 21.31, -157.86], ["Toronto", 43.65, -79.38], ["Montreal", 45.5, -73.57], ["Vancouver", 49.28, -123.12],
  ["Quebec City", 46.81, -71.21], ["Mexico City", 19.43, -99.13], ["Cancun", 21.16, -86.85], ["Havana", 23.11, -82.37],
  ["Nassau", 25.05, -77.36], ["San Juan", 18.47, -66.11], ["Panama City", 8.98, -79.52], ["Bogota", 4.71, -74.07],
  ["Lima", -12.05, -77.04], ["Cusco", -13.53, -71.97], ["Quito", -0.18, -78.47], ["Santiago", -33.45, -70.67],
  ["Buenos Aires", -34.6, -58.38], ["Rio de Janeiro", -22.91, -43.17], ["Sao Paulo", -23.55, -46.63],
  ["London", 51.51, -0.13], ["Edinburgh", 55.95, -3.19], ["Dublin", 53.35, -6.26], ["Paris", 48.86, 2.35], ["Nice", 43.7, 7.27],
  ["Lyon", 45.76, 4.84], ["Brussels", 50.85, 4.35], ["Amsterdam", 52.37, 4.9], ["Berlin", 52.52, 13.4], ["Munich", 48.14, 11.58],
  ["Frankfurt", 50.11, 8.68], ["Hamburg", 53.55, 9.99], ["Zurich", 47.38, 8.54], ["Geneva", 46.2, 6.14], ["Vienna", 48.21, 16.37],
  ["Prague", 50.08, 14.44], ["Budapest", 47.5, 19.04], ["Warsaw", 52.23, 21.01], ["Krakow", 50.06, 19.94], ["Copenhagen", 55.68, 12.57],
  ["Stockholm", 59.33, 18.07], ["Oslo", 59.91, 10.75], ["Helsinki", 60.17, 24.94], ["Reykjavik", 64.15, -21.94],
  ["Madrid", 40.42, -3.7], ["Barcelona", 41.39, 2.17], ["Seville", 37.39, -5.98], ["Lisbon", 38.72, -9.14], ["Porto", 41.15, -8.61],
  ["Rome", 41.9, 12.5], ["Milan", 45.46, 9.19], ["Venice", 45.44, 12.32], ["Florence", 43.77, 11.26], ["Naples", 40.85, 14.27],
  ["Athens", 37.98, 23.73], ["Santorini", 36.39, 25.46], ["Istanbul", 41.01, 28.98], ["Dubrovnik", 42.65, 18.09], ["Split", 43.51, 16.44],
  ["Cairo", 30.04, 31.24], ["Marrakesh", 31.63, -8.01], ["Cape Town", -33.92, 18.42], ["Johannesburg", -26.2, 28.05],
  ["Nairobi", -1.29, 36.82], ["Dubai", 25.2, 55.27], ["Abu Dhabi", 24.45, 54.38], ["Doha", 25.29, 51.53], ["Tel Aviv", 32.09, 34.78],
  ["Delhi", 28.61, 77.21], ["Mumbai", 19.08, 72.88], ["Bangkok", 13.76, 100.5], ["Phuket", 7.88, 98.39], ["Singapore", 1.35, 103.82],
  ["Kuala Lumpur", 3.14, 101.69], ["Bali", -8.65, 115.22], ["Hanoi", 21.03, 105.85], ["Ho Chi Minh City", 10.82, 106.63],
  ["Hong Kong", 22.32, 114.17], ["Shanghai", 31.23, 121.47], ["Beijing", 39.9, 116.41], ["Seoul", 37.57, 126.98],
  ["Tokyo", 35.68, 139.69], ["Kyoto", 35.01, 135.77], ["Osaka", 34.69, 135.5], ["Nara", 34.68, 135.8], ["Taipei", 25.03, 121.57], ["Manila", 14.6, 120.98],
  ["Sydney", -33.87, 151.21], ["Melbourne", -37.81, 144.96], ["Brisbane", -27.47, 153.03], ["Auckland", -36.85, 174.76],
  ["Queenstown", -45.03, 168.66]
];

// Airport codes (IATA) of the places above, so a CSV of old flights (e.g. "LIS", or "Lisbon Portela (LIS/LPPT)") lands
// on the map (Logan 2026-12-04: "add a feature to upload csv downloads of old trips to fill the journeys"). Public facts.
window.TA_AIRPORTS = {
  JFK: "New York", LGA: "New York", EWR: "New York", BOS: "Boston", PHL: "Philadelphia", DCA: "Washington DC", IAD: "Washington DC",
  BWI: "Baltimore", PIT: "Pittsburgh", CLT: "Charlotte", RDU: "Raleigh", ATL: "Atlanta", BNA: "Nashville", MIA: "Miami", MCO: "Orlando",
  TPA: "Tampa", JAX: "Jacksonville", FLL: "Fort Lauderdale", EYW: "Key West", MSY: "New Orleans", IAH: "Houston", HOU: "Houston",
  DFW: "Dallas", DAL: "Dallas", AUS: "Austin", SAT: "San Antonio", ORD: "Chicago", MDW: "Chicago", DTW: "Detroit", MSP: "Minneapolis",
  STL: "St. Louis", MCI: "Kansas City", DEN: "Denver", SLC: "Salt Lake City", PHX: "Phoenix", LAS: "Las Vegas", LAX: "Los Angeles",
  SAN: "San Diego", SFO: "San Francisco", SEA: "Seattle", PDX: "Portland", ANC: "Anchorage", HNL: "Honolulu", YYZ: "Toronto",
  YUL: "Montreal", YVR: "Vancouver", YQB: "Quebec City", MEX: "Mexico City", CUN: "Cancun", HAV: "Havana", NAS: "Nassau", SJU: "San Juan",
  PTY: "Panama City", BOG: "Bogota", LIM: "Lima", CUZ: "Cusco", UIO: "Quito", SCL: "Santiago", EZE: "Buenos Aires", AEP: "Buenos Aires",
  GIG: "Rio de Janeiro", SDU: "Rio de Janeiro", GRU: "Sao Paulo", CGH: "Sao Paulo", LHR: "London", LGW: "London", STN: "London",
  LTN: "London", LCY: "London", EDI: "Edinburgh", DUB: "Dublin", CDG: "Paris", ORY: "Paris", NCE: "Nice", LYS: "Lyon", BRU: "Brussels",
  AMS: "Amsterdam", BER: "Berlin", MUC: "Munich", FRA: "Frankfurt", HAM: "Hamburg", ZRH: "Zurich", GVA: "Geneva", VIE: "Vienna",
  PRG: "Prague", BUD: "Budapest", WAW: "Warsaw", KRK: "Krakow", CPH: "Copenhagen", ARN: "Stockholm", OSL: "Oslo", HEL: "Helsinki",
  KEF: "Reykjavik", MAD: "Madrid", BCN: "Barcelona", SVQ: "Seville", LIS: "Lisbon", OPO: "Porto", FCO: "Rome", CIA: "Rome",
  MXP: "Milan", LIN: "Milan", VCE: "Venice", FLR: "Florence", NAP: "Naples", ATH: "Athens", JTR: "Santorini", IST: "Istanbul",
  SAW: "Istanbul", DBV: "Dubrovnik", SPU: "Split", CAI: "Cairo", RAK: "Marrakesh", CPT: "Cape Town", JNB: "Johannesburg",
  NBO: "Nairobi", DXB: "Dubai", AUH: "Abu Dhabi", DOH: "Doha", TLV: "Tel Aviv", DEL: "Delhi", BOM: "Mumbai", BKK: "Bangkok",
  DMK: "Bangkok", HKT: "Phuket", SIN: "Singapore", KUL: "Kuala Lumpur", DPS: "Bali", HAN: "Hanoi", SGN: "Ho Chi Minh City",
  HKG: "Hong Kong", PVG: "Shanghai", SHA: "Shanghai", PEK: "Beijing", PKX: "Beijing", ICN: "Seoul", GMP: "Seoul", NRT: "Tokyo",
  HND: "Tokyo", KIX: "Osaka", ITM: "Osaka", TPE: "Taipei", MNL: "Manila", SYD: "Sydney", MEL: "Melbourne", BNE: "Brisbane",
  AKL: "Auckland", ZQN: "Queenstown"
};
// Other common spellings of the places above
window.TA_ALIASES = { "nyc": "New York", "new york city": "New York", "washington": "Washington DC", "washington d.c.": "Washington DC",
  "marrakech": "Marrakesh", "saigon": "Ho Chi Minh City", "denpasar": "Bali", "rome fiumicino": "Rome", "rio": "Rio de Janeiro",
  "ciudad de mexico": "Mexico City", "lisboa": "Lisbon", "roma": "Rome", "milano": "Milan", "venezia": "Venice", "firenze": "Florence",
  "napoli": "Naples", "praha": "Prague", "wien": "Vienna", "munchen": "Munich", "kobenhavn": "Copenhagen" };
