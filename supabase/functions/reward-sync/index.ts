// Rewards programs kept up to date from the programs themselves (Logan 2026-12-12 09:37Z chose "AwardWallet connect +
// email backup"). No hotel or airline program lets another site read its members' points, so the traveller links their
// AwardWallet account once and approves what it shares; this function then copies each program's points, status and
// expiry into the traveller's own ta_rewards rows. It asks AwardWallet for "everything except passwords" and never
// receives, keeps or sends a program password.
//
// POST { action: 'link', profile }   -> { on: true, url } the AwardWallet page where the traveller approves the link
// GET  ?code=..&state=..             <- AwardWallet sends the traveller back here; we keep their AwardWallet user id,
//                                       sync once and send them on to the Rewards page of the site
// POST { action: 'sync', profile }   -> { on: true, programs } (at most once every 10 minutes for each profile)
// POST { action: 'unlink', profile } -> { on: true } the link is marked unlinked (never deleted); the rows stay
// Without the AWARDWALLET_API_KEY setting every POST answers { on: false, why: 'off' } and the page says "Coming soon".
// Settings: AWARDWALLET_API_KEY (Logan enters it), TA_SITE_URL. The connect endpoints are in AW below, in one place.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { rowOf, type Account } from './map.ts';

const SITE = Deno.env.get('TA_SITE_URL') ?? 'https://logankenney.github.io/Traveler-Ai/';
const ORIGINS = [/^https:\/\/logankenney\.github\.io$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
const AW = {
  base: 'https://business.awardwallet.com/api/export/v2',
  authUrl: '/create-auth-url',                       // POST { platform, access, state, granularSharing } -> { url }
  connection: (code: string) => `/get-connection-info/${encodeURIComponent(code)}`,   // -> { userId }
  user: (id: string) => `/connectedUser/${encodeURIComponent(id)}`,                // -> { accounts: [...] }
  access: 2,                                          // 0 numbers and status, 1 + balances, 2 all but passwords, 3 passwords too (never asked)
};
const PID = /^[a-z0-9][a-z0-9-]{0,39}$/, GAP_MS = 10 * 60_000, NONCE_TTL_MS = 30 * 60_000;

function cors(origin: string | null) {
  const ok = origin && ORIGINS.some((r) => r.test(origin));
  return { 'Access-Control-Allow-Origin': ok ? origin! : 'https://logankenney.github.io', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', Vary: 'Origin' };
}
const admin = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, '0')).join('');
const nonce = () => Array.from(crypto.getRandomValues(new Uint8Array(24))).map((b) => b.toString(16).padStart(2, '0')).join('');

