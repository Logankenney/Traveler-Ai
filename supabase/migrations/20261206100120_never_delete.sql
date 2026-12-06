-- Traveler Ai account service: nothing is ever deleted (Logan 2026-12-06 10:05Z: "do not delete anything ever").
--
-- Every removal is an archive instead: a removed record is a tombstone that keeps its last content, a declined or
-- ended friendship keeps its row with a status, a trip member who leaves or is removed and an assignment taken back
-- are stamped `archived`, and an archived account is hidden from everyone and can be restored. A trigger on every table
-- refuses DELETE outright, so not even the database's own functions, a cascade from a removed sign-in, or a mistake
-- in a later migration can erase a row.

-- ---- accounts: a member key, the name given at sign-up, and the archive stamp ------------------------------------
create table public.ta_accounts (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  member_key text not null unique default ('TA-' || upper(substr(md5(gen_random_uuid()::text), 1, 4)) || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 4)) || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 4))),
  first_name text not null default '' check (length(first_name) <= 60),
  last_name  text not null default '' check (length(last_name) <= 60),
  joined     timestamptz not null default now(),
  archived   timestamptz                  -- the traveller archived the account: hidden from everyone, kept, restorable
);
alter table public.ta_accounts enable row level security;
revoke all on public.ta_accounts from anon, authenticated;
create policy "accounts: my own row" on public.ta_accounts for select to authenticated using (user_id = (select auth.uid()));
create policy "accounts: change my name" on public.ta_accounts for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select on public.ta_accounts to authenticated;
grant update (first_name, last_name) on public.ta_accounts to authenticated;

-- a new account gets its row and key, with the names given at sign-up
create or replace function private.new_account() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ta_accounts (user_id, first_name, last_name, joined)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'first_name', ''), 60), left(coalesce(new.raw_user_meta_data ->> 'last_name', ''), 60), coalesce(new.created_at, now()))
  on conflict (user_id) do nothing;
  return new;
end $$;
create trigger ta_new_account after insert on auth.users for each row execute function private.new_account();
insert into public.ta_accounts (user_id, joined) select id, coalesce(created_at, now()) from auth.users on conflict do nothing;

revoke all on function private.new_account() from public, anon, authenticated;

-- ---- archive columns ----------------------------------------------------------------------------------------------
alter table public.ta_travel_profiles add column archived timestamptz;
alter table public.ta_friendships add column ended timestamptz;
alter table public.ta_friendships drop constraint ta_friendships_status_check;
alter table public.ta_friendships add constraint ta_friendships_status_check check (status in ('pending', 'accepted', 'declined', 'ended'));
alter table public.ta_trip_members add column archived timestamptz;
alter table public.ta_assignments add column archived timestamptz;

-- ---- no deletes, by anyone -----------------------------------------------------------------------------------------
create or replace function private.never_delete() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'Traveler Ai never deletes (% is archived instead)', tg_table_name using errcode = '42501'; end $$;
do $$ declare t text; begin
  foreach t in array array['ta_accounts', 'ta_travel_profiles', 'ta_friendships', 'ta_admins', 'ta_records', 'ta_trip_members', 'ta_assignments', 'ta_trip_invites', 'ta_access'] loop
    execute format('create trigger %I before delete on public.%I for each row execute function private.never_delete()', t || '_never_delete', t);
    execute format('revoke delete, truncate on public.%I from anon, authenticated', t);
  end loop;
end $$;
drop policy "own profiles: remove" on public.ta_travel_profiles;
drop policy "records: remove own" on public.ta_records;
drop policy "members: owner removes, a member leaves" on public.ta_trip_members;
drop policy "assignments: owner removes, assignee steps off" on public.ta_assignments;
grant update (archived) on public.ta_travel_profiles to authenticated;

