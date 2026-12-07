-- Profile pictures for every travel profile, shown to everyone (Logan 2026-12-07 11:59Z: "build a profile picture upload
-- feature for each account profile, it will be displayed to everyone"). The public avatars bucket (part 3) already takes
-- files only inside the account's own folder, at most 512 KB, JPEG, PNG or WebP, and never replaces or removes one.
-- This adds: the file name pattern and a cap of 200 pictures per account (a restrictive rule, so both must hold),
-- the profile's pointer to its picture (only a file in its own account's folder), and ta_profile_picture to set it.
-- Choosing the emoji again clears the pointer; the file stays. Nothing is deleted.

-- the account's pictures so far (a definer, since the bucket has no read rule: pictures load by their public address)
create or replace function private.avatar_count() returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from storage.objects o where o.bucket_id = 'avatars' and (storage.foldername(o.name))[1] = (select auth.uid())::text;
$$;
grant execute on function private.avatar_count() to authenticated;

create policy "avatars: name and count" on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'avatars' or (
    name ~ ('^' || (select auth.uid())::text || '/[a-z0-9][a-z0-9-]{0,39}-[0-9]{10,14}\.jpg$')
    and private.avatar_count() < 200));

alter table public.ta_travel_profiles add constraint ta_avatar_own_folder
  check (avatar_path is null or avatar_path ~ ('^' || owner::text || '/[a-z0-9][a-z0-9-]{0,39}-[0-9]{10,14}\.jpg$'));

create or replace function public.ta_profile_picture(p_profile text, p_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := public.ta_profile_ensure(coalesce(nullif(p_profile, ''), 'me'));
begin
  if p_path is not null then
    if p_path !~ ('^' || auth.uid()::text || '/[a-z0-9][a-z0-9-]{0,39}-[0-9]{10,14}\.jpg$') then raise exception 'That picture is not in your folder'; end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'avatars' and o.name = p_path) then raise exception 'Upload the picture first'; end if;
  end if;
  update public.ta_travel_profiles set avatar_path = p_path where uid = u and owner = auth.uid();
end $$;
revoke all on function public.ta_profile_picture(text, text) from public, anon;
grant execute on function public.ta_profile_picture(text, text) to authenticated;
