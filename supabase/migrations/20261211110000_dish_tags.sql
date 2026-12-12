-- Tag a dish (2026-12-11): a signed-in traveller sends a dish they ate to the Recipe Book, and a recipe comes back once
-- it is approved.
--
-- ta_dish_tags is the mailbox, built like Rova Live's. A signed-in traveller puts a dish in with ta_dish_send(): the
-- dish's name, the restaurant, the city and the two-letter country (never an exact location: there are no columns for
-- one), the menu text, their own description, a note of what the photo shows and, when they added one, the photo's
-- path in the private `dishes` bucket. Traveler Ai's own back end, which is never reachable from the internet, collects
-- waiting dishes with the service key (ta_dish_take), says where each was filed (ta_dish_filed) and, once a recipe made
-- from it is approved, writes that recipe back (ta_dish_recipe). The traveller reads only their own dishes
-- (ta_dish_status). At most 30 dishes an account a day. Nothing is ever deleted, and no row takes card or ID numbers
-- or carbon figures.
--
-- The `dishes` bucket is private: each traveller adds pictures to their own folder (<account id>/<dish id>.jpg) and
-- reads only those; the back end reads them with the service key. The site redraws every picture on a canvas before
-- it is sent, so no camera or location data (EXIF) is stored. Nothing is replaced or removed.

create table public.ta_dish_tags (
  id           uuid primary key default gen_random_uuid(),
  owner        uuid not null default auth.uid(),
  profile      uuid not null references public.ta_travel_profiles (uid),
  local_id     text not null check (local_id ~ '^[a-z0-9]{6,40}$'),
  dish         text not null check (length(dish) between 1 and 120),
  restaurant   text not null default '' check (length(restaurant) <= 120),
  map_place    text not null default '' check (map_place ~ '^([A-Za-z0-9:_.-]{1,40})?$'),   -- the Map Ai place picked for the restaurant
  city         text not null default '' check (length(city) <= 80),
  country      text not null default '' check (country ~ '^([A-Z]{2})?$'),
  cuisine      text not null default '' check (length(cuisine) <= 60),
  menu_text    text not null default '' check (length(menu_text) <= 2000),
  description  text not null default '' check (length(description) <= 2000),
  photo_note   text not null default '' check (length(photo_note) <= 1000),
  photo        text not null default '' check (photo = '' or photo ~ '^[0-9a-f-]{36}/[a-z0-9]{6,40}\.jpg$'),
  tagged       date not null default current_date,
  status       text not null default 'queued' check (status in ('queued', 'taken', 'filed', 'recipe', 'failed')),
  tag_id       text not null default '' check (tag_id ~ '^(DT-[0-9]{4,6})?$'),
  recipe_id    text not null default '' check (recipe_id ~ '^(RC-[0-9]{4,6})?$'),
  recipe       jsonb check (recipe is null or (jsonb_typeof(recipe) = 'object' and length(recipe::text) <= 12000)),
  sent         timestamptz not null default now(),
  taken        timestamptz,
  filed        timestamptz,
  returned     timestamptz,
  unique (owner, local_id)
);
create index ta_dish_tags_wait on public.ta_dish_tags (sent) where status = 'queued';
create index ta_dish_tags_owner on public.ta_dish_tags (owner, sent desc);
comment on table public.ta_dish_tags is 'Tag a dish mailbox: a signed-in traveller''s dish for the Recipe Book, and the approved recipe that comes back.';

alter table public.ta_dish_tags enable row level security;
revoke all on public.ta_dish_tags from anon, authenticated;
create trigger ta_dish_tags_never_delete before delete on public.ta_dish_tags for each row execute function private.never_delete();

create or replace function private.dish_guard() returns trigger language plpgsql set search_path = '' as $$
declare bad text;
begin
  bad := private.forbidden(jsonb_build_object('dish', new.dish, 'restaurant', new.restaurant, 'city', new.city, 'cuisine', new.cuisine,
    'menu_text', new.menu_text, 'description', new.description, 'photo_note', new.photo_note, 'recipe', coalesce(new.recipe::text, '')));
  if bad is not null then raise exception 'Not stored: %', bad using errcode = '22023'; end if;
  return new;
end $$;
create trigger ta_dish_tags_guard before insert or update on public.ta_dish_tags for each row execute function private.dish_guard();
revoke all on function private.dish_guard() from public, anon, authenticated;