-- ---- access follows the archive stamps ----------------------------------------------------------------------------
create or replace function private.trip_role(o uuid, p text, t text) returns text language sql stable security definer set search_path = '' as $$
  select case when o = auth.uid() then 'owner' else
    (select case when bool_or(m.role = 'editor') then 'editor' when count(*) > 0 then 'viewer' end
     from public.ta_trip_members m join public.ta_travel_profiles me on me.uid = m.member and me.owner = auth.uid()
     where m.owner = o and m.profile_id = p and m.trip_id = t and m.archived is null) end;
$$;
create or replace function private.trip_edit(o uuid, p text, t text) returns boolean language sql stable security definer set search_path = '' as $$
  select o = auth.uid() or exists (select 1 from public.ta_trip_members m join public.ta_travel_profiles me on me.uid = m.member and me.owner = auth.uid()
     where m.owner = o and m.profile_id = p and m.trip_id = t and m.role = 'editor' and m.archived is null);
$$;
create or replace function private.assigned(o uuid, p text, k text, i text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ta_assignments a join public.ta_travel_profiles me on me.uid = a.assignee and me.owner = auth.uid()
     where a.owner = o and a.profile_id = p and a.kind = k and a.record_id = i and a.archived is null);
$$;
-- a profile others may find and see: neither it nor its account archived
create or replace function private.listed(p uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ta_travel_profiles t where t.uid = p and t.archived is null
    and not exists (select 1 from public.ta_accounts a where a.user_id = t.owner and a.archived is not null));
$$;
create or replace function private.by_handle(h text) returns uuid language sql stable security definer set search_path = '' as $$
  select uid from public.ta_travel_profiles where handle = lower(h)::extensions.citext and private.listed(uid);
$$;

-- friendships: declining or ending keeps the row; asking again reopens it
create or replace function public.ta_friend_respond(h text, accept boolean, p_as text default null) returns void language plpgsql security definer set search_path = '' as $$
declare them uuid := private.by_handle(h);
begin
  if them is null or auth.uid() is null then return; end if;
  if accept then
    update public.ta_friendships set status = 'accepted', accepted = now(), ended = null
    where requester = them and status = 'pending' and addressee in (select uid from public.ta_travel_profiles where owner = auth.uid() and (p_as is null or local_id = p_as));
  else
    update public.ta_friendships set status = case when status = 'accepted' then 'ended' else 'declined' end, ended = now()
    where status in ('pending', 'accepted') and ((requester = them and addressee in (select private.mine())) or (addressee = them and requester in (select private.mine())));
  end if;
end $$;
create or replace function public.ta_friend_request(h text, p_from text default 'me') returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := private.my_profile(p_from); them uuid := private.by_handle(h); n int;
begin
  if (select handle from public.ta_travel_profiles where uid = me) is null then raise exception 'Choose your handle first'; end if;
  if them is null then raise exception 'No traveller has that handle'; end if;
  if them in (select private.mine()) then raise exception 'That is one of your own profiles'; end if;
  update public.ta_friendships set status = 'accepted', accepted = now(), ended = null where requester = them and addressee = me and status = 'pending';
  get diagnostics n = row_count; if n > 0 then return 'accepted'; end if;
  if exists (select 1 from public.ta_friendships where ((requester = me and addressee = them) or (requester = them and addressee = me)) and status = 'accepted') then return 'accepted'; end if;
  select count(*) into n from public.ta_friendships f where f.requester in (select private.mine()) and f.status = 'pending' and f.created > now() - interval '1 day';
  if n >= 100 then raise exception 'Too many requests today'; end if;
  insert into public.ta_friendships (requester, addressee) values (me, them)
  on conflict (requester, addressee) do update set status = 'pending', created = now(), ended = null, accepted = null where public.ta_friendships.status in ('declined', 'ended');
  return 'pending';
end $$;
create or replace function public.ta_my_friends(p_profile text default null)
returns table (handle text, status text, direction text, since timestamptz, card jsonb, as_profile text)
language sql stable security definer set search_path = '' as $$
  select o.handle::text, f.status, case when f.requester = m.uid then 'out' else 'in' end, coalesce(f.accepted, f.created),
         case when f.status = 'accepted' then o.card_friends else o.card_public end, m.local_id
  from public.ta_travel_profiles m
  join public.ta_friendships f on m.uid in (f.requester, f.addressee) and f.status in ('pending', 'accepted')
  join public.ta_travel_profiles o on o.uid = case when f.requester = m.uid then f.addressee else f.requester end and private.listed(o.uid)
  where m.owner = auth.uid() and (p_profile is null or m.local_id = p_profile);
