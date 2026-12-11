-- Dish identification and the traveller's comments (2026-12-11), added to the Tag a dish mailbox.
--
-- Once a dish is filed, the back end identifies it (the dish, cuisine, likely ingredients and method, each with how sure
-- it is) and writes that identification back with ta_dish_ident(): a new revision each time, never fewer fields. The
-- traveller reads it on their dish with ta_dish_ident_status() and can answer it in their own words ("no cilantro, it was
-- mint", "yes, that's the dish") with ta_dish_comment(). The back end collects the comments with ta_dish_comments_take()
-- and marks each identified part confirmed, corrected or rejected from them; a comment it cannot place becomes a question, and
-- nothing is marked confirmed without the traveller's words. At most 20 comments a dish and 2000 characters each. Nothing
-- is ever deleted, and no row takes card or ID numbers or carbon figures (the same guard as the dish).

alter table public.ta_dish_tags
  add column if not exists ident     jsonb check (ident is null or (jsonb_typeof(ident) = 'object' and length(ident::text) <= 12000)),
  add column if not exists ident_rev int not null default 0,
  add column if not exists ident_at  timestamptz;

create table public.ta_dish_comments (
  id     bigint generated always as identity primary key,
  dish   uuid not null references public.ta_dish_tags (id),
  owner  uuid not null default auth.uid(),
  words  text not null check (length(words) between 1 and 2000),
  sent   timestamptz not null default now(),
  taken  timestamptz
);
create index ta_dish_comments_wait on public.ta_dish_comments (sent) where taken is null;
comment on table public.ta_dish_comments is 'Tag a dish: the traveller''s own words on the identification of their dish.';
alter table public.ta_dish_comments enable row level security;
revoke all on public.ta_dish_comments from anon, authenticated;
create trigger ta_dish_comments_never_delete before delete on public.ta_dish_comments for each row execute function private.never_delete();

create or replace function private.dish_comment_guard() returns trigger language plpgsql set search_path = '' as $$
declare bad text;
begin
  bad := private.forbidden(jsonb_build_object('words', new.words));
  if bad is not null then raise exception 'Not stored: %', bad using errcode = '22023'; end if;
  return new;
end $$;
create trigger ta_dish_comments_guard before insert or update on public.ta_dish_comments for each row execute function private.dish_comment_guard();
revoke all on function private.dish_comment_guard() from public, anon, authenticated;

create or replace function private.dish_ident_guard() returns trigger language plpgsql set search_path = '' as $$
declare bad text;
begin
  if new.ident is distinct from old.ident and new.ident is not null then
    bad := private.forbidden(jsonb_build_object('ident', new.ident::text));
    if bad is not null then raise exception 'Not stored: %', bad using errcode = '22023'; end if;
  end if;
  return new;
end $$;
create trigger ta_dish_tags_ident_guard before update on public.ta_dish_tags for each row execute function private.dish_ident_guard();
revoke all on function private.dish_ident_guard() from public, anon, authenticated;

-- The traveller: read the identification of their own dishes, and answer it.
create or replace function public.ta_dish_ident_status(p_ids uuid[])
returns table (id uuid, ident jsonb, ident_rev int, comments int)
language sql stable security definer set search_path = '' as $$
  select d.id, d.ident, d.ident_rev, (select count(*)::int from public.ta_dish_comments c where c.dish = d.id)
  from public.ta_dish_tags d where d.owner = auth.uid() and d.id = any (coalesce(p_ids, '{}')) limit 200;
$$;

create or replace function public.ta_dish_comment(p_id uuid, p_words text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); new_id bigint;
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if not exists (select 1 from public.ta_dish_tags d where d.id = p_id and d.owner = me) then
    raise exception 'No such dish' using errcode = '22023';
  end if;
  if coalesce(btrim(p_words), '') = '' then raise exception 'Say something about the dish first' using errcode = '22023'; end if;
  if (select count(*) from public.ta_dish_comments c where c.dish = p_id) >= 20 then
    raise exception 'This dish has 20 comments already' using errcode = '54000';
  end if;
  insert into public.ta_dish_comments (dish, owner, words) values (p_id, me, left(btrim(p_words), 2000)) returning id into new_id;
  return new_id;
end $$;

-- The back end (service key only).
create or replace function public.ta_dish_ident(p_id uuid, p_ident jsonb, p_rev int)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.ta_dish_tags d set ident = p_ident, ident_rev = p_rev, ident_at = now()
  where d.id = p_id and d.status in ('filed', 'recipe') and p_rev > d.ident_rev;
  return found;
end $$;

create or replace function public.ta_dish_comments_take(n int default 50)
returns table (id bigint, dish uuid, words text, sent timestamptz)
language sql security definer set search_path = '' as $$
  update public.ta_dish_comments c set taken = now()
  where c.id in (select w.id from public.ta_dish_comments w join public.ta_dish_tags d on d.id = w.dish
                 where w.taken is null and d.status in ('filed', 'recipe')
                 order by w.sent limit least(greatest(n, 1), 200) for update of w skip locked)
  returning c.id, c.dish, c.words, c.sent;
$$;

revoke all on function public.ta_dish_ident_status(uuid[]), public.ta_dish_comment(uuid, text) from public, anon;
grant execute on function public.ta_dish_ident_status(uuid[]), public.ta_dish_comment(uuid, text) to authenticated;
revoke all on function public.ta_dish_ident(uuid, jsonb, int), public.ta_dish_comments_take(int) from public, anon, authenticated;
grant execute on function public.ta_dish_ident(uuid, jsonb, int), public.ta_dish_comments_take(int) to service_role;