async function aw(key: string, path: string, init: RequestInit = {}) {
  const r = await fetch(AW.base + path, { ...init, headers: { 'X-Authentication': key, Accept: 'application/json', 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
  const text = await r.text(); let body: unknown = null; try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  if (!r.ok) throw new Error(r.status === 429 ? 'AwardWallet asked us to wait a few minutes.' : `AwardWallet answered ${r.status}.`);
  return body as Record<string, unknown>;
}

type Sb = ReturnType<typeof admin>;
async function log(sb: Sb, owner: string, profile: string, action: string, ok: boolean, programs = 0, names: string[] = [], note = '') {
  await sb.from('ta_reward_sync_log').insert({ owner, profile_id: profile, source: 'awardwallet', action, ok, programs, names: names.slice(0, 60).map((n) => n.slice(0, 60)), note: note.slice(0, 200) });
}

// Copy the traveller's AwardWallet programs into their rows: a row already linked to that account, else the traveller's
// own row of the same program, else a new row. A kept password is never touched, nor is a row they archived.
export async function syncUser(sb: Sb, key: string, owner: string, profile: string, extUser: string) {
  const u = await aw(key, AW.user(extUser)), list = (Array.isArray(u?.accounts) ? u.accounts : []) as Account[];
  const { data: mine } = await sb.from('ta_rewards').select('id,name,ext_id,archived,kind').eq('owner', owner).eq('profile_id', profile);
  const rows = (mine ?? []) as { id: string; name: string; ext_id: string | null; archived: string | null; kind: string }[];
  const now = new Date().toISOString(), names: string[] = [];
  for (const a of list.slice(0, 200)) {
    if (a.accountId == null) continue;
    const r = rowOf(a), have = rows.find((x) => x.ext_id === r.ext_id) ?? rows.find((x) => !x.ext_id && x.kind === 'reward' && x.name.toLowerCase() === r.name.toLowerCase());
    if (have?.archived) continue;
    const set = { name: r.name, cat: r.cat, tier: r.tier, bal: r.bal, unit: r.unit, exp: r.exp, src: 'awardwallet', ext_id: r.ext_id, synced_at: now, ...(r.member ? { member: r.member } : {}) };
    const q = have ? sb.from('ta_rewards').update(set).eq('owner', owner).eq('profile_id', profile).eq('id', have.id)
      : sb.from('ta_rewards').insert({ owner, profile_id: profile, id: 'aw-' + r.ext_id.slice(3).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 36), kind: 'reward', ...set });
    const { error } = await q; if (!error) names.push(r.name);
  }
  await sb.from('ta_reward_links').update({ last_sync: now, last_count: names.length, last_error: null, updated: now }).eq('owner', owner).eq('profile_id', profile).eq('provider', 'awardwallet');
  await log(sb, owner, profile, 'sync', true, names.length, names);
  return names.length;
}

Deno.serve(async (req) => {
  const h = cors(req.headers.get('Origin'));
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...h, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  const back = (why: string) => Response.redirect(SITE + '?aw=' + why + '#traveler/accounts', 302);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  const key = Deno.env.get('AWARDWALLET_API_KEY') ?? '', sb = admin();

  // AwardWallet sends the traveller back with ?code and our one-time state
  if (req.method === 'GET') {
    const u = new URL(req.url), code = u.searchParams.get('code') ?? '', state = u.searchParams.get('state') ?? '';
    if (!key || !/^[0-9a-f]{48}$/.test(state) || !/^[A-Za-z0-9_-]{4,200}$/.test(code)) return back('failed');
    const { data: link } = await sb.from('ta_reward_links').select('owner,profile_id,nonce_at').eq('nonce_hash', await sha(state)).eq('state', 'pending').maybeSingle();
    if (!link || Date.now() - Date.parse(link.nonce_at) > NONCE_TTL_MS) return back('expired');
    const at = new Date().toISOString(), where = (q: any) => q.eq('owner', link.owner).eq('profile_id', link.profile_id).eq('provider', 'awardwallet');
    try {
      const c = await aw(key, AW.connection(code)), ext = String(c?.userId ?? '');
      if (!/^[0-9]{1,20}$/.test(ext)) throw new Error('No AwardWallet user came back.');
      await where(sb.from('ta_reward_links').update({ state: 'linked', ext_user: ext, nonce_hash: null, linked_at: at, updated: at }));
      await log(sb, link.owner, link.profile_id, 'link', true);
      await syncUser(sb, key, link.owner, link.profile_id, ext).catch(() => 0);
      return back('linked');
    } catch (e) {
      await where(sb.from('ta_reward_links').update({ state: 'failed', nonce_hash: null, last_error: String((e as Error).message).slice(0, 200), updated: at }));
      await log(sb, link.owner, link.profile_id, 'link', false, 0, [], String((e as Error).message));
      return back('failed');
    }
  }

  if (req.method !== 'POST') return reply({ message: 'GET or POST only' }, 405);
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const who = jwt ? await sb.auth.getUser(jwt) : null, owner = who?.data?.user?.id;
  if (!owner) return reply({ message: 'Sign in first.' }, 401);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply({ message: 'Bad request' }, 400); }
  const action = String(b.action ?? ''), profile = String(b.profile ?? 'me');
  if (!PID.test(profile) || !['link', 'sync', 'unlink'].includes(action)) return reply({ message: 'Bad request' }, 400);
  if (!key) return reply({ on: false, why: 'off' });
  const { data: link } = await sb.from('ta_reward_links').select('state,ext_user,last_sync').eq('owner', owner).eq('profile_id', profile).eq('provider', 'awardwallet').maybeSingle();
  const at = new Date().toISOString();

  if (action === 'link') {
    const n = nonce();
    const { error } = await sb.from('ta_reward_links').upsert({ owner, profile_id: profile, provider: 'awardwallet', state: 'pending', nonce_hash: await sha(n), nonce_at: at, last_error: null, updated: at },
      { onConflict: 'owner,profile_id,provider' });
    if (error) return reply({ message: 'Could not start the link.' }, 500);
    try {
      const r = await aw(key, AW.authUrl, { method: 'POST', body: JSON.stringify({ platform: 'desktop', access: AW.access, state: n, granularSharing: true }) });
      const url = String(r?.url ?? '');
      if (!/^https:\/\/([a-z0-9-]+\.)*awardwallet\.com\//.test(url)) throw new Error('No approval page came back.');
      return reply({ on: true, url });
    } catch (e) { return reply({ message: (e as Error).message }, 502); }
  }
  if (action === 'unlink') {
    if (link) await sb.from('ta_reward_links').update({ state: 'unlinked', updated: at }).eq('owner', owner).eq('profile_id', profile).eq('provider', 'awardwallet');
    await log(sb, owner, profile, 'unlink', true);
    return reply({ on: true });
  }
  if (!link || link.state !== 'linked' || !link.ext_user) return reply({ on: true, why: 'unlinked' }, 409);
  if (link.last_sync && Date.now() - Date.parse(link.last_sync) < GAP_MS) return reply({ on: true, why: 'recent', last_sync: link.last_sync });
  try { return reply({ on: true, programs: await syncUser(sb, key, owner, profile, link.ext_user) }); }
  catch (e) {
    const m = String((e as Error).message).slice(0, 200);
    await sb.from('ta_reward_links').update({ last_error: m, updated: at }).eq('owner', owner).eq('profile_id', profile).eq('provider', 'awardwallet');
    await log(sb, owner, profile, 'sync', false, 0, [], m);
    return reply({ message: m }, 502);
  }
});