$$;
create or replace function public.ta_traveler_card(h text) returns jsonb language sql stable security definer set search_path = '' as $$
  select case when private.sees_friend(p.uid) then p.card_friends else p.card_public end
  from public.ta_travel_profiles p where p.handle = lower(h)::extensions.citext and private.listed(p.uid);
$$;
create or replace function public.ta_find_travelers(q text) returns table (handle text, card jsonb)
language sql stable security definer set search_path = '' as $$
  select p.handle::text, case when private.sees_friend(p.uid) then p.card_friends else p.card_public end
  from public.ta_travel_profiles p
  where length(regexp_replace(coalesce(q, ''), '[^a-z0-9_.]', '', 'gi')) >= 2 and p.handle is not null and private.listed(p.uid)
    and p.handle::text like lower(regexp_replace(q, '[^a-z0-9_.]', '', 'gi')) || '%' and p.owner is distinct from auth.uid()
  order by p.handle limit 20;
$$;
create or replace function public.ta_friend_suggestions(p_profile text default 'me') returns table (handle text, card jsonb, mutual int, shared int)
language sql stable security definer set search_path = '' as $$
  with me as (select uid, card_friends from public.ta_travel_profiles where owner = auth.uid() and local_id = coalesce(p_profile, 'me')),
  known as (select case when f.requester = me.uid then f.addressee else f.requester end as id from public.ta_friendships f, me where me.uid in (f.requester, f.addressee) and f.status in ('pending', 'accepted')),
  fof as (select case when f.requester = k.id then f.addressee else f.requester end as id, count(*)::int as n
          from public.ta_friendships f join known k on k.id in (f.requester, f.addressee) where f.status = 'accepted' group by 1),
  mycc as (select jsonb_array_elements_text(coalesce(me.card_friends -> 'cc', '[]'::jsonb)) as cc from me),
  cand as (select p.handle::text as handle, p.card_public as card, coalesce(fof.n, 0) as mutual,
                  (select count(*)::int from jsonb_array_elements_text(case when jsonb_typeof(p.card_public -> 'cc') = 'array' then p.card_public -> 'cc' else '[]'::jsonb end) c where c in (select cc from mycc)) as shared
           from public.ta_travel_profiles p left join fof on fof.id = p.uid
           where p.handle is not null and p.owner <> auth.uid() and p.uid not in (select id from known) and private.listed(p.uid))
  select handle, card, mutual, shared from cand where mutual > 0 or shared > 0 order by mutual desc, shared desc, handle limit 20;
$$;

create or replace function private.members_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.ta_records where owner = new.owner and profile_id = new.profile_id and kind = 'trips' and id = new.trip_id and not deleted) then
    raise exception 'No such trip'; end if;
  if exists (select 1 from public.ta_travel_profiles where uid = new.member and owner = new.owner) then raise exception 'Assign your own profiles instead of sharing with them'; end if;
  if (select count(*) from public.ta_trip_members where owner = new.owner and profile_id = new.profile_id and trip_id = new.trip_id and archived is null) >= 50 then raise exception 'Up to 50 people per trip'; end if;
  return new;
end $$;

revoke all on function private.never_delete(), private.listed(uuid) from public, anon, authenticated;
grant execute on function private.listed(uuid), private.by_handle(text), private.trip_role(uuid, text, text), private.trip_edit(uuid, text, text), private.assigned(uuid, text, text, text) to authenticated;

-- un-archiving by asking again (share, assign) is an update, so those columns may be written by the owner
create policy "assignments: owner changes" on public.ta_assignments for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
grant update (role, archived) on public.ta_trip_members to authenticated;
grant update (archived) on public.ta_assignments to authenticated;
