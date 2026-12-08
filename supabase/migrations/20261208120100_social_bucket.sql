-- Instagram post sync, part 2: the `social` picture bucket (2026-12-08). Public, because Instagram fetches each picture
-- from its address when a post is published (the API takes an image_url, never an upload). Only a Traveler Ai admin
-- adds files, each inside their own folder (<account id>/<time>-<random>.jpg), JPEG only, 8 MB at most (Instagram's cap
-- for a feed picture). The site draws every picture on a canvas and re-encodes it, so no camera or location data (EXIF)
-- is ever stored. Nothing is replaced or removed; a withdrawn post keeps its picture.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('social', 'social', true, 8388608, array['image/jpeg'])
on conflict (id) do nothing;

create policy "social: admins add to their folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'social' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.ta_is_admin()));
