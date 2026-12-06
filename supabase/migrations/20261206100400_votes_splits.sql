-- Traveler Ai account service, part 4: activity voting and expense splitting for shared trips (2026-12-06).
--
-- Votes: everyone on a trip (owner, editors and viewers) votes on the plan's activities, one vote per travel profile per
-- activity: up (1), maybe (0) or down (-1), with an optional short note. Everyone on the trip sees the tally and who
-- voted; nobody else does.
--
-- Splits: who paid and how a cost is shared live on the item or journey itself (rec.paidBy, rec.split: [{who, share}],
-- each "who" a local profile id, "@handle" or a plain name for someone without an account), so they sync with the log.
-- Paying someone back is a record of its own, kind "settles" ({tripId, from, to, amount, currency, date}); editors may
-- add them to a shared trip. ta_trip_balances works out who owes whom from all of it.

alter table public.ta_records drop constraint ta_records_kind_check;
alter table public.ta_records add constraint ta_records_kind_check check (kind in ('trips', 'legs', 'items', 'reminders', 'checks', 'wishes', 'settings', 'settles'));
alter policy "records: add own, or to a trip I edit" on public.ta_records with check (
  owner = (select auth.uid())
  or (kind in ('legs', 'items', 'checks', 'reminders', 'settles') and trip_id is not null and private.trip_edit(owner, profile_id, trip_id)));
alter policy "records: change own, or in a trip I edit" on public.ta_records
  using (owner = (select auth.uid()) or (kind in ('legs', 'items', 'checks', 'reminders', 'settles') and trip_id is not null and private.trip_edit(owner, profile_id, trip_id)))
  with check (owner = (select auth.uid()) or (kind in ('legs', 'items', 'checks', 'reminders', 'settles') and trip_id is not null and private.trip_edit(owner, profile_id, trip_id)));

create table public.ta_votes (
  owner      uuid not null,
  profile_id text not null,
  trip_id    text not null,
  item_id    text not null check (item_id ~ '^[A-Za-z0-9_-]{1,40}$'),
  voter      uuid not null references public.ta_travel_profiles (uid) on delete cascade,
  vote       smallint not null check (vote in (-1, 0, 1)),
  note       text not null default '' check (length(note) <= 140),
  updated    timestamptz not null default now(),
  archived   timestamptz,                 -- a vote taken back is kept, stamped
  primary key (owner, profile_id, trip_id, item_id, voter),
  foreign key (owner, profile_id) references public.ta_travel_profiles (owner, local_id) on delete cascade on update cascade
);
create index ta_votes_trip on public.ta_votes (owner, profile_id, trip_id);
alter table public.ta_votes enable row level security;
revoke all on public.ta_votes from anon, authenticated;
create policy "votes: everyone on the trip sees them" on public.ta_votes for select to authenticated
  using (private.trip_role(owner, profile_id, trip_id) is not null);
create policy "votes: vote as one of my profiles on a trip I am on" on public.ta_votes for insert to authenticated
  with check (voter in (select private.mine()) and private.trip_role(owner, profile_id, trip_id) is not null);
create policy "votes: change my vote" on public.ta_votes for update to authenticated
  using (voter in (select private.mine())) with check (voter in (select private.mine()) and private.trip_role(owner, profile_id, trip_id) is not null);
grant select, insert on public.ta_votes to authenticated;
grant update (vote, note, updated, archived) on public.ta_votes to authenticated;
create trigger ta_votes_never_delete before delete on public.ta_votes for each row execute function private.never_delete();
create trigger ta_votes_touch before update on public.ta_votes for each row execute function private.touch();

-- vote on an activity of a trip (p_owner null: my own trip); p_vote null takes the vote back
create or replace function public.ta_vote(p_profile text, p_trip text, p_item text, p_vote int, p_note text default '', p_as text default 'me', p_owner uuid default null)
returns void language plpgsql security invoker set search_path = '' as $$
declare v uuid := (select uid from public.ta_travel_profiles where owner = auth.uid() and local_id = coalesce(p_as, 'me'));
begin
  if v is null then v := public.ta_profile_ensure(coalesce(p_as, 'me')); end if;
  if p_vote is null then
    update public.ta_votes set archived = now() where owner = coalesce(p_owner, auth.uid()) and profile_id = p_profile and trip_id = p_trip and item_id = p_item and voter = v and archived is null;
  else
    insert into public.ta_votes (owner, profile_id, trip_id, item_id, voter, vote, note) values (coalesce(p_owner, auth.uid()), p_profile, p_trip, p_item, v, p_vote, left(coalesce(p_note, ''), 140))
    on conflict (owner, profile_id, trip_id, item_id, voter) do update set vote = excluded.vote, note = excluded.note, archived = null;
  end if;
