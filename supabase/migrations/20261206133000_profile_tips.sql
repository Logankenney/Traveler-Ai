-- Rova's trip tip for a travel profile (Logan 2026-12-06 13:20Z: only the finished tip text leaves the private store).
--
-- One row per tip: one sentence and up to three place names, written by the private recommender with the service key
-- through ta_tip_put(). Nothing else about the traveller is kept here: no travel style, budget, companions or meta.
-- The traveller reads their own profiles' tips and marks what they did with one (shown, opened, planned, dismissed),
-- which is read back for learning. A newer tip stamps the older one `replaced`; nothing is ever deleted.

create table public.ta_profile_tips (
  id         bigint generated always as identity primary key,
  profile    uuid not null references public.ta_travel_profiles (uid),
  tip        text not null check (length(tip) between 1 and 240),
  places     text[] not null default '{}' check (cardinality(places) <= 3 and length(array_to_string(places, '|')) <= 300),
  signal     text not null default '' check (signal ~ '^[a-z_]{0,30}$'),
  model      text not null default '' check (length(model) <= 40),
  made       timestamptz not null default now(),
  replaced   timestamptz,
  shown      timestamptz,
  opened     timestamptz,
  planned    timestamptz,
  dismissed  timestamptz
);
create index ta_profile_tips_profile on public.ta_profile_tips (profile, made desc);
comment on table public.ta_profile_tips is 'Rova''s trip tip per travel profile: one sentence and up to three places, nothing else.';

alter table public.ta_profile_tips enable row level security;
revoke all on public.ta_profile_tips from anon, authenticated;
create policy "tips: my profiles" on public.ta_profile_tips for select to authenticated using (profile in (select private.mine()));
create policy "tips: mark mine" on public.ta_profile_tips for update to authenticated using (profile in (select private.mine())) with check (profile in (select private.mine()));
grant select on public.ta_profile_tips to authenticated;
grant update (shown, opened, planned, dismissed) on public.ta_profile_tips to authenticated;
create trigger ta_profile_tips_never_delete before delete on public.ta_profile_tips for each row execute function private.never_delete();

-- no card numbers and no carbon in a tip either
create or replace function private.tips_guard() returns trigger language plpgsql set search_path = '' as $$
declare bad text := private.forbidden(jsonb_build_object('tip', new.tip, 'places', array_to_string(new.places, ' ')));
begin
  if bad is not null then raise exception 'Not stored: %', bad using errcode = '22023'; end if;
  if tg_op = 'UPDATE' and (new.profile, new.tip, new.places, new.signal, new.model, new.made) is distinct from (old.profile, old.tip, old.places, old.signal, old.model, old.made) then
    raise exception 'A tip keeps its text';
  end if;
  return new;
end $$;
create trigger ta_profile_tips_guard before insert or update on public.ta_profile_tips for each row execute function private.tips_guard();

-- the recommender's one write: a new tip for a profile, the older one marked replaced (service role only)
create or replace function public.ta_tip_put(profile uuid, tip text, places text[] default '{}', signal text default '', model text default '')
returns bigint language plpgsql security definer set search_path = '' as $$
declare new_id bigint;
begin
  update public.ta_profile_tips t set replaced = now() where t.profile = ta_tip_put.profile and t.replaced is null;
  insert into public.ta_profile_tips (profile, tip, places, signal, model) values (ta_tip_put.profile, ta_tip_put.tip, coalesce(ta_tip_put.places, '{}'), coalesce(ta_tip_put.signal, ''), coalesce(ta_tip_put.model, ''))
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.ta_tip_put(uuid, text, text[], text, text) from public, anon, authenticated;
grant execute on function public.ta_tip_put(uuid, text, text[], text, text) to service_role;

-- the site's read: the newest tip of one of my profiles
create or replace function public.ta_my_tip(p_profile text default 'me') returns table (id bigint, tip text, places text[], made timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.id, t.tip, t.places, t.made from public.ta_profile_tips t
  join public.ta_travel_profiles p on p.uid = t.profile
  where p.owner = auth.uid() and p.local_id = coalesce(p_profile, 'me') and t.replaced is null and t.dismissed is null
  order by t.made desc limit 1;
$$;
revoke all on function public.ta_my_tip(text) from public, anon;
grant execute on function public.ta_my_tip(text) to authenticated;
revoke all on function private.tips_guard() from public, anon, authenticated;
