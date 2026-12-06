-- Traveler Ai account service, part 2: trip storage, sharing, assignments, invites and sync (2026-12-06).
--
-- The travel log is a set of flat records (trips, legs, items, reminders, checks, wishes, settings), each with a text id
-- made on the device and the credit fields by, byName, created and updated. One table keeps them all, keyed by account,
-- travel profile, kind and id, with the record itself in `rec` and typed columns worked out from it, so the site's log
-- round-trips exactly and new fields need no migration. A view per kind gives typed tables for reports.
--
-- Who may see a record: its owner; members of its trip (viewer or editor, added by the owner or by an accepted invite);
-- and profiles it is assigned to (who travels on a journey, who paid an item, who organises a trip). Editors may add and
-- change journeys, items, checks and reminders of a shared trip. Community reads (another traveller's past and upcoming
-- trips) go through ta_traveler_trips, which applies the profile's privacy levels in the database.
--
-- Sync is last-write-wins on the record's own `updated`, with `server_at` (set here, never by the device) as the pull
-- cursor. Deletes are kept as tombstones so every device learns of them.

-- ---- records ---------------------------------------------------------------------------------------------------
create table public.ta_records (
  owner      uuid not null default auth.uid(),
  profile_id text not null,
  kind       text not null check (kind in ('trips', 'legs', 'items', 'reminders', 'checks', 'wishes', 'settings')),
  id         text not null check (id ~ '^[A-Za-z0-9_-]{1,40}$'),
  rec        jsonb not null check (jsonb_typeof(rec) = 'object' and pg_column_size(rec) < 16384),
  deleted    boolean not null default false,
  updated    timestamptz not null default now(),          -- the record's own edit time (from rec.updated), for last-write-wins
  server_at  timestamptz not null default now(),          -- when this server last took a change: the pull cursor
  trip_id    text generated always as (case when kind = 'trips' then id else nullif(rec ->> 'tripId', '') end) stored,
  by_profile text generated always as (rec ->> 'by') stored,
  primary key (owner, profile_id, kind, id),
  foreign key (owner, profile_id) references public.ta_travel_profiles (owner, local_id) on delete cascade on update cascade
);
create index ta_records_trip on public.ta_records (owner, profile_id, trip_id) where trip_id is not null;
create index ta_records_pull on public.ta_records (owner, server_at);
comment on table public.ta_records is 'The travel log: one row per trip, journey (leg), item, reminder, check, wish or setting of a travel profile.';

-- ---- trip members and assignments --------------------------------------------------------------------------------
create table public.ta_trip_members (
  owner      uuid not null,
  profile_id text not null,
  trip_id    text not null,
  member     uuid not null references public.ta_travel_profiles (uid) on delete cascade,
  role       text not null default 'viewer' check (role in ('viewer', 'editor')),
  added_by   uuid not null default auth.uid(),
  added      timestamptz not null default now(),
  primary key (owner, profile_id, trip_id, member),
  foreign key (owner, profile_id) references public.ta_travel_profiles (owner, local_id) on delete cascade on update cascade
);
create index ta_trip_members_member on public.ta_trip_members (member);

create table public.ta_assignments (
  owner      uuid not null default auth.uid(),
  profile_id text not null,
  kind       text not null check (kind in ('trips', 'legs', 'items', 'reminders', 'checks', 'wishes')),
  record_id  text not null,
  assignee   uuid not null references public.ta_travel_profiles (uid) on delete cascade,
  role       text not null default 'traveler' check (role in ('traveler', 'organizer', 'payer', 'guest', 'driver', 'owner')),
  created    timestamptz not null default now(),
  primary key (owner, profile_id, kind, record_id, assignee, role),
  foreign key (owner, profile_id, kind, record_id) references public.ta_records (owner, profile_id, kind, id) on delete cascade on update cascade
);
create index ta_assignments_assignee on public.ta_assignments (assignee);
comment on table public.ta_assignments is 'Who a trip, journey or item is for: travellers on it, who organised it, who paid. An assignee may read it.';

