// Live prices for the Booking desk's Price check (Logan 2026-12-13 06:37Z chose "Both": the screen grab reads a price
// from the open site today, and partner price feeds take over once a key is approved). Signed-in travellers only.
// It searches, it never books, holds or pays. Nothing about the traveller is sent: only places, dates and the party size.
// Partners (each one is off until its secret is set):
//   flights  Duffel        DUFFEL_TOKEN   POST https://api.duffel.com/air/offer_requests (Duffel-Version v2)
//   stays    LiteAPI       LITEAPI_KEY    POST https://api.liteapi.travel/v3.0/hotels/rates (X-API-Key)
const ORIGINS = [/^https:\/\/logankenney\.github\.io$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
function cors(origin: string | null) {
  const ok = origin && ORIGINS.some((r) => r.test(origin));
  return { 'Access-Control-Allow-Origin': ok ? origin! : 'https://logankenney.github.io', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
}
const clip = (s: unknown, n: number) => String(s ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, n);
const day = (s: unknown) => (/^\d{4}-\d\d-\d\d$/.test(String(s)) ? String(s) : '');
type Price = { source: string; seller: string; p: number; c: string; note: string };

async function duffel(token: string, from: string, to: string, date: string, adults: number): Promise<Price[]> {
  const H = { Authorization: 'Bearer ' + token, 'Duffel-Version': 'v2', 'Content-Type': 'application/json', Accept: 'application/json' };
  const code = async (q: string) => { if (/^[A-Z]{3}$/.test(q)) return q;
    const r = await fetch('https://api.duffel.com/places/suggestions?query=' + encodeURIComponent(q), { headers: H }); if (!r.ok) return '';
    const d = (await r.json()).data ?? []; const c = d.find((p: { type: string }) => p.type === 'city') ?? d[0]; return c?.iata_city_code ?? c?.iata_code ?? ''; };
  const [o, d] = await Promise.all([code(from), code(to)]); if (!o || !d) return [];
  const r = await fetch('https://api.duffel.com/air/offer_requests?return_offers=true&supplier_timeout=15000', { method: 'POST', headers: H,
    body: JSON.stringify({ data: { slices: [{ origin: o, destination: d, departure_date: date }], passengers: Array.from({ length: adults }, () => ({ type: 'adult' })), cabin_class: 'economy', max_connections: 1 } }) });
  if (!r.ok) return [];
  const offers = ((await r.json()).data?.offers ?? []) as { total_amount: string; total_currency: string; owner?: { name?: string }; slices?: { segments?: unknown[] }[] }[];
  const best: Record<string, Price> = {};
  for (const f of offers) { const p = +f.total_amount, s = f.owner?.name ?? 'Airline'; if (!(p > 0)) continue;
    if (!best[s] || p < best[s].p) best[s] = { source: 'Duffel', seller: s, p, c: f.total_currency, note: (f.slices?.[0]?.segments?.length ?? 1) > 1 ? 'with a stop' : 'nonstop' }; }
  return Object.values(best).sort((a, b) => a.p - b.p).slice(0, 6);
}

async function liteapi(key: string, city: string, country: string, name: string, checkin: string, checkout: string, adults: number, cur: string): Promise<Price[]> {
  const body: Record<string, unknown> = { checkin, checkout, currency: cur, guestNationality: 'US', occupancies: [{ adults }], limit: 20, timeout: 12, includeHotelData: true };
  if (country) { body.cityName = city; body.countryCode = country; } else body.aiSearch = 'hotels in ' + city;
  if (name) body.hotelName = name;
  const r = await fetch('https://api.liteapi.travel/v3.0/hotels/rates', { method: 'POST', headers: { 'X-API-Key': key, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) return [];
  const j = await r.json(), names: Record<string, string> = {};
  for (const h of (j.hotels ?? []) as { id: string; name: string }[]) names[h.id] = h.name;
  const out: Price[] = [];
  for (const h of (j.data ?? []) as { hotelId: string; roomTypes?: { offerRetailRate?: { amount: number; currency: string } }[] }[]) {
    let low: { amount: number; currency: string } | null = null;
    for (const rt of h.roomTypes ?? []) { const v = rt.offerRetailRate; if (v && v.amount > 0 && (!low || v.amount < low.amount)) low = v; }
    if (low) out.push({ source: 'LiteAPI', seller: names[h.hotelId] ?? 'Hotel', p: Math.round(low.amount * 100) / 100, c: low.currency, note: 'whole stay' });
  }
  return out.sort((a, b) => a.p - b.p).slice(0, 6);
}

Deno.serve(async (req) => {
  const h = cors(req.headers.get('Origin'));
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...h, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  if (req.method !== 'POST') return reply({ message: 'POST only' }, 405);
  if (!req.headers.get('Authorization')) return reply({ message: 'Sign in to see live prices.' }, 401);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply({ message: 'Bad request' }, 400); }
  const kind = b.kind === 'flight' ? 'flight' : b.kind === 'stay' ? 'stay' : '', adults = Math.min(9, Math.max(1, Math.round(+(b.adults ?? 1) || 1)));
  const cur = /^[A-Z]{3}$/.test(String(b.currency)) ? String(b.currency) : 'USD', date = day(b.date), end = day(b.end);
  if (!kind || !date) return reply({ on: false, prices: [], why: 'Live prices cover flights and stays with dates.' });
  try {
    if (kind === 'flight') { const t = Deno.env.get('DUFFEL_TOKEN'); if (!t) return reply({ on: false, prices: [], why: 'Live flight prices turn on once the flight partner key is approved.' });
      return reply({ on: true, prices: await duffel(t, clip(b.from, 60), clip(b.to, 60), date, adults) }); }
    const k = Deno.env.get('LITEAPI_KEY'); if (!k) return reply({ on: false, prices: [], why: 'Live hotel prices turn on once the hotel partner key is approved.' });
    if (!end || end <= date) return reply({ on: true, prices: [], why: 'Add the check-out date first.' });
    return reply({ on: true, prices: await liteapi(k, clip(b.city, 60), /^[A-Z]{2}$/.test(String(b.country)) ? String(b.country) : '', clip(b.name, 80), date, end, adults, cur) });
  } catch { return reply({ on: true, prices: [], why: 'The partner did not answer. Try again in a minute.' }); }
});
