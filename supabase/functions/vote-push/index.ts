// Vote alerts by web push (2026-12-08). GET gives this server's public push key, for a browser to subscribe with.
// POST { profile, tripId, itemId }, signed in as the trip starter, alerts every device of everyone who accepted the trip
// that the item asks for a vote (ta_push_vote_targets decides who, once per ask). The VAPID key pair is made on the first
// run and kept in ta_push_key, read with the service role only. No outside library: webpush.ts uses WebCrypto.
// Settings: TA_PUSH_SUBJECT (default "https://logankenney.github.io/Traveler-Ai/"), TA_SITE_URL.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { send, vapidKeys } from './webpush.ts';

const SITE = Deno.env.get('TA_SITE_URL') ?? 'https://logankenney.github.io/Traveler-Ai/';
const SUBJECT = Deno.env.get('TA_PUSH_SUBJECT') ?? SITE;
const ORIGINS = [/^https:\/\/logankenney\.github\.io$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];

function cors(origin: string | null) {
  const ok = origin && ORIGINS.some((r) => r.test(origin));
  return { 'Access-Control-Allow-Origin': ok ? origin! : 'https://logankenney.github.io', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', Vary: 'Origin' };
}
const clip = (s: unknown, n: number) => String(s ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, n);
const admin = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

async function keys(sb: ReturnType<typeof admin>): Promise<{ publicKey: string; privateJwk: JsonWebKey }> {
  const got = await sb.from('ta_push_key').select('public_key, private_jwk').eq('id', 1).maybeSingle();
  if (got.data) return { publicKey: got.data.public_key, privateJwk: got.data.private_jwk };
  const k = await vapidKeys();
  await sb.from('ta_push_key').upsert({ id: 1, public_key: k.publicKey, private_jwk: k.privateJwk }, { onConflict: 'id', ignoreDuplicates: true });
  const again = await sb.from('ta_push_key').select('public_key, private_jwk').eq('id', 1).single();            // two first runs at once keep one pair
  if (again.error || !again.data) throw new Error('No push key');
  return { publicKey: again.data.public_key, privateJwk: again.data.private_jwk };
}

Deno.serve(async (req) => {
  const h = cors(req.headers.get('Origin'));
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...h, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  const sb = admin();
  if (req.method === 'GET') { try { return reply({ publicKey: (await keys(sb)).publicKey }); } catch { return reply({ message: 'Alerts are not ready yet.' }, 503); } }
  if (req.method !== 'POST') return reply({ message: 'GET or POST only' }, 405);
  const auth = req.headers.get('Authorization');
  if (!auth) return reply({ message: 'Sign in first.' }, 401);
  const me = await createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } }).auth.getUser();
  if (me.error || !me.data.user) return reply({ message: 'Sign in first.' }, 401);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply({ message: 'Bad request' }, 400); }
  const profile = clip(b.profile || 'me', 40), tripId = clip(b.tripId, 40), itemId = clip(b.itemId, 40);
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(profile) || !/^[A-Za-z0-9_-]{1,40}$/.test(tripId) || !/^[A-Za-z0-9_-]{1,40}$/.test(itemId)) return reply({ message: 'Bad request' }, 400);

  const t = await sb.rpc('ta_push_vote_targets', { p_owner: me.data.user.id, p_profile: profile, p_trip: tripId, p_item: itemId });
  if (t.error) return reply({ message: 'Could not send the alerts.' }, 500);
  const rows = (t.data ?? []) as { endpoint: string; p256dh: string; auth: string; title: string; body: string; ttl: number }[];
  if (!rows.length) return reply({ sent: 0 });
  const v = { ...(await keys(sb)), subject: SUBJECT };
  let sent = 0;
  for (const r of rows.slice(0, 200)) {
    const msg = JSON.stringify({ title: r.title, body: r.body, url: SITE + '#app/trips', tag: 'ta-vote-' + itemId });
    let code = 0; try { code = await send(r, msg, v, r.ttl); } catch { code = 0; }
    if (code >= 200 && code < 300) { sent++; await sb.rpc('ta_push_result', { p_endpoint: r.endpoint, p_ok: true }); }
    else if (code === 404 || code === 410) await sb.rpc('ta_push_result', { p_endpoint: r.endpoint, p_ok: false });
  }
  return reply({ sent });
});
