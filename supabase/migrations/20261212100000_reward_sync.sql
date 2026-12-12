-- Traveler Ai: rewards programs kept up to date from the programs themselves (Logan 2026-12-12 09:35Z: "i want to create
-- either apis or a portal that pulls the information from the site"; 09:37Z chose "AwardWallet connect + email backup").
--
-- No hotel or airline program offers its members' points to other sites, so the traveller links their AwardWallet
-- account once (AwardWallet's Account Access API, the traveller approves what is shared) and the reward-sync function
-- copies each program's points, status and expiry into ta_rewards. A program AwardWallet does not track can be filled
-- from one of the program's own emails, read in the traveller's browser (rewardsync.js); the email itself is never kept.
--
-- src says where a row's numbers came from: '' typed by the traveller, 'awardwallet' or 'email'. Only the reward-sync
-- function (service key) writes 'awardwallet'. Nothing here is ever deleted: a link is marked unlinked, not removed.

alter table public.ta_rewards
  add column if not exists src       text not null default '' check (src in ('', 'awardwallet', 'email')),
  add column if not exists ext_id    text check (ext_id is null or ext_id ~ '^[a-z]{2}:[A-Za-z0-9_-]{1,40}$'),
  add column if not exists synced_at timestamptz;
create unique index if not exists ta_rewards_ext on public.ta_rewards (owner, profile_id, ext_id) where ext_id is not null;

-- one link per travel profile and provider; state pending (sent to approve), linked, unlinked or failed
create table if not exists public.ta_reward_links (
  owner      uuid not null default auth.uid() references auth.users (id),
  profile_id text not null check (profile_id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  provider   text not null check (provider in ('awardwallet')),
  state      text not null default 'pending' check (state in ('pending', 'linked', 'unlinked', 'failed')),
  ext_user   text check (ext_user is null or ext_user ~ '^[0-9]{1,20}$'),            -- the provider's id for the traveller
  nonce_hash text check (nonce_hash is null or nonce_hash ~ '^[0-9a-f]{64}$'),      -- sha-256 of the one-time state value
  nonce_at   timestamptz,
  linked_at  timestamptz,
  last_sync  timestamptz,
  last_count int,
  last_error text check (last_error is null or length(last_error) <= 200),
  added      timestamptz not null default now(),
  updated    timestamptz not null default now(),
  primary key (owner, profile_id, provider)
);
comment on table public.ta_reward_links is 'A travel profile''s link to a rewards aggregator. Written by the reward-sync function only.';
alter table public.ta_reward_links enable row level security;
revoke all on public.ta_reward_links from anon, authenticated;
create trigger ta_reward_links_never_delete before delete on public.ta_reward_links for each row execute function private.never_delete();

-- every sync and email import, for the private side's action log and learning (counts and program names only, never a
-- number, a login or an email)
create table if not exists public.ta_reward_sync_log (
  id         bigint generated always as identity primary key,
  owner      uuid not null references auth.users (id),
  profile_id text not null check (profile_id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  at         timestamptz not null default now(),
  source     text not null check (source in ('awardwallet', 'email')),
  action     text not null check (action in ('link', 'sync', 'unlink', 'import')),
  ok         boolean not null,
  programs   int not null default 0 check (programs between 0 and 500),
  names      text[] not null default '{}' check (cardinality(names) <= 60),
  note       text not null default '' check (length(note) <= 200),
  collected  timestamptz                                                            -- set when the private side copied it
);
alter table public.ta_reward_sync_log enable row level security;
revoke all on public.ta_reward_sync_log from anon, authenticated;
create trigger ta_reward_sync_log_never_delete before delete on public.ta_reward_sync_log for each row execute function private.never_delete();

-- the traveller's view: where each program's numbers came from, and the link's state (no ids, no nonce)
create or replace function public.ta_reward_sync_state(p_profile text default 'me') returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'links', (select coalesce(jsonb_agg(jsonb_build_object('provider', l.provider, 'state', l.state, 'linked_at', l.linked_at, 'last_sync', l.last_sync,
                'last_count', l.last_count, 'last_error', l.last_error)), '[]') from public.ta_reward_links l where l.owner = auth.uid() and l.profile_id = p_profile),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'src', t.src, 'synced_at', t.synced_at)), '[]')
             from public.ta_rewards t where t.owner = auth.uid() and t.profile_id = p_profile and t.src <> ''));
$$;

-- an email import: the browser read the program's own email and sends only what it found. Marks the rows 'email'.
create or replace function public.ta_rewards_from_email(p_profile text, p_ids text[], p_names text[]) returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if cardinality(p_ids) > 60 then raise exception 'Up to 60 programs at a time'; end if;
  update public.ta_rewards set src = 'email', synced_at = now() where owner = auth.uid() and profile_id = p_profile and id = any (p_ids) and src <> 'awardwallet';
  get diagnostics n = row_count;
  insert into public.ta_reward_sync_log (owner, profile_id, source, action, ok, programs, names)
  values (auth.uid(), p_profile, 'email', 'import', true, n, (select coalesce(array_agg(left(x, 60)), '{}') from unnest(p_names[1:60]) x));
  return n;
end $$;

-- the private side collects the log with the service key and marks what it took (never deletes)
create or replace function public.ta_reward_sync_log_take(p_max int default 500) returns setof public.ta_reward_sync_log language sql security definer set search_path = '' as $$
  update public.ta_reward_sync_log set collected = now() where id in (select id from public.ta_reward_sync_log where collected is null order by id limit least(greatest(p_max, 1), 2000))
  returning *;
$$;

revoke all on function public.ta_reward_sync_state(text), public.ta_rewards_from_email(text, text[], text[]), public.ta_reward_sync_log_take(int) from public, anon;
grant execute on function public.ta_reward_sync_state(text), public.ta_rewards_from_email(text, text[], text[]) to authenticated;
revoke all on function public.ta_reward_sync_log_take(int) from authenticated;
grant execute on function public.ta_reward_sync_log_take(int) to service_role;
