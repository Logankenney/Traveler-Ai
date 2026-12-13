-- Booking receipts (2026-12-13): the receipt or screen grab a signed-in traveller keeps with a booking on the Daily
-- Itinerary's Booking desk (booking.js, bookreceipts.js).
--
-- Every receipt is kept on the device first. For a signed-in traveller a copy also goes to their own folder of the
-- private `receipts` bucket, so it opens on their other devices. Each traveller adds files only to their own folder
-- (<account id>/<profile>-<id>.jpg|png|pdf) and reads only those. A JPEG, PNG or PDF of at most 10 MB, at most 1000
-- files an account. There is no update or delete rule, so a receipt is never replaced or removed. The site redraws every
-- picture before it is sent (no camera or location data) and refuses a receipt whose text shows a payment card number.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 10485760, array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do nothing;

create policy "receipts: travellers add to their folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "receipts: travellers read their folder" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- the account's receipts so far (a definer: the count must see every file in the folder)
create or replace function private.receipt_count() returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from storage.objects o where o.bucket_id = 'receipts' and (storage.foldername(o.name))[1] = (select auth.uid())::text;
$$;
revoke all on function private.receipt_count() from public, anon;
grant execute on function private.receipt_count() to authenticated;

create policy "receipts: name and count" on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'receipts' or (
    name ~ ('^' || (select auth.uid())::text || '/[a-z0-9][a-z0-9-]{0,39}-[a-z0-9]{6,20}\.(jpg|png|pdf)$')
    and private.receipt_count() < 1000));
