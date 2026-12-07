-- Traveler Profile kept with the account (Logan 2026-12-07: "once saved make sure it links to the user account").
-- The published cards hold only what others may see. This adds the owner's own full copy of each Traveler Profile
-- (handle, name, bio, home, socials, privacy levels, friends, invites, stamps), readable only by its owner through
-- row level security, so the profile comes back on another device and a profile built while signed out attaches
-- to the account at sign-in. Nothing is removed: a save replaces the copy, and the row is never deleted.

alter table public.ta_travel_profiles add column if not exists own jsonb, add column if not exists own_at timestamptz;
alter table public.ta_travel_profiles add constraint ta_own_size check (own is null or pg_column_size(own) <= 65536);

-- every key and text value in a JSON document, at any depth, checked like a log record (no ID or card numbers, no carbon)
create or replace function private.forbidden_deep(d jsonb) returns text language sql immutable set search_path = '' as $$
  with recursive walk(k, v) as (
    select '', d
    union all
    select coalesce(e.key, w.k), coalesce(e.value, a.value)
    from walk w
    left join lateral jsonb_each(case when jsonb_typeof(w.v) = 'object' then w.v end) e on true
    left join lateral jsonb_array_elements(case when jsonb_typeof(w.v) = 'array' then w.v end) a on true
    where e.key is not null or a.value is not null
  )
  select min(private.forbidden(jsonb_build_object(k, case when jsonb_typeof(v) = 'string' then v #>> '{}' else '' end)))
  from walk where k <> '';
$$;
grant execute on function private.forbidden_deep(jsonb) to authenticated;

-- keep my profile's full copy; an older copy (p_at before the one kept) is refused so devices never step back in time
create or replace function public.ta_profile_keep(p_profile text, p_own jsonb, p_at timestamptz default now())
returns timestamptz language plpgsql security invoker set search_path = '' as $$
declare u uuid := public.ta_profile_ensure(coalesce(nullif(p_profile, ''), 'me')); bad text; kept timestamptz;
begin
  if jsonb_typeof(p_own) <> 'object' then raise exception 'A profile is an object'; end if;
  bad := private.forbidden_deep(p_own);
  if bad is not null then raise exception 'Not kept: %', bad using errcode = '22023'; end if;
  p_at := least(coalesce(p_at, now()), now() + interval '5 minutes');
  update public.ta_travel_profiles set own = p_own, own_at = p_at
  where uid = u and (own_at is null or own_at <= p_at)
  returning own_at into kept;
  return coalesce(kept, (select own_at from public.ta_travel_profiles where uid = u));
end $$;

-- my profile's full copy (null until first kept), with its handle and when it was kept
create or replace function public.ta_profile_mine(p_profile text default 'me')
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('own', own, 'at', own_at, 'handle', handle, 'name', name, 'home', home_city, 'emoji', emoji)
  from public.ta_travel_profiles where owner = (select auth.uid()) and local_id = coalesce(nullif(p_profile, ''), 'me') and archived is null;
$$;

grant update (own, own_at) on public.ta_travel_profiles to authenticated;
revoke execute on function public.ta_profile_keep(text, jsonb, timestamptz), public.ta_profile_mine(text) from public, anon;
grant execute on function public.ta_profile_keep(text, jsonb, timestamptz), public.ta_profile_mine(text) to authenticated;