end $$;

-- the tally for a trip: per activity, ups, maybes, downs, a score, my own vote and who voted what (handle or name)
create or replace function public.ta_trip_votes(p_profile text, p_trip text, p_owner uuid default null)
returns table (item_id text, up int, maybe int, down int, score int, mine int, voters jsonb)
language sql stable security definer set search_path = '' as $$
  select v.item_id, count(*) filter (where v.vote = 1)::int, count(*) filter (where v.vote = 0)::int, count(*) filter (where v.vote = -1)::int, sum(v.vote)::int,
         max(v.vote) filter (where v.voter in (select private.mine()))::int,
         jsonb_agg(jsonb_build_object('who', coalesce('@' || p.handle::text, nullif(p.name, ''), 'A traveller'), 'vote', v.vote, 'note', v.note) order by v.updated)
  from public.ta_votes v left join public.ta_travel_profiles p on p.uid = v.voter
  where v.owner = coalesce(p_owner, auth.uid()) and v.profile_id = p_profile and v.trip_id = p_trip
    and v.archived is null and private.trip_role(v.owner, v.profile_id, v.trip_id) is not null      -- only people on the trip
  group by v.item_id order by 5 desc, 2 desc;
$$;

-- who owes whom on a trip, from paidBy / split on its items and journeys and its settles. A cost with no split is shared
-- by its payer alone (nothing owed). Amounts per currency, never converted here. Returns net per person: positive is
-- owed money, negative owes.
create or replace function public.ta_trip_balances(p_profile text, p_trip text, p_owner uuid default null)
returns table (who text, currency text, paid numeric, share numeric, net numeric)
language sql stable security invoker set search_path = '' as $$
  with r as (select rec, kind from public.ta_records where owner = coalesce(p_owner, auth.uid()) and profile_id = p_profile and trip_id = p_trip and not deleted and kind in ('items', 'legs', 'settles')),
  cost as (select rec, upper(coalesce(nullif(rec ->> 'currency', ''), 'USD')) as cur, case when rec ->> 'cost' ~ '^-?[0-9]+(\.[0-9]+)?$' then (rec ->> 'cost')::numeric end as amt
           from r where kind in ('items', 'legs') and coalesce(rec ->> 'paidBy', '') <> '' and jsonb_typeof(rec -> 'split') = 'array'),
  sh as (select c.cur, s ->> 'who' as who, case when s ->> 'share' ~ '^[0-9]+(\.[0-9]+)?$' then (s ->> 'share')::numeric else 1 end as w, c.amt, c.rec ->> 'paidBy' as payer, c.rec
         from cost c, jsonb_array_elements(c.rec -> 'split') s where c.amt is not null),
  tot as (select rec, sum(w) as tw from sh group by rec),
  lines as (select sh.payer as who, sh.cur, (sh.amt * sh.w / nullif(tot.tw, 0)) as paid, 0::numeric as share from sh join tot on tot.rec = sh.rec
            union all select sh.who, sh.cur, 0, (sh.amt * sh.w / nullif(tot.tw, 0)) from sh join tot on tot.rec = sh.rec
            union all select rec ->> 'from', upper(coalesce(nullif(rec ->> 'currency', ''), 'USD')), (rec ->> 'amount')::numeric, 0 from r where kind = 'settles' and rec ->> 'amount' ~ '^[0-9]+(\.[0-9]+)?$'
            union all select rec ->> 'to', upper(coalesce(nullif(rec ->> 'currency', ''), 'USD')), 0, (rec ->> 'amount')::numeric from r where kind = 'settles' and rec ->> 'amount' ~ '^[0-9]+(\.[0-9]+)?$')
  select who, cur, round(sum(paid), 2), round(sum(share), 2), round(sum(paid) - sum(share), 2) from lines where who is not null and who <> '' group by who, cur order by cur, 5 desc;
$$;

revoke all on function public.ta_vote(text, text, text, int, text, text, uuid), public.ta_trip_votes(text, text, uuid), public.ta_trip_balances(text, text, uuid) from public, anon;
grant execute on function public.ta_vote(text, text, text, int, text, text, uuid), public.ta_trip_votes(text, text, uuid), public.ta_trip_balances(text, text, uuid) to authenticated;
grant execute on function private.touch() to authenticated;
revoke delete, truncate on public.ta_votes from anon, authenticated;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then alter publication supabase_realtime add table public.ta_votes; end if;
end $$;
