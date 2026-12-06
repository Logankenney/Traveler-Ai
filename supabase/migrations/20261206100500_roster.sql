-- Traveler Ai account service, part 5: the owner's traveller roster (2026-12-06, Logan: "all information built and
-- updated in an excel file ... First Name, Last Name, Traveler_ID (@handle), Social Site Connectors, Date Joined, Every
-- Date Accessed ... and unique user assigned key ... as a data backup access file only").
--
-- Each account has a member key (TA-XXXX-XXXX-XXXX) and its first and last name (ta_accounts, asked at sign-up). Passwords are never stored readable: the sign-in provider keeps only a one-way
-- hash, so no roster can hold them. Social links are the ones the traveller shared at Friends or Public level.

-- one row per travel profile (an account with no profile yet still shows), for the owner only
create or replace function public.ta_admin_roster()
returns table (member_key text, first_name text, last_name text, email text, profile text, profile_name text, traveler_id text,
               socials jsonb, joined timestamptz, last_sign_in timestamptz, days_accessed int, dates_accessed text, archived timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ta_is_admin() then raise exception 'Only the owner sees the roster' using errcode = '42501'; end if;
  return query
  select a.member_key, a.first_name, a.last_name, u.email::text, p.local_id, p.name, case when p.handle is null then null else '@' || p.handle::text end,
         coalesce(case when jsonb_typeof(p.card_friends -> 's') = 'object' then p.card_friends -> 's' end, '{}'::jsonb),
         a.joined, u.last_sign_in_at,
         (select count(distinct x.at::date)::int from public.ta_access x where x.user_id = a.user_id),
         (select string_agg(d::text, ', ' order by d) from (select distinct x.at::date as d from public.ta_access x where x.user_id = a.user_id) dd),
         coalesce(a.archived, p.archived)
  from public.ta_accounts a join auth.users u on u.id = a.user_id
  left join public.ta_travel_profiles p on p.owner = a.user_id
  order by a.joined, p.local_id;
end $$;

-- every recorded access (sign-ins, visits, pages, features) with the member key, for the owner only
create or replace function public.ta_admin_access_log(days int default 366)
returns table (member_key text, email text, profile text, event text, page text, detail text, at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ta_is_admin() then raise exception 'Only the owner sees the access log' using errcode = '42501'; end if;
  return query select a.member_key, u.email::text, x.profile, x.event, x.page, x.detail, x.at
    from public.ta_access x join public.ta_accounts a on a.user_id = x.user_id join auth.users u on u.id = x.user_id
    where x.at > now() - make_interval(days => least(greatest(coalesce(days, 366), 1), 3660)) order by x.at;
end $$;

revoke all on function public.ta_admin_roster(), public.ta_admin_access_log(int) from public, anon;
grant execute on function public.ta_admin_roster(), public.ta_admin_access_log(int) to authenticated;
