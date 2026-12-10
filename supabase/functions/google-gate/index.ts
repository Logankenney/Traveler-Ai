// Google place services, stopped at the free limit (2026-12-08). Logan 17:51Z: "use google, stop at search limit, track it
// into the expense tracker".
// POST { sku: 'places_query' | 'places_autocomplete' } counts one use this month in ta_google_use and, while the month is
// under its stop, answers { on: true, key } with the Google Maps key (a browser key, limited by Google to this site and to
// the Maps JavaScript and Places APIs). At the stop, or with no key set, it answers { on: false } and the page keeps its
// own sources. GET answers the totals by month (counts only, no one's data) for the expense tracker's feed.
// Setting: GOOGLE_MAPS_KEY (Logan enters it). Google's own daily quota in Cloud Console is the second stop.
// 2026-12-10: POST needs a signed-in traveller (their access token in Authorization) and each account takes at most 100 a
// day (ta_google_take_for), so nobody can use up the month's count from outside. GET stays open: counts only.
import { createClient } from 'npm:@supabase/supabase-js@2';

const ORIGINS = [/^https:\/\/logankenney\.github\.io$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
const SKUS = ['places_query', 'places_autocomplete'];
const PER_HOUR = 120;                                     // one browser address may take at most this many an hour
const seen = new Map<string, number[]>();

function cors(origin: string | null) {
  const ok = origin && ORIGINS.some((r) => r.test(origin));
  return { 'Access-Control-Allow-Origin': ok ? origin! : 'https://logankenney.github.io', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', Vary: 'Origin' };
}
const admin = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

function busy(ip: string): boolean {
  const now = Date.now(), list = (seen.get(ip) ?? []).filter((t) => now - t < 3600_000);
  if (list.length >= PER_HOUR) { seen.set(ip, list); return true; }
  list.push(now); seen.set(ip, list);
  if (seen.size > 5000) seen.clear();
  return false;
}

Deno.serve(async (req) => {
  const h = cors(req.headers.get('Origin'));
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...h, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  const sb = admin();
  if (req.method === 'GET') {
    const from = new URL(req.url).searchParams.get('from');
    const r = await sb.rpc('ta_google_months', { p_from: from && /^\d{4}-\d\d$/.test(from) ? from : null });
    return r.error ? reply({ message: 'Could not read the totals.' }, 500) : reply({ months: r.data ?? [] });
  }
  if (req.method !== 'POST') return reply({ message: 'GET or POST only' }, 405);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply({ message: 'Bad request' }, 400); }
  const sku = String(b.sku ?? '');
  if (!SKUS.includes(sku)) return reply({ message: 'Bad request' }, 400);
  const key = Deno.env.get('GOOGLE_MAPS_KEY') ?? '';
  if (!key) return reply({ on: false, why: 'off' });
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const who = jwt ? await sb.auth.getUser(jwt) : null, user = who?.data?.user?.id;
  if (!user) return reply({ on: false, why: 'signin' }, 401);
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  if (busy(ip) || busy('u:' + user)) return reply({ on: false, why: 'busy' });
  const t = await sb.rpc('ta_google_take_for', { p_sku: sku, p_user: user });
  if (t.error) return reply({ on: false, why: 'error' });
  return t.data === true ? reply({ on: true, key }) : reply({ on: false, why: 'limit' });
});
