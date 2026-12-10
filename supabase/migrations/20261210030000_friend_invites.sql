-- Traveler Ai account service: invite a friend by email (2026-12-10).
--
-- Logan 2026-12-10 02:52Z: "make the blue box search by name, handle and send invite via email if the friend isnt already
-- a registered Traveler Ai user". The friend-invite function makes the invite with the sender's own sign-in, emails a
-- one-time link, and marks it sent. Opening the link and signing in makes the two friends. The link's token is never
-- stored, only its hash. The sender is never told whether an address already has an account. Nothing is deleted.

create table public.ta_friend_invites (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid not null default auth.uid(),
  profile_id  text not null,
  email       extensions.citext not null check (email ~ '^[^@\s]{1,64}@[^@\s]{1,190}\.[a-z]{2,24}$'),
  token_hash  bytea not null unique,
  status      text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  created     timestamptz not null default now(),
  expires     timestamptz not null default now() + interval '30 days',
  sent        timestamptz,
  accepted_by uuid references public.ta_travel_profiles (uid) on delete set null,
  foreign key (owner, profile_id) references public.ta_travel_profiles (owner, local_id) on delete cascade on update cascade
);
alter table public.ta_friend_invites enable row level security;
revoke all on public.ta_friend_invites from anon, authenticated;
grant select on public.ta_friend_invites to authenticated;
create policy "friend invites: the sender sees them" on public.ta_friend_invites for select to authenticated using (owner = (select auth.uid()));
create trigger ta_friend_invites_never_delete before delete on public.ta_friend_invites for each row execute function private.never_delete();

create or replace function public.ta_friend_invite_create(p_profile text, p_email text)
returns table (invite_id uuid, token text) language plpgsql security definer set search_path = '' as $$
declare t text := encode(extensions.gen_random_bytes(24), 'hex'); n int; i uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  perform private.my_profile(p_profile);
  select count(*) into n from public.ta_friend_invites where owner = auth.uid() and created > now() - interval '1 day';
  if n >= 20 then raise exception 'Up to 20 friend invites a day'; end if;
  insert into public.ta_friend_invites (owner, profile_id, email, token_hash)
  values (auth.uid(), coalesce(nullif(p_profile, ''), 'me'), lower(p_email)::extensions.citext, extensions.digest(t, 'sha256')) returning id into i;
  return query select i, t;
end $$;
create or replace function public.ta_friend_invite_sent(p_id uuid) returns void language sql security definer set search_path = '' as $$
  update public.ta_friend_invites set sent = now() where id = p_id and owner = auth.uid();
$$;
-- what the link shows before signing in: who sent it
create or replace function public.ta_friend_invite_peek(token text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('from', coalesce(nullif(p.card_public ->> 'n', ''), p.handle::text, 'A traveller'), 'handle', p.handle::text,
    'status', case when i.expires < now() then 'expired' else i.status end)
  from public.ta_friend_invites i join public.ta_travel_profiles p on p.owner = i.owner and p.local_id = i.profile_id
  where i.token_hash = extensions.digest(token, 'sha256');
$$;
create or replace function public.ta_friend_invite_accept(token text, p_profile text default 'me') returns jsonb language plpgsql security definer set search_path = '' as $$
declare i public.ta_friend_invites; me uuid := private.my_profile(p_profile); them uuid; h text;
begin
  select * into i from public.ta_friend_invites where token_hash = extensions.digest(token, 'sha256') for update;
  if i.id is null then raise exception 'This invite link is not valid'; end if;
  if i.status = 'revoked' or i.expires < now() then raise exception 'This invite has expired; ask for a new one'; end if;
  if i.status = 'accepted' and i.accepted_by is distinct from me then raise exception 'This invite was already used'; end if;
  if i.owner = auth.uid() then raise exception 'That is your own invite'; end if;
  select uid, handle::text into them, h from public.ta_travel_profiles where owner = i.owner and local_id = i.profile_id;
  update public.ta_friend_invites set status = 'accepted', accepted_by = me where id = i.id;
  update public.ta_friendships set status = 'accepted', accepted = now(), ended = null where (requester = them and addressee = me) or (requester = me and addressee = them);
  if not found then insert into public.ta_friendships (requester, addressee, status, accepted) values (them, me, 'accepted', now()); end if;
  return jsonb_build_object('handle', h);
end $$;
revoke all on function public.ta_friend_invite_create(text, text), public.ta_friend_invite_sent(uuid), public.ta_friend_invite_peek(text), public.ta_friend_invite_accept(text, text) from public, anon;
grant execute on function public.ta_friend_invite_create(text, text), public.ta_friend_invite_sent(uuid), public.ta_friend_invite_accept(text, text) to authenticated;
grant execute on function public.ta_friend_invite_peek(text) to anon, authenticated;