-- ---- invites (sent by the trip-invite function through Resend) ---------------------------------------------------
create table public.ta_trip_invites (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid not null default auth.uid(),
  profile_id  text not null,
  trip_id     text not null,
  email       extensions.citext not null check (email ~ '^[^@\s]{1,64}@[^@\s]{1,190}\.[a-z]{2,24}$'),
  role        text not null default 'viewer' check (role in ('viewer', 'editor')),
  token_hash  bytea not null unique,                       -- sha256 of the link's token; the token itself is never kept
  status      text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  created     timestamptz not null default now(),
  expires     timestamptz not null default now() + interval '30 days',
  sent        timestamptz,
  accepted_by uuid references public.ta_travel_profiles (uid) on delete set null,
  foreign key (owner, profile_id) references public.ta_travel_profiles (owner, local_id) on delete cascade on update cascade
);
create index ta_trip_invites_trip on public.ta_trip_invites (owner, profile_id, trip_id);

-- ---- the access log (account.js: page and feature names only, never a trip or a place) -----------------------------
create table public.ta_access (
  id       bigint generated always as identity primary key,
  user_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  profile  text not null default 'me' check (profile ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  event    text not null check (event ~ '^[a-z_]{2,24}$'),
  page     text not null default 'top' check (page ~ '^[a-z-]{1,20}$'),
  detail   text not null default '' check (length(detail) <= 40),
  at       timestamptz not null default now() check (at > now() - interval '2 days' and at < now() + interval '1 hour')
);
create index ta_access_at on public.ta_access (at);
create index ta_access_user on public.ta_access (user_id);

-- ---- guards ------------------------------------------------------------------------------------------------------
-- No passport, ID or payment card numbers, and no carbon figures, ever: a record whose keys name one, or whose text
-- holds a number that passes the payment-card check (Luhn, 13 to 19 digits), is refused.
create or replace function private.luhn(d text) returns boolean language plpgsql immutable set search_path = '' as $$
declare s int := 0; x int; alt boolean := false;
begin
  for i in reverse length(d)..1 loop
    x := substr(d, i, 1)::int; if alt then x := x * 2; if x > 9 then x := x - 9; end if; end if; s := s + x; alt := not alt;
  end loop;
  return s % 10 = 0;
end $$;
create or replace function private.forbidden(r jsonb) returns text language plpgsql immutable set search_path = '' as $$
declare k text; v text; m text[];
begin
  for k, v in select key, value from jsonb_each_text(r) loop
    if k ~* '(passport|national.?id|id.?number|idno|ssn|social.?security|card.?number|cardno|pan$|cvv|cvc|iban|account.?number|co2|carbon|emission)' then return 'field ' || k; end if;
    if v is not null and length(v) >= 13 then
      for m in select regexp_matches(v, '(?<![0-9])(?:[0-9][ -]?){12,18}[0-9](?![0-9])', 'g') loop
        if private.luhn(regexp_replace(m[1], '[^0-9]', '', 'g')) then return 'a card number in ' || k; end if;
      end loop;
    end if;
  end loop;
  return null;
end $$;

create or replace function private.records_guard() returns trigger language plpgsql set search_path = '' as $$
declare bad text := private.forbidden(new.rec);
begin
  if bad is not null then raise exception 'Not stored: % (passport, ID and card numbers and carbon figures are never kept)', bad using errcode = '22023'; end if;
  if new.rec ? 'updated' and new.rec ->> 'updated' ~ '^\d{4}-\d\d-\d\dT' then new.updated := least((new.rec ->> 'updated')::timestamptz, now() + interval '5 minutes'); end if;
  if tg_op = 'UPDATE' then
    if new.owner <> old.owner or new.profile_id <> old.profile_id or new.kind <> old.kind or new.id <> old.id then raise exception 'A record keeps its place'; end if;
    if new.updated < old.updated then return null; end if;         -- an older copy never overwrites a newer one
  end if;
  new.server_at := clock_timestamp();
  return new;
end $$;
create trigger ta_records_guard before insert or update on public.ta_records for each row execute function private.records_guard();

-- ---- access rules ------------------------------------------------------------------------------------------------
-- the caller's role on a trip: owner, editor or viewer (or null)
create or replace function private.trip_role(o uuid, p text, t text) returns text language sql stable security definer set search_path = '' as $$
  select case when o = auth.uid() then 'owner' else
    (select case when bool_or(m.role = 'editor') then 'editor' when count(*) > 0 then 'viewer' end
     from public.ta_trip_members m join public.ta_travel_profiles me on me.uid = m.member and me.owner = auth.uid()
     where m.owner = o and m.profile_id = p and m.trip_id = t) end;
$$;
create or replace function private.trip_edit(o uuid, p text, t text) returns boolean language sql stable security definer set search_path = '' as $$
  select o = auth.uid() or exists (select 1 from public.ta_trip_members m join public.ta_travel_profiles me on me.uid = m.member and me.owner = auth.uid()
     where m.owner = o and m.profile_id = p and m.trip_id = t and m.role = 'editor');
$$;
create or replace function private.assigned(o uuid, p text, k text, i text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ta_assignments a join public.ta_travel_profiles me on me.uid = a.assignee and me.owner = auth.uid()
     where a.owner = o and a.profile_id = p and a.kind = k and a.record_id = i);
$$;

alter table public.ta_records enable row level security;
alter table public.ta_trip_members enable row level security;
alter table public.ta_assignments enable row level security;
alter table public.ta_trip_invites enable row level security;
alter table public.ta_access enable row level security;
revoke all on public.ta_records, public.ta_trip_members, public.ta_assignments, public.ta_trip_invites, public.ta_access from anon, authenticated;

create policy "records: read own, shared or assigned" on public.ta_records for select to authenticated using (
  owner = (select auth.uid())
  or (trip_id is not null and private.trip_role(owner, profile_id, trip_id) is not null)
  or private.assigned(owner, profile_id, kind, id));
create policy "records: add own, or to a trip I edit" on public.ta_records for insert to authenticated with check (
  owner = (select auth.uid())
  or (kind in ('legs', 'items', 'checks', 'reminders') and trip_id is not null and private.trip_edit(owner, profile_id, trip_id)));
create policy "records: change own, or in a trip I edit" on public.ta_records for update to authenticated
  using (owner = (select auth.uid()) or (kind in ('legs', 'items', 'checks', 'reminders') and trip_id is not null and private.trip_edit(owner, profile_id, trip_id)))
  with check (owner = (select auth.uid()) or (kind in ('legs', 'items', 'checks', 'reminders') and trip_id is not null and private.trip_edit(owner, profile_id, trip_id)));
create policy "records: remove own" on public.ta_records for delete to authenticated using (owner = (select auth.uid()));
grant select, insert, update, delete on public.ta_records to authenticated;

create policy "members: trip owner manages, members see their trips" on public.ta_trip_members for select to authenticated
  using (owner = (select auth.uid()) or member in (select private.mine()));
create policy "members: trip owner adds" on public.ta_trip_members for insert to authenticated with check (owner = (select auth.uid()));
create policy "members: trip owner changes" on public.ta_trip_members for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "members: owner removes, a member leaves" on public.ta_trip_members for delete to authenticated
  using (owner = (select auth.uid()) or member in (select private.mine()));
grant select, insert, delete on public.ta_trip_members to authenticated;
grant update (role) on public.ta_trip_members to authenticated;

create policy "assignments: owner manages, assignee sees" on public.ta_assignments for select to authenticated
  using (owner = (select auth.uid()) or assignee in (select private.mine()));
create policy "assignments: owner adds" on public.ta_assignments for insert to authenticated with check (owner = (select auth.uid()));
create policy "assignments: owner removes, assignee steps off" on public.ta_assignments for delete to authenticated
  using (owner = (select auth.uid()) or assignee in (select private.mine()));
grant select, insert, delete on public.ta_assignments to authenticated;

create policy "invites: the trip owner sees and revokes" on public.ta_trip_invites for select to authenticated using (owner = (select auth.uid()));
create policy "invites: the trip owner revokes" on public.ta_trip_invites for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
grant select (id, profile_id, trip_id, email, role, status, created, expires, sent, accepted_by) on public.ta_trip_invites to authenticated;
grant update (status) on public.ta_trip_invites to authenticated;

create policy "access: add my own rows" on public.ta_access for insert to authenticated with check (user_id = (select auth.uid()));
grant insert (profile, event, page, detail, at) on public.ta_access to authenticated;

-- a member or assignee is only ever a real profile, and the owner can only share a trip they have
create or replace function private.members_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.ta_records where owner = new.owner and profile_id = new.profile_id and kind = 'trips' and id = new.trip_id and not deleted) then
    raise exception 'No such trip'; end if;
  if exists (select 1 from public.ta_travel_profiles where uid = new.member and owner = new.owner) then raise exception 'Assign your own profiles instead of sharing with them'; end if;
  if (select count(*) from public.ta_trip_members where owner = new.owner and profile_id = new.profile_id and trip_id = new.trip_id) >= 50 then raise exception 'Up to 50 people per trip'; end if;
  return new;
