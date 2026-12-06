-- Traveler Profiles and friends, for the Traveler Ai account service (Supabase project "Traveler Ai", at full rollout).
-- Run once in the project's SQL editor after the sign-in tables. Nothing here runs until account-config.js names the service.
--
-- The site never sends a private field: it publishes two cards made on the traveller's device, one with the Public fields
-- and one with the Public and Friends fields. The database keeps the friend card to accepted friends. Tables are closed to
-- direct reads and writes; everything goes through the functions below, which check who is calling (auth.uid()).

create extension if not exists citext;

create table if not exists public.ta_profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  handle       citext not null unique check (handle ~ '^[a-z0-9_.]{3,24}$' and handle !~ '\.\.' and handle !~ '^\.' and handle !~ '\.$'),
  card_public  jsonb not null default '{}'::jsonb check (pg_column_size(card_public) < 32768),
  card_friends jsonb not null default '{}'::jsonb check (pg_column_size(card_friends) < 32768),
  updated      timestamptz not null default now()
);

create table if not exists public.ta_friendships (
  requester  uuid not null references auth.users (id) on delete cascade,
  addressee  uuid not null references auth.users (id) on delete cascade,
  status     text not null default 'pending' check (status in ('pending', 'accepted')),
  created    timestamptz not null default now(),
  accepted   timestamptz,
  primary key (requester, addressee),
  check (requester <> addressee)
);
create index if not exists ta_friendships_addressee on public.ta_friendships (addressee);

alter table public.ta_profiles enable row level security;
alter table public.ta_friendships enable row level security;
-- no policies: no direct access from the site; the functions below are the only way in
revoke all on public.ta_profiles, public.ta_friendships from anon, authenticated;

create or replace function public.ta_is_friend(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from ta_friendships where status = 'accepted' and ((requester = a and addressee = b) or (requester = b and addressee = a)));
$$;

-- is a handle free (or already mine)?
create or replace function public.ta_handle_free(h text) returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from ta_profiles where handle = h::citext and user_id <> auth.uid());
$$;

