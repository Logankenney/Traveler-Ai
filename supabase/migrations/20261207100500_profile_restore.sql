-- Traveler Profile restore (Logan 2026-12-07 09:37Z: "my name is not saved to profile").
-- A device whose own copy had no handle sent that blank copy up the first time it signed in after the full copy was
-- added, so the account's full copy lost the handle, name, home and socials (the published cards still had them).
-- 1. A kept copy never loses the handle the account already has.
-- 2. ta_profile_mine also returns the owner's own friends card and the account name, so a device can fill gaps.
-- 3. One repair of the copies already kept: the handle comes back, and an empty name, bio, home or socials is filled
--    from the owner's own friends card (else the name from the account). own_at moves to now so devices take it.
-- Nothing is deleted.

create or replace function public.ta_profile_keep(p_profile text, p_own jsonb, p_at timestamptz default now())
returns timestamptz language plpgsql security invoker set search_path = '' as $$
declare u uuid := public.ta_profile_ensure(coalesce(nullif(p_profile, ''), 'me')); bad text; kept timestamptz; h text;
begin
  if jsonb_typeof(p_own) <> 'object' then raise exception 'A profile is an object'; end if;
  bad := private.forbidden_deep(p_own);
  if bad is not null then raise exception 'Not kept: %', bad using errcode = '22023'; end if;
  select handle::text into h from public.ta_travel_profiles where uid = u;
  if h is not null and coalesce(p_own->>'handle', '') = '' then p_own := p_own || jsonb_build_object('handle', h); end if;
  p_at := least(coalesce(p_at, now()), now() + interval '5 minutes');
  update public.ta_travel_profiles set own = p_own, own_at = p_at
  where uid = u and (own_at is null or own_at <= p_at)
  returning own_at into kept;
  return coalesce(kept, (select own_at from public.ta_travel_profiles where uid = u));
end $$;

create or replace function public.ta_profile_mine(p_profile text default 'me')
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('own', p.own, 'at', p.own_at, 'handle', p.handle, 'name', p.name, 'home', p.home_city, 'emoji', p.emoji,
    'card', p.card_friends, 'account', trim(coalesce(a.first_name, '') || ' ' || coalesce(a.last_name, '')))
  from public.ta_travel_profiles p left join public.ta_accounts a on a.user_id = p.owner
  where p.owner = (select auth.uid()) and p.local_id = coalesce(nullif(p_profile, ''), 'me') and p.archived is null;
$$;
revoke execute on function public.ta_profile_mine(text) from public, anon;
grant execute on function public.ta_profile_mine(text) to authenticated;

-- the repair
update public.ta_travel_profiles p set
  own = p.own
    || jsonb_build_object('handle', p.handle::text)
    || case when coalesce(p.own->>'name', '') = '' then jsonb_build_object('name', coalesce(nullif(p.card_friends->>'n', ''),
         (select nullif(trim(coalesce(a.first_name, '') || ' ' || coalesce(a.last_name, '')), '') from public.ta_accounts a where a.user_id = p.owner), '')) else '{}'::jsonb end
    || case when coalesce(p.own->>'bio', '') = '' and coalesce(p.card_friends->>'b', '') <> '' then jsonb_build_object('bio', p.card_friends->>'b') else '{}'::jsonb end
    || case when coalesce(p.own->>'home', '') = '' and coalesce(p.card_friends->>'hc', '') <> '' then jsonb_build_object('home', p.card_friends->>'hc') else '{}'::jsonb end
    || case when coalesce(p.own->'socials', '{}'::jsonb) = '{}'::jsonb and jsonb_typeof(p.card_friends->'s') = 'object' then jsonb_build_object('socials', p.card_friends->'s') else '{}'::jsonb end
    || case when coalesce(p.own->>'emoji', '') = '' and coalesce(p.card_friends->>'e', '') <> '' then jsonb_build_object('emoji', p.card_friends->>'e') else '{}'::jsonb end
    || jsonb_build_object('updated', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
  own_at = date_trunc('second', now())
where p.own is not null and p.handle is not null and coalesce(p.own->>'handle', '') = '';
