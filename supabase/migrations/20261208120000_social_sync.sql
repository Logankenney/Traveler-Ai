-- Instagram post sync for @thetraveler.ai (Logan 2026-12-08 09:24Z: "add a sync post function and lets build out the
-- social for Traveler Ai"; 09:26Z "sync it").
--
-- ta_social_posts is a mailbox, built like Rova Live's. Only a Traveler Ai admin (ta_is_admin) may queue a post: one
-- picture made on the site (1080 x 1350 JPEG in the public `social` bucket, inside the admin's own folder), its caption
-- (2,200 characters and 30 hashtags at most, Instagram's own limits) and its alt text. Traveler Ai's own computers, never
-- reachable from the internet, collect queued posts with the service key (ta_social_take), turn each into an approval
-- card the owner must press before anything reaches Instagram (ta_social_card), and write back what happened
-- (ta_social_mark): approved or not, posted with its link, or why it failed. No Instagram token is ever in the browser,
-- this database or the bucket.
--
-- Where a post stands is worked out from its timestamps, never stored as a status. Nothing is deleted: a post the admin
-- no longer wants is withdrawn (stamped) and kept. Card and ID numbers and carbon figures are refused, as everywhere.

create table public.ta_social_posts (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid not null default auth.uid(),
  profile     uuid not null references public.ta_travel_profiles (uid),
  account     text not null default 'thetraveler_ai_ig' check (account ~ '^[a-z][a-z0-9_]{1,31}$'),
  trip        text not null default '' check (length(trip) <= 80),
  kind        text not null default 'image' check (kind in ('image', 'carousel')),
  media       text[] not null check (cardinality(media) between 1 and 10),
  caption     text not null check (length(caption) between 1 and 2200),
  alt_text    text not null default '' check (length(alt_text) <= 1000),
  template    text not null default '' check (template ~ '^[a-z]{0,20}$'),
  queued      timestamptz not null default now(),
  taken       timestamptz,
  card        text not null default '' check (card ~ '^[A-Za-z0-9_-]{0,64}$'),
  decided     timestamptz,
  approved    boolean,
  published   timestamptz,
  media_id    text not null default '' check (media_id ~ '^[0-9]{0,32}$'),
  permalink   text not null default '' check (permalink ~ '^(https://www\.instagram\.com/[A-Za-z0-9_/.-]{1,120})?$'),
  failed      timestamptz,
  error       text not null default '' check (length(error) <= 300),
  withdrawn   timestamptz
);
create index ta_social_posts_wait on public.ta_social_posts (queued) where taken is null and withdrawn is null;
create index ta_social_posts_owner on public.ta_social_posts (owner, queued desc);
comment on table public.ta_social_posts is 'Instagram post mailbox: a picture an admin queued for @thetraveler.ai and what became of it.';

alter table public.ta_social_posts enable row level security;
revoke all on public.ta_social_posts from anon, authenticated;
create trigger ta_social_posts_never_delete before delete on public.ta_social_posts for each row execute function private.never_delete();

create or replace function private.social_guard() returns trigger language plpgsql set search_path = '' as $$
declare bad text; p text;
begin
  bad := private.forbidden(jsonb_build_object('caption', new.caption, 'alt_text', new.alt_text, 'error', new.error));
  if bad is not null then raise exception 'Not stored: %', bad using errcode = '22023'; end if;
  if (select count(*) from regexp_matches(new.caption, '(^|\s)#[^\s#]+', 'g')) > 30 then
    raise exception 'Instagram takes 30 hashtags at most' using errcode = '22023';
  end if;
  foreach p in array new.media loop
    if p !~ '^[0-9a-f-]{36}/[0-9a-z-]{1,40}\.jpg$' or split_part(p, '/', 1) <> new.owner::text then
      raise exception 'A picture must be a .jpg in your own folder of the social bucket' using errcode = '22023';
    end if;
  end loop;
  if new.kind = 'image' and cardinality(new.media) <> 1 then raise exception 'A single post has one picture' using errcode = '22023'; end if;
  if new.kind = 'carousel' and cardinality(new.media) < 2 then raise exception 'A carousel has 2 to 10 pictures' using errcode = '22023'; end if;
  return new;
end $$;
create trigger ta_social_posts_guard before insert or update on public.ta_social_posts for each row execute function private.social_guard();

-- the admin's three calls ---------------------------------------------------------------------------------------------
create or replace function public.ta_social_put(p_profile text, p_trip text, p_media text[], p_caption text,
                                                p_alt text default '', p_template text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); prof uuid; new_id uuid;
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if not public.ta_is_admin() then raise exception 'Only Traveler Ai''s owner queues posts for its Instagram' using errcode = '42501'; end if;
  select p.uid into prof from public.ta_travel_profiles p where p.owner = me and p.local_id = coalesce(p_profile, 'me');
  if prof is null then raise exception 'No such profile' using errcode = '22023'; end if;
  if (select count(*) from public.ta_social_posts s where s.owner = me and s.queued > now() - interval '1 day') >= 20 then
    raise exception '20 posts were queued today; queue more tomorrow' using errcode = '54000';
  end if;
  insert into public.ta_social_posts (owner, profile, trip, kind, media, caption, alt_text, template)
  values (me, prof, left(coalesce(p_trip, ''), 80), case when cardinality(p_media) > 1 then 'carousel' else 'image' end, p_media,
          btrim(coalesce(p_caption, '')), left(coalesce(p_alt, ''), 1000), coalesce(p_template, ''))
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.ta_social_mine(n int default 20)
returns table (id uuid, trip text, kind text, media text[], caption text, alt_text text, template text, queued timestamptz,
               taken timestamptz, decided timestamptz, approved boolean, published timestamptz, permalink text,
               failed timestamptz, error text, withdrawn timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ta_is_admin() then raise exception 'Only Traveler Ai''s owner sees the Instagram queue' using errcode = '42501'; end if;
  return query select s.id, s.trip, s.kind, s.media, s.caption, s.alt_text, s.template, s.queued, s.taken, s.decided, s.approved,
                      s.published, s.permalink, s.failed, s.error, s.withdrawn
    from public.ta_social_posts s where s.owner = auth.uid() order by s.queued desc limit least(greatest(coalesce(n, 20), 1), 100);
end $$;

create or replace function public.ta_social_withdraw(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.ta_social_posts s set withdrawn = now()
  where s.id = p_id and s.owner = auth.uid() and s.withdrawn is null and s.decided is null and s.published is null;
  return found;
end $$;

-- Traveler Ai's own computers (service key only) ----------------------------------------------------------------------
create or replace function public.ta_social_take(n int default 10)
returns table (id uuid, account text, kind text, media text[], caption text, alt_text text, template text, trip text, queued timestamptz)
language sql security definer set search_path = '' as $$
  update public.ta_social_posts s set taken = now()
  where s.id in (select w.id from public.ta_social_posts w
                 where w.withdrawn is null and w.decided is null and w.published is null and w.failed is null
                   and (w.taken is null or (w.card = '' and w.taken < now() - interval '30 minutes'))
                 order by w.queued limit least(greatest(n, 1), 20) for update skip locked)
  returning s.id, s.account, s.kind, s.media, s.caption, s.alt_text, s.template, s.trip, s.queued;
$$;

create or replace function public.ta_social_card(p_id uuid, p_card text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.ta_social_posts s set card = p_card where s.id = p_id and s.card = '' and s.taken is not null and s.withdrawn is null;
  return found;
end $$;

create or replace function public.ta_social_state(p_ids uuid[]) returns table (id uuid, withdrawn timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.withdrawn from public.ta_social_posts s where s.id = any(p_ids);
$$;

-- p_outcome: approved | declined | expired | published | failed. A withdrawn post is never approved or published.
create or replace function public.ta_social_mark(p_id uuid, p_outcome text, p_media_id text default '', p_permalink text default '',
                                                 p_error text default '')
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_outcome = 'approved' then
    update public.ta_social_posts s set decided = now(), approved = true
    where s.id = p_id and s.withdrawn is null and s.decided is null;
  elsif p_outcome in ('declined', 'expired') then
    update public.ta_social_posts s set decided = now(), approved = false, error = p_outcome
    where s.id = p_id and s.decided is null and s.published is null;
  elsif p_outcome = 'published' then
    update public.ta_social_posts s set published = now(), media_id = coalesce(p_media_id, ''), permalink = coalesce(p_permalink, '')
    where s.id = p_id and s.approved is true and s.published is null and s.withdrawn is null;
  elsif p_outcome = 'failed' then
    update public.ta_social_posts s set failed = now(), error = left(coalesce(nullif(p_error, ''), 'failed'), 300)
    where s.id = p_id and s.published is null and s.failed is null;
  else
    raise exception 'outcome must be approved, declined, expired, published or failed' using errcode = '22023';
  end if;
  return found;
end $$;

revoke all on function public.ta_social_put(text, text, text[], text, text, text), public.ta_social_mine(int), public.ta_social_withdraw(uuid) from public, anon;
grant execute on function public.ta_social_put(text, text, text[], text, text, text), public.ta_social_mine(int), public.ta_social_withdraw(uuid) to authenticated;
revoke all on function public.ta_social_take(int), public.ta_social_card(uuid, text), public.ta_social_state(uuid[]), public.ta_social_mark(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.ta_social_take(int), public.ta_social_card(uuid, text), public.ta_social_state(uuid[]), public.ta_social_mark(uuid, text, text, text, text) to service_role;
revoke all on function private.social_guard() from public, anon, authenticated;