-- publish my handle and my two cards (the card's own handle is forced to match)
create or replace function public.ta_profile_publish(h text, card_public jsonb, card_friends jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if lower(h) in ('admin','administrator','support','help','traveler','travelerai','traveler_ai','rova','staff','official','root','system','me','you','null','undefined','about','privacy','security') then
    raise exception 'That handle is kept for Traveler Ai'; end if;
  insert into ta_profiles (user_id, handle, card_public, card_friends, updated)
  values (auth.uid(), lower(h), jsonb_set(card_public, '{h}', to_jsonb(lower(h))), jsonb_set(card_friends, '{h}', to_jsonb(lower(h))), now())
  on conflict (user_id) do update set handle = excluded.handle, card_public = excluded.card_public, card_friends = excluded.card_friends, updated = now();
exception when unique_violation then raise exception 'That handle is taken';
end $$;

-- a traveller's card, as the caller may see it: the friend card for accepted friends (and myself), else the public card
create or replace function public.ta_traveler_card(h text) returns jsonb language sql stable security definer set search_path = public as $$
  select case when p.user_id = auth.uid() or ta_is_friend(p.user_id, auth.uid()) then p.card_friends else p.card_public end
  from ta_profiles p where p.handle = h::citext;
$$;

-- send a friend request by handle; if they already asked me, this accepts it
create or replace function public.ta_friend_request(h text) returns text language plpgsql security definer set search_path = public as $$
declare them uuid; n int;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from ta_profiles where user_id = auth.uid()) then raise exception 'Choose your handle first'; end if;
  select user_id into them from ta_profiles where handle = h::citext;
  if them is null then raise exception 'No traveller has that handle'; end if;
  if them = auth.uid() then raise exception 'That is you'; end if;
  update ta_friendships set status = 'accepted', accepted = now() where requester = them and addressee = auth.uid() and status = 'pending';
  get diagnostics n = row_count; if n > 0 then return 'accepted'; end if;
  select count(*) into n from ta_friendships where requester = auth.uid() and status = 'pending' and created > now() - interval '1 day';
  if n >= 100 then raise exception 'Too many requests today'; end if;
  insert into ta_friendships (requester, addressee) values (auth.uid(), them) on conflict do nothing;
  return 'pending';
end $$;

-- accept (true) or decline / remove (false) a friendship with a handle, either direction
create or replace function public.ta_friend_respond(h text, accept boolean) returns void language plpgsql security definer set search_path = public as $$
declare them uuid;
begin
  select user_id into them from ta_profiles where handle = h::citext;
  if them is null or auth.uid() is null then return; end if;
  if accept then
    update ta_friendships set status = 'accepted', accepted = now() where requester = them and addressee = auth.uid();
  else
    delete from ta_friendships where (requester = them and addressee = auth.uid()) or (requester = auth.uid() and addressee = them);
  end if;
end $$;

-- my friends and requests, each with the card I may see
create or replace function public.ta_my_friends() returns table (handle text, status text, direction text, since timestamptz, card jsonb)
language sql stable security definer set search_path = public as $$
  select p.handle::text, f.status, case when f.requester = auth.uid() then 'out' else 'in' end, coalesce(f.accepted, f.created),
         case when f.status = 'accepted' then p.card_friends else p.card_public end
  from ta_friendships f join ta_profiles p on p.user_id = case when f.requester = auth.uid() then f.addressee else f.requester end
  where auth.uid() in (f.requester, f.addressee);
$$;

revoke all on function public.ta_is_friend(uuid, uuid) from public, anon, authenticated;
grant execute on function public.ta_handle_free(text), public.ta_profile_publish(text, jsonb, jsonb), public.ta_traveler_card(text),
  public.ta_friend_request(text), public.ta_friend_respond(text, boolean), public.ta_my_friends() to authenticated;
grant execute on function public.ta_traveler_card(text), public.ta_handle_free(text) to anon;

-- find travellers by the start of their handle (public cards only, 20 at most)
create or replace function public.ta_find_travelers(q text) returns table (handle text, card jsonb)
language sql stable security definer set search_path = public as $$
  select p.handle::text, case when ta_is_friend(p.user_id, auth.uid()) then p.card_friends else p.card_public end
  from ta_profiles p
  where length(coalesce(q, '')) >= 2 and p.handle like (lower(regexp_replace(q, '[^a-z0-9_.]', '', 'gi')) || '%') and p.user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000')
  order by p.handle limit 20;
$$;

-- recommended friends: friends of my friends (most mutual friends first), then travellers whose public cards share my
-- countries; never someone I already know or asked
create or replace function public.ta_friend_suggestions() returns table (handle text, card jsonb, mutual int, shared int)
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as id),
  mine as (select case when f.requester = me.id then f.addressee else f.requester end as id from ta_friendships f, me where me.id in (f.requester, f.addressee)),
  fof as (select case when f.requester = m.id then f.addressee else f.requester end as id, count(*)::int as n
          from ta_friendships f join mine m on m.id in (f.requester, f.addressee) where f.status = 'accepted' group by 1),
  mycc as (select jsonb_array_elements_text(coalesce(card_friends -> 'cc', '[]'::jsonb)) as cc from ta_profiles, me where user_id = me.id),
  cand as (select p.user_id, p.handle::text as handle, p.card_public as card, coalesce(fof.n, 0) as mutual,
                  (select count(*)::int from jsonb_array_elements_text(coalesce(p.card_public -> 'cc', '[]'::jsonb)) c where c in (select cc from mycc)) as shared
           from ta_profiles p left join fof on fof.id = p.user_id, me
           where p.user_id <> me.id and p.user_id not in (select id from mine))
  select handle, card, mutual, shared from cand where mutual > 0 or shared > 0 order by mutual desc, shared desc, handle limit 20;
$$;
grant execute on function public.ta_find_travelers(text), public.ta_friend_suggestions() to authenticated;
