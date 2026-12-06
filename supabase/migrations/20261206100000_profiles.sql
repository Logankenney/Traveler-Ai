-- Traveler Ai account service, part 1: travel profiles, handles, cards and friends (2026-12-06).
--
-- Every save and every action belongs to a travel profile. An account (auth.users) builds as many travel profiles as it
-- likes ("me" first, then family, a work persona, a travel club), each with its own unique handle, card, privacy and
-- units. Friendships join profiles, not accounts. A profile's local id ("me", or the id the site made for it) is the
-- same one the site uses in this browser, so a log syncs to the right profile.
--
-- Privacy: the site builds two cards on the traveller's device, one with the Public fields and one with the Public and
-- Friends fields, so an Only me field never leaves it. The database hands the friend card only to accepted friends and
-- applies the per-section levels (vis) again to anything it serves from stored trips (part 2). No passport, ID or card
-- numbers are stored anywhere, and no carbon figures.

create extension if not exists citext with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;          -- helpers the site cannot call
revoke all on schema private from public;

-- ---- travel profiles --------------------------------------------------------------------------------------------
create table public.ta_travel_profiles (
  uid          uuid primary key default gen_random_uuid(),
  owner        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_id     text not null check (local_id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  name         text not null default '' check (length(name) <= 60),
  emoji        text not null default '🧭' check (length(emoji) <= 16),
  home_city    text not null default '' check (length(home_city) <= 80),
  units        text not null default 'mi' check (units in ('mi', 'km')),
  handle       extensions.citext unique check (handle is null or (handle ~ '^[a-z0-9_.]{3,24}$' and handle !~ '\.\.' and handle !~ '^\.' and handle !~ '\.$')),
  -- privacy per section: name bio home socials stats places badges trips upcoming friends -> public | friends | private
  vis          jsonb not null default '{"name":"public","bio":"public","home":"friends","socials":"public","stats":"public","places":"public","badges":"public","trips":"friends","upcoming":"private","friends":"friends"}'::jsonb
               check (jsonb_typeof(vis) = 'object'),
  card_public  jsonb not null default '{}'::jsonb check (jsonb_typeof(card_public) = 'object' and pg_column_size(card_public) < 32768),
  card_friends jsonb not null default '{}'::jsonb check (jsonb_typeof(card_friends) = 'object' and pg_column_size(card_friends) < 32768),
  avatar_path  text check (avatar_path is null or avatar_path ~ '^[0-9a-f-]{36}/[a-z0-9-]{1,40}\.(jpg|png|webp)$'),
  created      timestamptz not null default now(),
  updated      timestamptz not null default now(),
  unique (owner, local_id)
);
create index ta_travel_profiles_owner on public.ta_travel_profiles (owner);
comment on table public.ta_travel_profiles is 'Travel profiles: many per account, each with its own handle, cards, privacy and units. Every stored row names one.';

create table public.ta_friendships (
  requester  uuid not null references public.ta_travel_profiles (uid) on delete cascade,
  addressee  uuid not null references public.ta_travel_profiles (uid) on delete cascade,
  status     text not null default 'pending' check (status in ('pending', 'accepted')),
  created    timestamptz not null default now(),
  accepted   timestamptz,
  primary key (requester, addressee),
  check (requester <> addressee)
);
create index ta_friendships_addressee on public.ta_friendships (addressee);

create table public.ta_admins (user_id uuid primary key references auth.users (id) on delete cascade, added timestamptz not null default now());

alter table public.ta_travel_profiles enable row level security;
alter table public.ta_friendships enable row level security;
alter table public.ta_admins enable row level security;
revoke all on public.ta_travel_profiles, public.ta_friendships, public.ta_admins from anon, authenticated;

-- My own profiles: read and change directly. Handles and cards go through ta_profile_publish (checks reserved words);
-- other people's profiles only through the card functions below.
create policy "own profiles: read" on public.ta_travel_profiles for select to authenticated using (owner = (select auth.uid()));
create policy "own profiles: add" on public.ta_travel_profiles for insert to authenticated with check (owner = (select auth.uid()));
create policy "own profiles: change" on public.ta_travel_profiles for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "own profiles: remove" on public.ta_travel_profiles for delete to authenticated using (owner = (select auth.uid()) and local_id <> 'me');
grant select, delete on public.ta_travel_profiles to authenticated;
grant insert (local_id, name, emoji, home_city, units, vis), update (name, emoji, home_city, units, vis, avatar_path) on public.ta_travel_profiles to authenticated;

-- ---- helpers (private: not callable from the site) -----------------------------------------------------------------
create or replace function private.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated := now(); return new; end $$;
create trigger ta_travel_profiles_touch before update on public.ta_travel_profiles for each row execute function private.touch();

create or replace function private.vis_ok(v jsonb) returns boolean language sql immutable set search_path = '' as $$
  select not exists (select 1 from jsonb_each(v) e where e.key !~ '^[a-z]{2,12}$' or e.value not in ('"public"', '"friends"', '"private"'));
$$;
alter table public.ta_travel_profiles add constraint ta_vis_levels check (private.vis_ok(vis));

-- the caller's profiles
create or replace function private.mine() returns setof uuid language sql stable security definer set search_path = '' as $$
  select uid from public.ta_travel_profiles where owner = auth.uid();
$$;
-- the caller's profile by local id, made on first use (so "me" always exists once signed in)
create or replace function private.my_profile(p_local text) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  p_local := coalesce(nullif(p_local, ''), 'me');
  select uid into u from public.ta_travel_profiles where owner = auth.uid() and local_id = p_local;
  if u is null then
    if (select count(*) from public.ta_travel_profiles where owner = auth.uid()) >= 25 then raise exception 'Up to 25 profiles per account'; end if;
    insert into public.ta_travel_profiles (owner, local_id, name) values (auth.uid(), p_local, case when p_local = 'me' then 'My travels' else '' end)
    on conflict (owner, local_id) do nothing;
    select uid into u from public.ta_travel_profiles where owner = auth.uid() and local_id = p_local;
  end if;
  return u;
end $$;
-- does any profile of the caller have an accepted friendship with profile p (or own it)?
create or replace function private.sees_friend(p uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ta_travel_profiles where uid = p and owner = auth.uid())
      or exists (select 1 from public.ta_friendships f join public.ta_travel_profiles m on m.owner = auth.uid()
                 and ((f.requester = p and f.addressee = m.uid) or (f.addressee = p and f.requester = m.uid)) where f.status = 'accepted');
$$;
-- may the caller see section s of profile p? (public, friends with friends, always the owner)
create or replace function private.may_see(p uuid, s text) returns boolean language sql stable security definer set search_path = '' as $$
  select case coalesce((select vis ->> s from public.ta_travel_profiles where uid = p), 'private')
    when 'public' then true when 'friends' then private.sees_friend(p)
    else exists (select 1 from public.ta_travel_profiles where uid = p and owner = auth.uid()) end;
$$;
create or replace function private.by_handle(h text) returns uuid language sql stable security definer set search_path = '' as $$
  select uid from public.ta_travel_profiles where handle = lower(h)::extensions.citext;
$$;

-- ---- handles, cards, friends (the site's traveler.js calls these; p_profile defaults to "me") -----------------------
-- is a handle free (or already this profile's)?
create or replace function public.ta_handle_free(h text, p_profile text default 'me') returns boolean language sql stable security definer set search_path = '' as $$
  select lower(h) ~ '^[a-z0-9_.]{3,24}$' and not exists (select 1 from public.ta_travel_profiles where handle = lower(h)::extensions.citext
    and (owner = auth.uid() and local_id = coalesce(p_profile, 'me')) is not true);
$$;

create or replace function public.ta_profile_publish(h text, card_public jsonb, card_friends jsonb, p_profile text default 'me', p_vis jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.my_profile(p_profile); lh text := lower(h);
begin
  if lh ~ '^(admin|administrator|support|help|traveler|travelerai|traveler_ai|rova|staff|official|root|system|me|you|null|undefined|about|privacy|security|moderator|team)$' then
    raise exception 'That handle is kept for Traveler Ai'; end if;
  update public.ta_travel_profiles set handle = lh::extensions.citext,
    card_public = jsonb_set(coalesce(ta_profile_publish.card_public, '{}'), '{h}', to_jsonb(lh)),
    card_friends = jsonb_set(coalesce(ta_profile_publish.card_friends, '{}'), '{h}', to_jsonb(lh)),
    vis = coalesce(p_vis, vis)
  where uid = u;
exception when unique_violation then raise exception 'That handle is taken';
end $$;

-- a traveller's card as the caller may see it: the friend card for friends (and the owner), else the public card
create or replace function public.ta_traveler_card(h text) returns jsonb language sql stable security definer set search_path = '' as $$
  select case when private.sees_friend(p.uid) then p.card_friends else p.card_public end
  from public.ta_travel_profiles p where p.handle = lower(h)::extensions.citext;
$$;

-- send a friend request from one of my profiles to a handle; if they already asked that profile, this accepts it
create or replace function public.ta_friend_request(h text, p_from text default 'me') returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := private.my_profile(p_from); them uuid := private.by_handle(h); n int;
begin
  if (select handle from public.ta_travel_profiles where uid = me) is null then raise exception 'Choose your handle first'; end if;
  if them is null then raise exception 'No traveller has that handle'; end if;
  if them in (select private.mine()) then raise exception 'That is one of your own profiles'; end if;
  update public.ta_friendships set status = 'accepted', accepted = now() where requester = them and addressee = me and status = 'pending';
  get diagnostics n = row_count; if n > 0 then return 'accepted'; end if;
  if exists (select 1 from public.ta_friendships where requester = me and addressee = them) then return 'pending'; end if;
  select count(*) into n from public.ta_friendships f where f.requester in (select private.mine()) and f.status = 'pending' and f.created > now() - interval '1 day';
  if n >= 100 then raise exception 'Too many requests today'; end if;
  insert into public.ta_friendships (requester, addressee) values (me, them) on conflict do nothing;
  return 'pending';
end $$;

-- accept (true) or decline / remove (false) a friendship with a handle, for one of my profiles (any, when not named)
create or replace function public.ta_friend_respond(h text, accept boolean, p_as text default null) returns void language plpgsql security definer set search_path = '' as $$
declare them uuid := private.by_handle(h);
begin
  if them is null or auth.uid() is null then return; end if;
  if accept then
    update public.ta_friendships set status = 'accepted', accepted = now()
    where requester = them and addressee in (select uid from public.ta_travel_profiles where owner = auth.uid() and (p_as is null or local_id = p_as));
  else
    delete from public.ta_friendships where (requester = them and addressee in (select private.mine())) or (addressee = them and requester in (select private.mine()));
  end if;
end $$;

-- friends and requests of my profiles (one, or all), each with the card I may see
create or replace function public.ta_my_friends(p_profile text default null)
returns table (handle text, status text, direction text, since timestamptz, card jsonb, as_profile text)
language sql stable security definer set search_path = '' as $$
  select o.handle::text, f.status, case when f.requester = m.uid then 'out' else 'in' end, coalesce(f.accepted, f.created),
         case when f.status = 'accepted' then o.card_friends else o.card_public end, m.local_id
  from public.ta_travel_profiles m
  join public.ta_friendships f on m.uid in (f.requester, f.addressee)
  join public.ta_travel_profiles o on o.uid = case when f.requester = m.uid then f.addressee else f.requester end
  where m.owner = auth.uid() and (p_profile is null or m.local_id = p_profile);
$$;

-- find travellers by the start of their handle (20 at most; never my own profiles)
create or replace function public.ta_find_travelers(q text) returns table (handle text, card jsonb)
language sql stable security definer set search_path = '' as $$
  select p.handle::text, case when private.sees_friend(p.uid) then p.card_friends else p.card_public end
  from public.ta_travel_profiles p
  where length(regexp_replace(coalesce(q, ''), '[^a-z0-9_.]', '', 'gi')) >= 2 and p.handle is not null
    and p.handle::text like lower(regexp_replace(q, '[^a-z0-9_.]', '', 'gi')) || '%' and p.owner is distinct from auth.uid()
  order by p.handle limit 20;
$$;

-- recommended friends for one of my profiles: friends of its friends (most mutual first), then travellers whose public
-- cards share its countries; never someone it already knows or asked, never my own profiles
create or replace function public.ta_friend_suggestions(p_profile text default 'me') returns table (handle text, card jsonb, mutual int, shared int)
language sql stable security definer set search_path = '' as $$
  with me as (select uid, card_friends from public.ta_travel_profiles where owner = auth.uid() and local_id = coalesce(p_profile, 'me')),
  known as (select case when f.requester = me.uid then f.addressee else f.requester end as id from public.ta_friendships f, me where me.uid in (f.requester, f.addressee)),
  fof as (select case when f.requester = k.id then f.addressee else f.requester end as id, count(*)::int as n
          from public.ta_friendships f join known k on k.id in (f.requester, f.addressee) where f.status = 'accepted' group by 1),
  mycc as (select jsonb_array_elements_text(coalesce(me.card_friends -> 'cc', '[]'::jsonb)) as cc from me),
  cand as (select p.handle::text as handle, p.card_public as card, coalesce(fof.n, 0) as mutual,
                  (select count(*)::int from jsonb_array_elements_text(case when jsonb_typeof(p.card_public -> 'cc') = 'array' then p.card_public -> 'cc' else '[]'::jsonb end) c where c in (select cc from mycc)) as shared
           from public.ta_travel_profiles p left join fof on fof.id = p.uid
           where p.handle is not null and p.owner <> auth.uid() and p.uid not in (select id from known))
  select handle, card, mutual, shared from cand where mutual > 0 or shared > 0 order by mutual desc, shared desc, handle limit 20;
$$;

-- ---- admins ------------------------------------------------------------------------------------------------------
create or replace function public.ta_is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ta_admins where user_id = auth.uid());
$$;

-- ---- grants: everything above is for signed-in travellers, except checking a handle and reading a public card -----
revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.mine(), private.sees_friend(uuid), private.may_see(uuid, text), private.vis_ok(jsonb), private.touch() to authenticated;
revoke all on function public.ta_handle_free(text, text), public.ta_profile_publish(text, jsonb, jsonb, text, jsonb), public.ta_traveler_card(text),
  public.ta_friend_request(text, text), public.ta_friend_respond(text, boolean, text), public.ta_my_friends(text), public.ta_find_travelers(text),
  public.ta_friend_suggestions(text), public.ta_is_admin() from public, anon;
grant execute on function public.ta_handle_free(text, text), public.ta_profile_publish(text, jsonb, jsonb, text, jsonb), public.ta_traveler_card(text),
  public.ta_friend_request(text, text), public.ta_friend_respond(text, boolean, text), public.ta_my_friends(text), public.ta_find_travelers(text),
  public.ta_friend_suggestions(text), public.ta_is_admin() to authenticated;
grant execute on function public.ta_handle_free(text, text), public.ta_traveler_card(text) to anon;