-- the private picture bucket ----------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dishes', 'dishes', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;
create policy "dishes: travellers add to their folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'dishes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "dishes: travellers read their folder" on storage.objects for select to authenticated
  using (bucket_id = 'dishes' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- the traveller's two calls -----------------------------------------------------------------------------------------
create or replace function public.ta_dish_send(p_profile text, p_local_id text, p_dish text, p_restaurant text default '',
  p_city text default '', p_country text default '', p_cuisine text default '', p_menu_text text default '',
  p_description text default '', p_photo_note text default '', p_photo text default '', p_tagged date default null,
  p_map_place text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); prof uuid; new_id uuid;
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  select p.uid into prof from public.ta_travel_profiles p where p.owner = me and p.local_id = coalesce(p_profile, 'me');
  if prof is null then raise exception 'No such profile' using errcode = '22023'; end if;
  if coalesce(btrim(p_country), '') !~ '^([A-Za-z]{2})?$' then
    raise exception 'The country is its two-letter code, like IT or JP' using errcode = '22023';
  end if;
  if coalesce(p_map_place, '') !~ '^([A-Za-z0-9:_.-]{1,40})?$' then
    raise exception 'That is not a Map Ai place' using errcode = '22023';
  end if;
  if coalesce(p_photo, '') <> '' and split_part(p_photo, '/', 1) <> me::text then
    raise exception 'That picture is not yours' using errcode = '42501';
  end if;
  select d.id into new_id from public.ta_dish_tags d where d.owner = me and d.local_id = p_local_id;
  if new_id is not null then return new_id; end if;   -- sent before: the same dish is never filed twice
  if (select count(*) from public.ta_dish_tags d where d.owner = me and d.sent > now() - interval '1 day') >= 30 then
    raise exception 'The Recipe Book has taken 30 dishes from you today; send more tomorrow' using errcode = '54000';
  end if;
  insert into public.ta_dish_tags (owner, profile, local_id, dish, restaurant, city, country, cuisine, menu_text, description,
                                   photo_note, photo, tagged, map_place)
  values (me, prof, p_local_id, left(btrim(p_dish), 120), left(btrim(coalesce(p_restaurant, '')), 120), left(btrim(coalesce(p_city, '')), 80),
          upper(left(btrim(coalesce(p_country, '')), 2)), left(btrim(coalesce(p_cuisine, '')), 60), left(coalesce(p_menu_text, ''), 2000),
          left(coalesce(p_description, ''), 2000), left(coalesce(p_photo_note, ''), 1000), coalesce(p_photo, ''),
          coalesce(p_tagged, current_date), coalesce(p_map_place, ''))
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.ta_dish_status(p_ids uuid[])
returns table (id uuid, local_id text, status text, tag_id text, recipe_id text, recipe jsonb)
language sql stable security definer set search_path = '' as $$
  select d.id, d.local_id, d.status, d.tag_id, d.recipe_id, d.recipe from public.ta_dish_tags d
  where d.owner = auth.uid() and d.id = any (coalesce(p_ids, '{}')) limit 200;
$$;

-- the back end's three calls (service key only) -----------------------------------------------------------------------
create or replace function public.ta_dish_take(n int default 10)
returns table (id uuid, profile uuid, dish text, restaurant text, city text, country text, cuisine text, menu_text text,
               description text, photo_note text, photo text, tagged date, map_place text)
language sql security definer set search_path = '' as $$
  update public.ta_dish_tags d set status = 'taken', taken = now()
  where d.id in (select w.id from public.ta_dish_tags w
                 where w.status = 'queued' or (w.status = 'taken' and w.taken < now() - interval '10 minutes')
                 order by w.sent limit least(greatest(n, 1), 50) for update skip locked)
  returning d.id, d.profile, d.dish, d.restaurant, d.city, d.country, d.cuisine, d.menu_text, d.description, d.photo_note, d.photo, d.tagged, d.map_place;
$$;

create or replace function public.ta_dish_filed(p_id uuid, p_tag_id text, p_ok boolean default true)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.ta_dish_tags d set status = case when p_ok and coalesce(p_tag_id, '') <> '' then 'filed' else 'failed' end,
    tag_id = case when p_ok then coalesce(p_tag_id, '') else '' end, filed = now()
  where d.id = p_id and d.status in ('queued', 'taken');
  return found;
end $$;

create or replace function public.ta_dish_recipe(p_id uuid, p_recipe_id text, p_recipe jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.ta_dish_tags d set status = 'recipe', recipe_id = p_recipe_id, recipe = p_recipe, returned = now()
  where d.id = p_id and d.status in ('filed', 'recipe');
  return found;
end $$;

revoke all on function public.ta_dish_send(text, text, text, text, text, text, text, text, text, text, text, date, text), public.ta_dish_status(uuid[]) from public, anon;
grant execute on function public.ta_dish_send(text, text, text, text, text, text, text, text, text, text, text, date, text), public.ta_dish_status(uuid[]) to authenticated;
revoke all on function public.ta_dish_take(int), public.ta_dish_filed(uuid, text, boolean), public.ta_dish_recipe(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.ta_dish_take(int), public.ta_dish_filed(uuid, text, boolean), public.ta_dish_recipe(uuid, text, jsonb) to service_role;