end $$;
create trigger ta_trip_members_guard before insert on public.ta_trip_members for each row execute function private.members_guard();
-- an assignee is one of my own profiles or a friend of the profile that owns the record
create or replace function private.assign_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare me uuid := (select uid from public.ta_travel_profiles where owner = new.owner and local_id = new.profile_id);
begin
  if exists (select 1 from public.ta_travel_profiles where uid = new.assignee and owner = new.owner) then return new; end if;
  if exists (select 1 from public.ta_friendships where status = 'accepted' and ((requester = me and addressee = new.assignee) or (addressee = me and requester = new.assignee))) then return new; end if;
  if exists (select 1 from public.ta_records r join public.ta_trip_members m on m.owner = r.owner and m.profile_id = r.profile_id and m.trip_id = r.trip_id
             where r.owner = new.owner and r.profile_id = new.profile_id and r.kind = new.kind and r.id = new.record_id and m.member = new.assignee) then return new; end if;
  raise exception 'Assign your own profiles, friends of this profile, or people on the trip';
end $$;
create trigger ta_assignments_guard before insert on public.ta_assignments for each row execute function private.assign_guard();

-- ---- typed views of the log (security invoker: the rules above still apply) --------------------------------------
create view public.ta_trips with (security_invoker = true) as
  select owner, profile_id, id, rec ->> 'name' as name, rec ->> 'destination' as destination, nullif(rec ->> 'start', '') as starts, nullif(rec ->> 'end', '') as ends,
         rec ->> 'currency' as currency, coalesce(rec ->> 'visibility', 'inherit') as visibility, rec ->> 'by' as by, rec ->> 'byName' as by_name, updated, server_at
  from public.ta_records where kind = 'trips' and not deleted;
