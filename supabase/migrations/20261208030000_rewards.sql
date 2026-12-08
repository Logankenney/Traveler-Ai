-- Traveler Ai account service: rewards programs and booking accounts kept with the account (Logan 2026-12-08 02:36Z:
-- "store Rewards Number, Username, Password, Status and Points within the profile details"; 02:39Z: "every traveler will
-- have this information saved ... via database ... only me").
--
-- One row per travel profile and program. Rewards Number, Username, Status and Points are the traveller's own: they read
-- and write them through the two functions below and nothing else. A password never arrives readable: the traveller's
-- browser locks it to the owner's public key (RSA-OAEP, SHA-256) before it is sent, so `secret` holds only that sealed
-- text, with the id of the key that sealed it. No function gives `secret` back to a traveller, to an export or to the
-- roster; only ta_admin_reward_vault() does, to the owner, and only the private key (kept off this service) opens it.
-- No row is ever deleted (archived instead), and a payment card number is refused in every field.

create table public.ta_rewards (
  owner       uuid not null default auth.uid() references auth.users (id),
  profile_id  text not null check (profile_id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  id          text not null check (id ~ '^[a-z0-9-]{1,40}$'),
  kind        text not null check (kind in ('reward', 'booking')),
  name        text not null check (length(name) between 1 and 60),
  cat         text not null default '' check (length(cat) <= 30),
  member      text not null default '' check (length(member) <= 60),      -- the Rewards Number
  username    text not null default '' check (length(username) <= 80),
  tier        text not null default '' check (length(tier) <= 30),        -- Status
  bal         bigint check (bal between 0 and 1000000000),                -- Points
  unit        text not null default '' check (unit in ('', 'points', 'miles', 'nights', 'credits')),
  exp         date,
  note        text not null default '' check (length(note) <= 120),
  secret      text check (secret is null or (secret ~ '^[A-Za-z0-9+/=]+$' and length(secret) between 100 and 1400)),   -- sealed in the browser, never readable here (a bounded repeat count errors: Postgres caps it at 255)
  secret_key  text check (secret_key is null or secret_key ~ '^[a-z0-9-]{4,40}$'),
  secret_at   timestamptz,
  archived    timestamptz,
  added       timestamptz not null default now(),
  updated     timestamptz not null default now(),
  primary key (owner, profile_id, id),
  check ((secret is null) = (secret_key is null))
);
comment on table public.ta_rewards is 'Rewards programs and booking accounts per travel profile. secret is sealed to the owner''s public key in the traveller''s browser.';

alter table public.ta_rewards enable row level security;
revoke all on public.ta_rewards from anon, authenticated;                  -- no direct reads or writes: the functions below only
create trigger ta_rewards_never_delete before delete on public.ta_rewards for each row execute function private.never_delete();

-- no payment card number in any field (a Rewards Number that passes the card check is refused, as on the device)
create or replace function private.rewards_guard() returns trigger language plpgsql set search_path = '' as $$
declare bad text := private.forbidden(jsonb_build_object('name', new.name, 'username', new.username, 'tier', new.tier, 'note', new.note));
        d text := regexp_replace(new.member, '[\s-]', '', 'g');
begin
  if bad is not null then raise exception 'Not stored: %', bad using errcode = '22023'; end if;
  if d ~ '^\d{13,19}$' and private.luhn(d) then raise exception 'Not stored: that looks like a payment card number' using errcode = '22023'; end if;
  new.updated := now();
  return new;
end $$;
create trigger ta_rewards_guard before insert or update on public.ta_rewards for each row execute function private.rewards_guard();

-- the traveller's write: up to 200 programs of one of my profiles. A row with "secret" seals a new password; a row
-- without it leaves the sealed one as it was; "secret": "" takes it away.
create or replace function public.ta_rewards_put(p_profile text, p_rows jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare r jsonb; n int := 0;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200 then raise exception 'Send up to 200 programs at a time'; end if;
  perform public.ta_profile_ensure(p_profile);
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into public.ta_rewards as t (owner, profile_id, id, kind, name, cat, member, username, tier, bal, unit, exp, note, secret, secret_key, secret_at, archived)
    values (auth.uid(), p_profile, r ->> 'id', r ->> 'kind', r ->> 'name', coalesce(r ->> 'cat', ''), coalesce(r ->> 'member', ''), coalesce(r ->> 'username', ''),
            coalesce(r ->> 'tier', ''), nullif(r ->> 'bal', '')::bigint, coalesce(r ->> 'unit', ''), nullif(r ->> 'exp', '')::date, coalesce(r ->> 'note', ''),
            nullif(r ->> 'secret', ''), case when nullif(r ->> 'secret', '') is null then null else r ->> 'secret_key' end,
            case when nullif(r ->> 'secret', '') is null then null else now() end,
            case when coalesce((r ->> 'archived')::boolean, false) then now() end)
    on conflict (owner, profile_id, id) do update set
      name = excluded.name, cat = excluded.cat, member = excluded.member, username = excluded.username, tier = excluded.tier, bal = excluded.bal,
      unit = excluded.unit, exp = excluded.exp, note = excluded.note,
      archived = case when excluded.archived is null then null else coalesce(t.archived, excluded.archived) end,
      secret     = case when r ? 'secret' then excluded.secret     else t.secret end,
      secret_key = case when r ? 'secret' then excluded.secret_key else t.secret_key end,
      secret_at  = case when r ? 'secret' then excluded.secret_at  else t.secret_at end;
    n := n + 1;
  end loop;
  return n;
end $$;

-- the traveller's read: my programs, with whether a password is kept, never the sealed text
create or replace function public.ta_rewards_mine(p_profile text default 'me')
returns table (id text, kind text, name text, cat text, member text, username text, tier text, bal bigint, unit text, exp date, note text,
               has_secret boolean, archived boolean, added timestamptz, updated timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.id, t.kind, t.name, t.cat, t.member, t.username, t.tier, t.bal, t.unit, t.exp, t.note, t.secret is not null, t.archived is not null, t.added, t.updated
  from public.ta_rewards t where t.owner = auth.uid() and t.profile_id = p_profile order by t.added;
$$;

-- the owner's file for the Master User Profile Details Document: every traveller's programs, the sealed passwords with
-- them. Only the private key, which is not on this service, opens a sealed password.
create or replace function public.ta_admin_reward_vault()
returns table (member_key text, email text, profile text, traveler_id text, id text, kind text, name text, cat text, rewards_number text, username text,
               status text, points bigint, unit text, exp date, note text, secret text, secret_key text, secret_at timestamptz, archived timestamptz, updated timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ta_is_admin() then raise exception 'Only the owner sees the rewards file' using errcode = '42501'; end if;
  return query
  select a.member_key, u.email::text, t.profile_id, case when p.handle is null then null else '@' || p.handle::text end, t.id, t.kind, t.name, t.cat, t.member, t.username,
         t.tier, t.bal, t.unit, t.exp, t.note, t.secret, t.secret_key, t.secret_at, t.archived, t.updated
  from public.ta_rewards t join public.ta_accounts a on a.user_id = t.owner join auth.users u on u.id = t.owner
  left join public.ta_travel_profiles p on p.owner = t.owner and p.local_id = t.profile_id
  order by a.joined, t.profile_id, t.added;
end $$;

revoke all on function public.ta_rewards_put(text, jsonb), public.ta_rewards_mine(text), public.ta_admin_reward_vault() from public, anon;
grant execute on function public.ta_rewards_put(text, jsonb), public.ta_rewards_mine(text), public.ta_admin_reward_vault() to authenticated;
revoke all on function private.rewards_guard() from public, anon, authenticated;

-- my own export gains my programs, without any sealed password
create or replace function public.ta_export_me() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('exported', now(),
    'profiles', (select coalesce(jsonb_agg(to_jsonb(p) - 'owner'), '[]') from public.ta_travel_profiles p where p.owner = auth.uid()),
    'records', (select coalesce(jsonb_agg(jsonb_build_object('profile', r.profile_id, 'kind', r.kind, 'id', r.id, 'rec', r.rec, 'deleted', r.deleted)), '[]') from public.ta_records r where r.owner = auth.uid()),
    'members', (select coalesce(jsonb_agg(to_jsonb(m) - 'owner'), '[]') from public.ta_trip_members m where m.owner = auth.uid()),
    'assignments', (select coalesce(jsonb_agg(to_jsonb(a) - 'owner'), '[]') from public.ta_assignments a where a.owner = auth.uid()),
    'friends', (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from public.ta_my_friends(null) f),
    'rewards', (select coalesce(jsonb_agg(to_jsonb(w) - 'owner' - 'secret' - 'secret_key'), '[]') from public.ta_rewards w where w.owner = auth.uid()));
$$;
