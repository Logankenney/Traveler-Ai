// Trip invites sent by Traveler Ai (2026-12-06). The site posts the friend's address and the trip; this function makes
// the invite with the sender's own sign-in (ta_invite_create checks the trip is theirs and the daily limit), emails a
// one-time link through Resend, and marks it sent. The link's token is never stored, only its hash.
// Secrets: RESEND_API_KEY. Settings: TA_INVITE_FROM (default "Traveler Ai <invites@mentisveritas.com>"), TA_SITE_URL.
import { createClient } from 'npm:@supabase/supabase-js@2';

const SITE = Deno.env.get('TA_SITE_URL') ?? 'https://logankenney.github.io/Traveler-Ai/';
const FROM = Deno.env.get('TA_INVITE_FROM') ?? 'Traveler Ai <invites@mentisveritas.com>';
const ORIGINS = [/^https:\/\/logankenney\.github\.io$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];

function cors(origin: string | null) {
  const ok = origin && ORIGINS.some((r) => r.test(origin));
  return { 'Access-Control-Allow-Origin': ok ? origin! : 'https://logankenney.github.io', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
}
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const clip = (s: unknown, n: number) => String(s ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, n);
// names in an invite never carry a web address: anything that looks like a link or a domain is taken out
const plain = (s: unknown, n: number) => clip(String(s ?? '').replace(/\b(?:https?:\/\/|www\.)\S*/gi, '').replace(/\b[\w-]+(?:\.[\w-]+)*\.[a-z]{2,24}\b\S*/gi, '').replace(/\s{2,}/g, ' '), n);

Deno.serve(async (req) => {
  const h = cors(req.headers.get('Origin'));
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...h, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  if (req.method !== 'POST') return reply({ message: 'POST only' }, 405);
  const auth = req.headers.get('Authorization');
  if (!auth) return reply({ message: 'Sign in to send invites.' }, 401);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply({ message: 'Bad request' }, 400); }
  const email = clip(b.email, 254).toLowerCase(), tripId = clip(b.tripId, 40), profile = clip(b.profile || 'me', 40);
  if (!/^[^@\s]{1,64}@[^@\s]{1,190}\.[a-z]{2,24}$/.test(email)) return reply({ message: 'That email address does not look right.' }, 400);
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(tripId) || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(profile)) return reply({ message: 'Bad request' }, 400);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data, error } = await sb.rpc('ta_invite_create', { p_profile: profile, p_trip: tripId, p_email: email, p_role: b.role === 'editor' ? 'editor' : 'viewer' });
  if (error || !data?.[0]) return reply({ message: error?.message ?? 'Could not make the invite.' }, 400);
  const { invite_id, token } = data[0] as { invite_id: string; token: string };

  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) return reply({ id: invite_id, link: SITE + '#invite/' + token, sent: false, message: 'Email is not set up yet: send the link yourself.' });
  // the sender's name, the trip and where it goes come from the database, never from what the browser sent
  const { data: card } = await sb.rpc('ta_invite_peek', { token });
  const c = (card ?? {}) as Record<string, unknown>;
  const from = plain(c.from, 40) || 'A friend', trip = plain(c.trip, 80) || 'a trip', route = plain(c.destination, 80);
  const when = /^\d{4}-\d{2}$/.test(String(c.month ?? '')) ? new Date(String(c.month) + '-15T00:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
  const link = SITE + '#invite/' + token, stop = SITE + '#invite-stop/' + token;
  const html = `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;color:#1d1622">
    <h2 style="margin:0 0 8px">${esc(from)} invited you to ${esc(trip)}</h2>
    ${route ? `<p style="margin:0 0 4px">${esc(route)}</p>` : ''}${when ? `<p style="margin:0 0 12px;color:#555">${esc(when)}</p>` : ''}
    <p><a href="${esc(link)}" style="display:inline-block;background:#1f5fae;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none">See the trip and join</a></p>
    <p style="font-size:12px;color:#777">Traveler Ai sent this once because ${esc(from)} asked. The link works for 30 days. If you did not expect it, ignore it, or <a href="${esc(stop)}" style="color:#777">stop these emails</a>.</p></div>`;
  const text = `${from} invited you to ${trip}${route ? ' (' + route + ')' : ''}${when ? ', ' + when : ''}.\nSee the trip and join: ${link}\nThe link works for 30 days.\nStop these emails: ${stop}`;
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [email], subject: `${from} invited you to ${trip} on Traveler Ai`, html, text,
      headers: { 'List-Unsubscribe': `<${stop}>` } }) });
  if (!r.ok) return reply({ id: invite_id, link, sent: false, message: 'The email could not be sent; share the link instead.' }, 502);
  await sb.rpc('ta_invite_sent', { p_id: invite_id });
  return reply({ id: invite_id, sent: true });
});
