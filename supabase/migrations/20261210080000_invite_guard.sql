-- Invite emails guard (2026-12-10, fault audit follow-up). Trip and friend invites go out from the shared sending domain,
-- so a free account must not be able to use them as a mail relay.
--  * one shared budget: at most 50 invite emails a day across every account (under the mail service's free 100 a day)
--  * an address gets at most 3 invite emails a day from all senders together
--  * one sender invites the same address to the same trip (or as a friend) at most once a week
--  * anyone who receives an invite can stop all further invite emails with the link in it (ta_invite_stop)
-- The edge functions now take the sender's name and the trip's name from the database (the *_peek functions), not from
-- what the browser sends, and strip web addresses from them. Nothing here deletes: the stop list only grows.

create table if not exists public.ta_email_optout (
  email extensions.citext primary key,
  at timestamptz not null default now(),
  via text not null default 'link'
);
alter table public.ta_email_optout enable row level security;          -- no policies: reached only through the functions below
revoke all on public.ta_email_optout from anon, authenticated;
drop trigger if exists ta_email_optout_never_delete on public.ta_email_optout;
create trigger ta_email_optout_never_delete before delete on public.ta_email_optout for each row execute function private.never_delete();

create or replace function private.invite_guard(p_email text, p_kind text, p_trip text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare e extensions.citext := lower(btrim(coalesce(p_email, '')))::extensions.citext; n int;
begin
  if exists (select 1 from public.ta_email_optout o where o.email = e) then
    raise exception 'That person has asked not to get invite emails. Share the trip with their handle instead.' using errcode = '42501'; end if;
  select (select count(*) from public.ta_trip_invites where created > now() - interval '1 day')
       + (select count(*) from public.ta_friend_invites where created > now() - interval '1 day') into n;
  if n >= 50 then raise exception 'Traveler Ai has sent all of today''s invite emails. Try again tomorrow, or share with a handle.' using errcode = '54000'; end if;
  select (select count(*) from public.ta_trip_invites where email = e and created > now() - interval '1 day')
       + (select count(*) from public.ta_friend_invites where email = e and created > now() - interval '1 day') into n;
  if n >= 3 then raise exception 'That address has had enough invites today. Try again tomorrow.' using errcode = '54000'; end if;
  if p_kind = 'trip' and exists (select 1 from public.ta_trip_invites where owner = auth.uid() and email = e and trip_id = p_trip and created > now() - interval '7 days') then
    raise exception 'You invited that address to this trip this week already.' using errcode = '54000'; end if;
  if p_kind = 'friend' and exists (select 1 from public.ta_friend_invites where owner = auth.uid() and email = e and created > now() - interval '7 days') then
    raise exception 'You invited that address this week already.' using errcode = '54000'; end if;
end $$;
revoke all on function private.invite_guard(text, text, text) from public, anon, authenticated;

create or replace function public.ta_invite_create(p_profile text, p_trip text, p_email text, p_role text default 'viewer')
returns table (invite_id uuid, token text) language plpgsql security definer set search_path to '' as $$
declare t text := encode(extensions.gen_random_bytes(24), 'hex'); n int; i uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if not exists (select 1 from public.ta_records where owner = auth.uid() and profile_id = p_profile and kind = 'trips' and id = p_trip and not deleted) then
    raise exception 'Save the trip to your account first'; end if;
  select count(*) into n from public.ta_trip_invites where owner = auth.uid() and created > now() - interval '1 day';
  if n >= 20 then raise exception 'Up to 20 invites a day'; end if;
  perform private.invite_guard(p_email, 'trip', p_trip);
  insert into public.ta_trip_invites (owner, profile_id, trip_id, email, role, token_hash)
  values (auth.uid(), p_profile, p_trip, lower(p_email)::extensions.citext, coalesce(p_role, 'viewer'), extensions.digest(t, 'sha256')) returning id into i;
  return query select i, t;
end $$;

create or replace function public.ta_friend_invite_create(p_profile text, p_email text)
returns table (invite_id uuid, token text) language plpgsql security definer set search_path to '' as $$
declare t text := encode(extensions.gen_random_bytes(24), 'hex'); n int; i uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  perform private.my_profile(p_profile);
  select count(*) into n from public.ta_friend_invites where owner = auth.uid() and created > now() - interval '1 day';
  if n >= 20 then raise exception 'Up to 20 friend invites a day'; end if;
  perform private.invite_guard(p_email, 'friend');
  insert into public.ta_friend_invites (owner, profile_id, email, token_hash)
  values (auth.uid(), coalesce(nullif(p_profile, ''), 'me'), lower(p_email)::extensions.citext, extensions.digest(t, 'sha256')) returning id into i;
  return query select i, t;
end $$;

-- The "Stop these emails" link in every invite. Needs only the link's token; answers true once the address is on the list.
create or replace function public.ta_invite_stop(token text)
returns boolean language plpgsql security definer set search_path to '' as $$
declare h bytea := extensions.digest(coalesce(token, ''), 'sha256'); e extensions.citext;
begin
  if token is null or token !~ '^[0-9a-f]{48}$' then return false; end if;
  select email into e from public.ta_trip_invites where token_hash = h;
  if e is null then select email into e from public.ta_friend_invites where token_hash = h; end if;
  if e is null then return false; end if;
  insert into public.ta_email_optout (email) values (e) on conflict (email) do nothing;
  return true;
end $$;
revoke all on function public.ta_invite_stop(text) from public;
grant execute on function public.ta_invite_stop(text) to anon, authenticated;

-- The invite card names the sender the way their Traveler Profile shows them (public card name, then first name on the
-- account, then the profile's own name), since the email now takes the name from here and not from the browser.
create or replace function public.ta_invite_peek(token text)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('trip', left(r.rec ->> 'name', 80), 'destination', left(r.rec ->> 'destination', 80), 'month', left(r.rec ->> 'start', 7),
    'from', coalesce(nullif(p.card_public ->> 'n', ''), nullif(a.first_name, ''), nullif(p.name, ''), p.handle::text, 'A traveller'), 'handle', p.handle::text, 'role', i.role,
    'status', case when i.expires < now() then 'expired' else i.status end)
  from public.ta_trip_invites i
  join public.ta_records r on r.owner = i.owner and r.profile_id = i.profile_id and r.kind = 'trips' and r.id = i.trip_id
  join public.ta_travel_profiles p on p.owner = i.owner and p.local_id = i.profile_id
  left join public.ta_accounts a on a.user_id = i.owner
  where i.token_hash = extensions.digest(token, 'sha256');
$$;