create view public.ta_legs with (security_invoker = true) as
  select owner, profile_id, id, trip_id, rec ->> 'mode' as mode, rec ->> 'from' as origin, rec ->> 'to' as destination, nullif(rec ->> 'depart', '') as depart,
         nullif(rec ->> 'arrive', '') as arrive, rec ->> 'carrier' as carrier, nullif(rec ->> 'distanceKm', '') as distance_km, nullif(rec ->> 'cost', '') as cost,
         rec ->> 'currency' as currency, rec ->> 'by' as by, rec ->> 'byName' as by_name, updated
  from public.ta_records where kind = 'legs' and not deleted;
create view public.ta_items with (security_invoker = true) as
  select owner, profile_id, id, trip_id, rec ->> 'category' as category, rec ->> 'sub' as sub, rec ->> 'name' as name, rec ->> 'place' as place,
         nullif(rec ->> 'date', '') as day, nullif(rec ->> 'endDate', '') as end_day, nullif(rec ->> 'cost', '') as cost, rec ->> 'currency' as currency,
         rec ->> 'costKind' as cost_kind, nullif(rec ->> 'rating', '') as rating, rec ->> 'by' as by, rec ->> 'byName' as by_name, updated
  from public.ta_records where kind = 'items' and not deleted;
revoke all on public.ta_trips, public.ta_legs, public.ta_items from anon, authenticated;
grant select on public.ta_trips, public.ta_legs, public.ta_items to authenticated;

