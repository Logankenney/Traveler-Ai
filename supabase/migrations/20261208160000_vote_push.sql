-- Traveler Ai account service: vote alerts by web push (2026-12-08).
--
-- A browser that allows Traveler Ai's alerts keeps one subscription row: its push service address and the two keys that
-- encrypt messages to it, tied to the account and the travel profile in use. When the trip starter asks for a vote, the
-- vote-push function sends one alert to every device of everyone who accepted the trip, once per ask, while the ask is
-- open. Subscriptions and the server's own push key are read by the function only (service role); a traveller can add
-- and turn off their own subscriptions, never read anyone's. Nothing is deleted: a turned-off or gone subscription is
-- archived.

create table public.ta_push_subs (
  endpoint   text primary key check (endpoint ~ '^https://[^[:space:]]{10,600}$'),
  account    uuid not null default auth.uid(),
  profile    uuid not null references public.ta_travel_profiles (uid) on delete cascade,
  p256dh     text not null check (p256dh ~ '^[A-Za-z0-9_-]{86,88}$'),
  auth       text not null check (auth ~ '^[A-Za-z0-9_-]{21,24}$'),
  created    timestamptz not null default now(),
  updated    timestamptz not null default now(),
  last_sent  timestamptz,
  archived   timestamptz                  -- turned off on that browser, or the push service said it is gone
);
create index ta_push_subs_account on public.ta_push_subs (account) where archived is null;
alter table public.ta_push_subs enable row level security;
revoke all on public.ta_push_subs from anon, authenticated;
create trigger ta_push_subs_never_delete before delete on public.ta_push_subs for each row execute function private.never_delete();
create trigger ta_push_subs_touch before update on public.ta_push_subs for each row execute function private.touch();

-- one row per ask that was sent (the item's voteAt), so an ask alerts once however often it is synced
create table public.ta_push_sent (
  owner      uuid not null,
  profile_id text not null,
  item_id    text not null check (item_id ~ '^[A-Za-z0-9_-]{1,40}$'),
  vote_at    text not null check (length(vote_at) <= 40),
  sent       timestamptz not null default now(),
  primary key (owner, profile_id, item_id, vote_at)
);
alter table public.ta_push_sent enable row level security;
revoke all on public.ta_push_sent from anon, authenticated;
create trigger ta_push_sent_never_delete before delete on public.ta_push_sent for each row execute function private.never_delete();

-- the server's VAPID key pair, made by the function on its first run; the private half never leaves the database
create table public.ta_push_key (
  id         int primary key default 1 check (id = 1),
  public_key text not null check (public_key ~ '^[A-Za-z0-9_-]{86,88}$'),
  private_jwk jsonb not null check (jsonb_typeof(private_jwk) = 'object'),
  created    timestamptz not null default now()
);
alter table public.ta_push_key enable row level security;
revoke all on public.ta_push_key from anon, authenticated;
create trigger ta_push_key_never_delete before delete on public.ta_push_key for each row execute function private.never_delete();

-- this browser allows alerts: keep (or move to me) its subscription, under the travel profile in use; at most 20 a account
create or replace function public.ta_push_subscribe(p_profile text, p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  v := public.ta_profile_ensure(coalesce(p_profile, 'me'));
  insert into public.ta_push_subs (endpoint, account, profile, p256dh, auth) values (p_endpoint, auth.uid(), v, p_p256dh, p_auth)
  on conflict (endpoint) do update set account = auth.uid(), profile = v, p256dh = excluded.p256dh, auth = excluded.auth, archived = null;
  update public.ta_push_subs set archived = now() where account = auth.uid() and archived is null and endpoint in (
    select endpoint from public.ta_push_subs where account = auth.uid() and archived is null order by updated desc offset 20);
end $$;

-- this browser no longer wants alerts
create or replace function public.ta_push_unsubscribe(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  update public.ta_push_subs set archived = now() where endpoint = p_endpoint and account = auth.uid() and archived is null;
$$;

-- for the function only: the devices to alert about one open ask on the trip starter's own trip, with the words to show.
-- Empty when the item is not an open ask, the ask was already sent, or the starter has sent 30 asks today.
create or replace function public.ta_push_vote_targets(p_owner uuid, p_profile text, p_trip text, p_item text)
returns table (endpoint text, p256dh text, auth text, title text, body text, ttl int)
language plpgsql security definer set search_path = '' as $$
declare r jsonb; t jsonb; who text; by_at timestamptz; n int;
begin
  select x.rec into r from public.ta_records x where x.owner = p_owner and x.profile_id = p_profile and x.kind = 'items' and x.id = p_item and not x.deleted;
  if r is null or r ->> 'tripId' is distinct from p_trip or r ->> 'voteAsk' is distinct from 'true' or coalesce(r ->> 'plan', '') <> 'idea'
     or coalesce(r ->> 'voteBy', '') !~ '^\d{4}-\d\d-\d\dT\d\d:\d\d' or coalesce(r ->> 'voteAt', '') = '' then return; end if;
  by_at := (r ->> 'voteBy')::timestamptz;
  if by_at <= now() then return; end if;
  select count(*) into n from public.ta_push_sent s where s.owner = p_owner and s.sent > now() - interval '1 day';
  if n >= 30 then return; end if;
  insert into public.ta_push_sent (owner, profile_id, item_id, vote_at) values (p_owner, p_profile, p_item, r ->> 'voteAt') on conflict do nothing;
  if not found then return; end if;
  select x.rec into t from public.ta_records x where x.owner = p_owner and x.profile_id = p_profile and x.kind = 'trips' and x.id = p_trip and not x.deleted;
  select coalesce(nullif(p.name, ''), nullif(r ->> 'byName', ''), 'A traveller') into who from public.ta_travel_profiles p where p.owner = p_owner and p.local_id = p_profile;
  return query
    select s.endpoint, s.p256dh, s.auth,
           left('Vote: ' || coalesce(nullif(r ->> 'name', ''), 'a new option'), 80),
           left(coalesce(who, 'A traveller') || ' asks you to vote' || coalesce(' for ' || nullif(t ->> 'name', ''), '') || ' by ' || to_char(by_at at time zone 'UTC', 'Dy Mon FMDD') || '.', 160),
           greatest(60, least(extract(epoch from by_at - now())::int, 604800))
    from public.ta_push_subs s
    where s.archived is null and s.account <> p_owner and s.account in (
      select p.owner from public.ta_trip_members m join public.ta_travel_profiles p on p.uid = m.member
      where m.owner = p_owner and m.profile_id = p_profile and m.trip_id = p_trip and m.archived is null);
end $$;

-- for the function only: what the push service said (sent, or the browser is gone)
create or replace function public.ta_push_result(p_endpoint text, p_ok boolean)
returns void language sql security definer set search_path = '' as $$
  update public.ta_push_subs set last_sent = case when p_ok then now() else last_sent end, archived = case when p_ok then archived else now() end
  where endpoint = p_endpoint;
$$;

revoke all on function public.ta_push_subscribe(text, text, text, text), public.ta_push_unsubscribe(text), public.ta_push_vote_targets(uuid, text, text, text),
  public.ta_push_result(text, boolean) from public, anon, authenticated;
grant execute on function public.ta_push_subscribe(text, text, text, text), public.ta_push_unsubscribe(text) to authenticated;
grant execute on function public.ta_push_vote_targets(uuid, text, text, text), public.ta_push_result(text, boolean) to service_role;
