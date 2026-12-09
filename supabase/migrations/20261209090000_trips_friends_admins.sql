-- Traveler Ai account service: past and upcoming trips are for friends and admins only (2026-12-09).
--
-- Logan 2026-12-09 09:00Z: "Past trips and Up coming trips will not be publicly viewable, only by friends and admins".
-- The public card never carries trips (tr) or upcoming trips (up), whatever a browser sends, and the two sections can
-- no longer be set to public. Admins (public.ta_admins) see a traveller's friend card, as a friend does.

create or replace function private.sees_friend(p uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ta_travel_profiles where uid = p and owner = auth.uid())
      or exists (select 1 from public.ta_friendships f join public.ta_travel_profiles m on m.owner = auth.uid()
                 and ((f.requester = p and f.addressee = m.uid) or (f.addressee = p and f.requester = m.uid)) where f.status = 'accepted')
      or exists (select 1 from public.ta_admins where user_id = auth.uid());
$$;

create or replace function private.trips_not_public() returns trigger language plpgsql set search_path = '' as $$
begin
  new.card_public := coalesce(new.card_public, '{}'::jsonb) - 'tr' - 'up';
  if new.vis ->> 'trips' = 'public' then new.vis := jsonb_set(new.vis, '{trips}', '"friends"'); end if;
  if new.vis ->> 'upcoming' = 'public' then new.vis := jsonb_set(new.vis, '{upcoming}', '"friends"'); end if;
  return new;
end $$;
create trigger ta_travel_profiles_trips_not_public before insert or update on public.ta_travel_profiles
  for each row execute function private.trips_not_public();
revoke all on function private.trips_not_public() from public, anon, authenticated;

-- the cards already published
update public.ta_travel_profiles set card_public = card_public where card_public ? 'tr' or card_public ? 'up' or vis ->> 'trips' = 'public' or vis ->> 'upcoming' = 'public';
