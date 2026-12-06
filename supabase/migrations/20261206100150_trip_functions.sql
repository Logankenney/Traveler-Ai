-- Traveler Ai account service, part 2b: sync, sharing, assignments, community trips, invites, access report, my data.

-- ---- sync --------------------------------------------------------------------------------------------------------
-- push records of one of my profiles (or of a trip shared with me as editor: p_owner and p_profile name the trip's
-- owner and profile). rows: [{kind, id, rec, deleted}]. Returns how many were taken, kept (an older copy) or refused.
create or replace function public.ta_sync_push(p_profile text, rows jsonb, p_owner uuid default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare r jsonb; o uuid := coalesce(p_owner, auth.uid()); taken int := 0; kept int := 0; refused jsonb := '[]'::jsonb; n int;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 500 then raise exception 'Send up to 500 records at a time'; end if;
  if o = auth.uid() then perform public.ta_profile_ensure(p_profile); end if;
  for r in select * from jsonb_array_elements(rows) loop
    begin
      insert into public.ta_records as t (owner, profile_id, kind, id, rec, deleted)
      values (o, p_profile, r ->> 'kind', r ->> 'id', r -> 'rec', coalesce((r ->> 'deleted')::boolean, false))
      on conflict (owner, profile_id, kind, id) do update set deleted = excluded.deleted, updated = excluded.updated,
        rec = case when excluded.deleted then t.rec || jsonb_build_object('updated', excluded.rec -> 'updated') else excluded.rec end;   -- a removal keeps the last content
      get diagnostics n = row_count; if n > 0 then taken := taken + 1; else kept := kept + 1; end if;
    exception when others then
      refused := refused || jsonb_build_object('kind', r ->> 'kind', 'id', r ->> 'id', 'why', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('taken', taken, 'kept', kept, 'refused', refused, 'at', now());
end $$;

-- pull every record I may see that changed after p_since (mine, shared trips, assigned to me)
create or replace function public.ta_sync_pull(p_since timestamptz default '-infinity', p_profile text default null)
returns table (owner uuid, profile_id text, kind text, id text, rec jsonb, deleted boolean, updated timestamptz, server_at timestamptz, mine boolean, role text)
language sql stable security invoker set search_path = '' as $$
  select r.owner, r.profile_id, r.kind, r.id, r.rec, r.deleted, r.updated, r.server_at, r.owner = auth.uid(),
         case when r.owner = auth.uid() then 'owner' when r.trip_id is not null then private.trip_role(r.owner, r.profile_id, r.trip_id) else 'assigned' end
  from public.ta_records r
  where r.server_at > p_since and (p_profile is null or r.owner <> auth.uid() or r.profile_id = p_profile)
  order by r.server_at limit 5000;
$$;

-- make one of my travel profiles if it is not there yet (name, emoji and home city from the device)
create or replace function public.ta_profile_ensure(p_profile text, p_name text default null, p_emoji text default null, p_home text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := private.my_profile(p_profile);
begin
  update public.ta_travel_profiles set name = coalesce(left(p_name, 60), name), emoji = coalesce(left(p_emoji, 16), emoji), home_city = coalesce(left(p_home, 80), home_city)
  where uid = u and (p_name is not null or p_emoji is not null or p_home is not null);
  return u;
end $$;

-- ---- sharing and assignments by handle ---------------------------------------------------------------------------
create or replace function public.ta_trip_share(p_profile text, p_trip text, h text, p_role text default 'viewer') returns void language plpgsql security invoker set search_path = '' as $$
declare them uuid := private.by_handle(h);
begin
  if them is null then raise exception 'No traveller has that handle'; end if;
  insert into public.ta_trip_members (owner, profile_id, trip_id, member, role) values (auth.uid(), p_profile, p_trip, them, coalesce(p_role, 'viewer'))
  on conflict (owner, profile_id, trip_id, member) do update set role = excluded.role, archived = null;
end $$;
-- stop sharing a trip with a handle, or leave a trip shared with me: the membership is archived, never deleted
create or replace function public.ta_trip_unshare(p_profile text, p_trip text, h text) returns void language sql security invoker set search_path = '' as $$
  update public.ta_trip_members set archived = now() where owner = auth.uid() and profile_id = p_profile and trip_id = p_trip and member = private.by_handle(h) and archived is null;
$$;
create or replace function public.ta_trip_leave(p_owner uuid, p_profile text, p_trip text) returns void language sql security definer set search_path = '' as $$
  update public.ta_trip_members set archived = now() where owner = p_owner and profile_id = p_profile and trip_id = p_trip and member in (select private.mine()) and archived is null;
$$;

-- assign a record to a profile: one of mine by local id ("kid-1") or anyone allowed by handle ("@sam")
create or replace function public.ta_assign(p_profile text, p_kind text, p_id text, who text, p_role text default 'traveler', p_on boolean default true)
returns void language plpgsql security invoker set search_path = '' as $$
declare a uuid := case when left(who, 1) = '@' then private.by_handle(substr(who, 2)) else (select uid from public.ta_travel_profiles where owner = auth.uid() and local_id = who) end;
begin
  if a is null then raise exception 'No such profile'; end if;
  if p_on then
    insert into public.ta_assignments (owner, profile_id, kind, record_id, assignee, role) values (auth.uid(), p_profile, p_kind, p_id, a, coalesce(p_role, 'traveler'))
    on conflict (owner, profile_id, kind, record_id, assignee, role) do update set archived = null;
  else
    update public.ta_assignments set archived = now() where owner = auth.uid() and profile_id = p_profile and kind = p_kind and record_id = p_id and assignee = a and (p_role is null or role = p_role) and archived is null;
  end if;
end $$;

-- everything assigned to my profiles or shared with them, with the handle of the profile it came from
create or replace function public.ta_shared_with_me(p_profile text default null)
returns table (as_profile text, how text, role text, from_handle text, from_name text, kind text, id text, trip_id text, rec jsonb, updated timestamptz)
language sql stable security definer set search_path = '' as $$
  select me.local_id, 'assigned', a.role, src.handle::text, src.name, r.kind, r.id, r.trip_id, r.rec, r.updated
  from public.ta_assignments a join public.ta_travel_profiles me on me.uid = a.assignee and me.owner = auth.uid()
  join public.ta_records r on r.owner = a.owner and r.profile_id = a.profile_id and r.kind = a.kind and r.id = a.record_id and not r.deleted
  join public.ta_travel_profiles src on src.owner = a.owner and src.local_id = a.profile_id
  where a.archived is null and (p_profile is null or me.local_id = p_profile)
  union all
  select me.local_id, 'member', m.role, src.handle::text, src.name, r.kind, r.id, r.trip_id, r.rec, r.updated
  from public.ta_trip_members m join public.ta_travel_profiles me on me.uid = m.member and me.owner = auth.uid()
  join public.ta_records r on r.owner = m.owner and r.profile_id = m.profile_id and r.trip_id = m.trip_id and not r.deleted
  join public.ta_travel_profiles src on src.owner = m.owner and src.local_id = m.profile_id
  where m.archived is null and (p_profile is null or me.local_id = p_profile);
$$;

-- ---- community view of a traveller's trips, by their privacy levels ------------------------------------------------
-- Past trips (ended) when the profile's "trips" level lets the caller see them; upcoming trips when "upcoming" does,
-- and then only the destination and the month. A trip marked visibility "private" never shows; "friends" or "public"
-- on a trip can only narrow, never widen, the profile's level. No costs, references, notes or exact dates.
create or replace function public.ta_traveler_trips(h text) returns table (id text, name text, destination text, month text, upcoming boolean)
language sql stable security definer set search_path = '' as $$
  with p as (select uid, owner, local_id from public.ta_travel_profiles where handle = lower(h)::extensions.citext and private.listed(uid))
  select r.id,
         case when coalesce(nullif(r.rec ->> 'end', ''), nullif(r.rec ->> 'start', '')) < to_char(now(), 'YYYY-MM-DD') then left(r.rec ->> 'name', 80) else null end,
         left(r.rec ->> 'destination', 80), left(coalesce(nullif(r.rec ->> 'start', ''), r.rec ->> 'end'), 7),
         not (coalesce(nullif(r.rec ->> 'end', ''), nullif(r.rec ->> 'start', '')) < to_char(now(), 'YYYY-MM-DD'))
  from p join public.ta_records r on r.owner = p.owner and r.profile_id = p.local_id and r.kind = 'trips' and not r.deleted
  where coalesce(nullif(r.rec ->> 'start', ''), nullif(r.rec ->> 'end', '')) is not null
    and coalesce(r.rec ->> 'visibility', 'inherit') <> 'private'
    and (coalesce(r.rec ->> 'visibility', 'inherit') <> 'friends' or private.sees_friend(p.uid))
    and case when coalesce(nullif(r.rec ->> 'end', ''), nullif(r.rec ->> 'start', '')) < to_char(now(), 'YYYY-MM-DD')
             then private.may_see(p.uid, 'trips') else private.may_see(p.uid, 'upcoming') end
  order by 4 desc limit 200;
$$;

-- ---- invites -----------------------------------------------------------------------------------------------------
-- made by the trip-invite function with the sender's own sign-in; returns the one-time token for the email link
create or replace function public.ta_invite_create(p_profile text, p_trip text, p_email text, p_role text default 'viewer')
returns table (invite_id uuid, token text) language plpgsql security definer set search_path = '' as $$
declare t text := encode(extensions.gen_random_bytes(24), 'hex'); n int; i uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if not exists (select 1 from public.ta_records where owner = auth.uid() and profile_id = p_profile and kind = 'trips' and id = p_trip and not deleted) then
    raise exception 'Save the trip to your account first'; end if;
  select count(*) into n from public.ta_trip_invites where owner = auth.uid() and created > now() - interval '1 day';
  if n >= 20 then raise exception 'Up to 20 invites a day'; end if;
  insert into public.ta_trip_invites (owner, profile_id, trip_id, email, role, token_hash)
  values (auth.uid(), p_profile, p_trip, lower(p_email)::extensions.citext, coalesce(p_role, 'viewer'), extensions.digest(t, 'sha256')) returning id into i;
  return query select i, t;
end $$;
-- the email was sent (the function marks it)
create or replace function public.ta_invite_sent(p_id uuid) returns void language sql security definer set search_path = '' as $$
  update public.ta_trip_invites set sent = now() where id = p_id and owner = auth.uid();
$$;
-- what an invite link shows before signing in: the trip's name, destination and month, and who sent it
create or replace function public.ta_invite_peek(token text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('trip', left(r.rec ->> 'name', 80), 'destination', left(r.rec ->> 'destination', 80), 'month', left(r.rec ->> 'start', 7),
    'from', coalesce(nullif(p.name, ''), p.handle::text, 'A traveller'), 'handle', p.handle::text, 'role', i.role, 'status', case when i.expires < now() then 'expired' else i.status end)
  from public.ta_trip_invites i
  join public.ta_records r on r.owner = i.owner and r.profile_id = i.profile_id and r.kind = 'trips' and r.id = i.trip_id
  join public.ta_travel_profiles p on p.owner = i.owner and p.local_id = i.profile_id
  where i.token_hash = extensions.digest(token, 'sha256');
$$;
-- accept: the chosen profile joins the trip, and the two profiles become friends when both have handles
create or replace function public.ta_invite_accept(token text, p_profile text default 'me') returns jsonb language plpgsql security definer set search_path = '' as $$
declare i public.ta_trip_invites; me uuid := private.my_profile(p_profile); them uuid;
begin
  select * into i from public.ta_trip_invites where token_hash = extensions.digest(token, 'sha256') for update;
  if i.id is null then raise exception 'This invite link is not valid'; end if;
  if i.status = 'revoked' or i.expires < now() then raise exception 'This invite has expired; ask for a new one'; end if;
  if i.status = 'accepted' and i.accepted_by is distinct from me then raise exception 'This invite was already used'; end if;
  if i.owner = auth.uid() then raise exception 'That is your own trip'; end if;
  insert into public.ta_trip_members (owner, profile_id, trip_id, member, role, added_by) values (i.owner, i.profile_id, i.trip_id, me, i.role, auth.uid())
  on conflict (owner, profile_id, trip_id, member) do update set role = excluded.role, archived = null;
  update public.ta_trip_invites set status = 'accepted', accepted_by = me where id = i.id;
  select uid into them from public.ta_travel_profiles where owner = i.owner and local_id = i.profile_id;
  update public.ta_friendships set status = 'accepted', accepted = now(), ended = null where (requester = them and addressee = me) or (requester = me and addressee = them);
  if not found then insert into public.ta_friendships (requester, addressee, status, accepted) values (them, me, 'accepted', now()); end if;
  return jsonb_build_object('owner', i.owner, 'profile', i.profile_id, 'trip', i.trip_id, 'role', i.role);
end $$;

-- ---- the owner's access report -------------------------------------------------------------------------------------
create or replace function public.ta_access_report(days int default 30)
returns table (day date, email text, event text, page text, detail text, n bigint, last timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ta_is_admin() then raise exception 'Only the owner sees the access report' using errcode = '42501'; end if;
  return query select a.at::date, u.email::text, a.event, a.page, a.detail, count(*), max(a.at)
    from public.ta_access a join auth.users u on u.id = a.user_id
    where a.at > now() - make_interval(days => least(greatest(coalesce(days, 30), 1), 366))
    group by 1, 2, 3, 4, 5 order by 1 desc, 6 desc;
end $$;

-- ---- my data: a full copy, and archiving the account -----------------------------------------------------------------
create or replace function public.ta_export_me() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('exported', now(),
    'profiles', (select coalesce(jsonb_agg(to_jsonb(p) - 'owner'), '[]') from public.ta_travel_profiles p where p.owner = auth.uid()),
    'records', (select coalesce(jsonb_agg(jsonb_build_object('profile', r.profile_id, 'kind', r.kind, 'id', r.id, 'rec', r.rec, 'deleted', r.deleted)), '[]') from public.ta_records r where r.owner = auth.uid()),
    'members', (select coalesce(jsonb_agg(to_jsonb(m) - 'owner'), '[]') from public.ta_trip_members m where m.owner = auth.uid()),
    'assignments', (select coalesce(jsonb_agg(to_jsonb(a) - 'owner'), '[]') from public.ta_assignments a where a.owner = auth.uid()),
    'friends', (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from public.ta_my_friends(null) f));
$$;
-- archive my account (Logan 2026-12-06: no account deletes, archive instead): hidden from everyone at once, nothing
-- erased; signing in again offers to restore it
create or replace function public.ta_archive_me(confirm text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if confirm is distinct from 'archive my account' then raise exception 'Type "archive my account" to confirm'; end if;
  insert into public.ta_accounts (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  update public.ta_accounts set archived = now() where user_id = auth.uid() and archived is null;
end $$;
create or replace function public.ta_restore_me() returns void language sql security definer set search_path = '' as $$
  update public.ta_accounts set archived = null where user_id = auth.uid();
$$;
create or replace function public.ta_me() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('member_key', a.member_key, 'first_name', a.first_name, 'last_name', a.last_name, 'joined', a.joined, 'archived', a.archived)
  from public.ta_accounts a where a.user_id = auth.uid();
$$;

-- ---- realtime: a shared trip updates live on every member's screen (rules above still apply) -----------------------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.ta_records, public.ta_trip_members;
  end if;
end $$;

-- ---- grants ------------------------------------------------------------------------------------------------------
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.mine(), private.sees_friend(uuid), private.may_see(uuid, text), private.trip_role(uuid, text, text),
  private.trip_edit(uuid, text, text), private.assigned(uuid, text, text, text), private.by_handle(text), private.listed(uuid),
  private.forbidden(jsonb), private.luhn(text), private.vis_ok(jsonb), private.touch() to authenticated;
revoke all on function public.ta_sync_push(text, jsonb, uuid), public.ta_sync_pull(timestamptz, text), public.ta_profile_ensure(text, text, text, text),
  public.ta_trip_share(text, text, text, text), public.ta_assign(text, text, text, text, text, boolean), public.ta_shared_with_me(text),
  public.ta_traveler_trips(text), public.ta_invite_create(text, text, text, text),
  public.ta_invite_sent(uuid), public.ta_invite_peek(text), public.ta_invite_accept(text, text), public.ta_access_report(int),
  public.ta_export_me(), public.ta_archive_me(text), public.ta_restore_me(), public.ta_me(),
  public.ta_trip_unshare(text, text, text), public.ta_trip_leave(uuid, text, text) from public, anon;
grant execute on function public.ta_sync_push(text, jsonb, uuid), public.ta_sync_pull(timestamptz, text), public.ta_profile_ensure(text, text, text, text),
  public.ta_trip_share(text, text, text, text), public.ta_assign(text, text, text, text, text, boolean), public.ta_shared_with_me(text),
  public.ta_traveler_trips(text), public.ta_invite_create(text, text, text, text),
  public.ta_invite_sent(uuid), public.ta_invite_peek(text), public.ta_invite_accept(text, text), public.ta_access_report(int),
  public.ta_export_me(), public.ta_archive_me(text), public.ta_restore_me(), public.ta_me(),
  public.ta_trip_unshare(text, text, text), public.ta_trip_leave(uuid, text, text) to authenticated;
grant execute on function public.ta_traveler_trips(text), public.ta_invite_peek(text) to anon;
