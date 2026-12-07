-- Personal and professional profiles within one sign-in (Logan 2026-12-07 09:44Z: "add a personal and professional
-- account within a single user"). An account already holds many travel profiles; each now says whether it is personal
-- (the default) or professional. Each keeps its own log, handle, friends and privacy. The roster shows the kind and
-- the number of trips (Logan 09:43Z: "add number of trips as a column"). Nothing is deleted.

alter table public.ta_travel_profiles add column if not exists kind text not null default 'personal';
alter table public.ta_travel_profiles add constraint ta_profile_kind check (kind in ('personal', 'professional'));
grant update (kind) on public.ta_travel_profiles to authenticated;

-- the site sends the kind with the name, emoji and home city (cloudsync.js); older callers leave it as it is
drop function if exists public.ta_profile_ensure(text, text, text, text);
create or replace function public.ta_profile_ensure(p_profile text, p_name text default null, p_emoji text default null, p_home text default null, p_kind text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := private.my_profile(p_profile);
begin
  if p_kind is not null and p_kind not in ('personal', 'professional') then raise exception 'A profile is personal or professional'; end if;
  update public.ta_travel_profiles set name = coalesce(left(p_name, 60), name), emoji = coalesce(left(p_emoji, 16), emoji), home_city = coalesce(left(p_home, 80), home_city),
    kind = coalesce(p_kind, kind)
  where uid = u and (p_name is not null or p_emoji is not null or p_home is not null or p_kind is not null);
  return u;
end $$;
revoke all on function public.ta_profile_ensure(text, text, text, text, text) from public, anon;
grant execute on function public.ta_profile_ensure(text, text, text, text, text) to authenticated;

-- the roster, with the kind and the trips (kept and not removed) of each profile
drop function if exists public.ta_admin_roster();
create or replace function public.ta_admin_roster()
returns table(member_key text, first_name text, last_name text, email text, profile text, profile_name text, profile_kind text, trips integer, traveler_id text, socials jsonb,
  joined timestamptz, last_sign_in timestamptz, days_accessed integer, dates_accessed text, archived timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ta_is_admin() then raise exception 'Only the owner sees the roster' using errcode = '42501'; end if;
  return query
  select a.member_key, a.first_name, a.last_name, u.email::text, p.local_id, coalesce(nullif(p.own ->> 'name', ''), p.name), p.kind,
         (select count(*)::int from public.ta_records r where r.owner = p.owner and r.profile_id = p.local_id and r.kind = 'trips' and not r.deleted),
         case when p.handle is null then null else '@' || p.handle::text end,
         coalesce(case when jsonb_typeof(p.card_friends -> 's') = 'object' then p.card_friends -> 's' end, '{}'::jsonb),
         a.joined, u.last_sign_in_at,
         (select count(distinct x.at::date)::int from public.ta_access x where x.user_id = a.user_id),
         (select string_agg(d::text, ', ' order by d) from (select distinct x.at::date as d from public.ta_access x where x.user_id = a.user_id) dd),
         coalesce(a.archived, p.archived)
  from public.ta_accounts a join auth.users u on u.id = a.user_id
  left join public.ta_travel_profiles p on p.owner = a.user_id
  order by a.joined, p.local_id;
end $$;
revoke all on function public.ta_admin_roster() from public, anon;
grant execute on function public.ta_admin_roster() to authenticated;
