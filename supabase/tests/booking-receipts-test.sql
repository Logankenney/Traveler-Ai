-- Booking receipts bucket: run after local-stand-in.sql and the migrations. Where the stand-in has no storage schema
-- (a plain Postgres), this file adds the few storage parts the rules use first.
\set ON_ERROR_STOP 0
do $$ begin if not exists (select 1 from pg_namespace where nspname = 'storage') then
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid default auth.uid());
  create function storage.foldername(name text) returns text[] language sql immutable as $f$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $f$;
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated; grant select, insert, update, delete on storage.objects to authenticated;
end if; end $$;
create schema if not exists private; grant usage on schema private to authenticated;
\ir ../migrations/20261213050000_booking_receipts.sql
insert into auth.users (id, email) values ('aaaaaaaa-0000-0000-0000-00000000000a','ra@x.com'),('bbbbbbbb-0000-0000-0000-00000000000b','rb@x.com') on conflict do nothing;
create or replace function as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); end $$;
grant execute on function as_user(text) to anon, authenticated;
select 'bucket private, 10 MB, three kinds' as t, public = false and file_size_limit = 10485760 and allowed_mime_types = array['image/jpeg','image/png','application/pdf'] as ok from storage.buckets where id = 'receipts';
set role authenticated;
select as_user('aaaaaaaa-0000-0000-0000-00000000000a');
insert into storage.objects (bucket_id, name) values ('receipts', 'aaaaaaaa-0000-0000-0000-00000000000a/me-mabc123xyz.jpg');      -- kept
insert into storage.objects (bucket_id, name) values ('receipts', 'aaaaaaaa-0000-0000-0000-00000000000a/me-mabc124xyz.pdf');      -- kept
insert into storage.objects (bucket_id, name) values ('receipts', 'bbbbbbbb-0000-0000-0000-00000000000b/me-mabc125xyz.jpg');      -- refused: not their folder
insert into storage.objects (bucket_id, name) values ('receipts', 'aaaaaaaa-0000-0000-0000-00000000000a/../x.jpg');               -- refused: the name
insert into storage.objects (bucket_id, name) values ('receipts', 'aaaaaaaa-0000-0000-0000-00000000000a/me-mabc126xyz.exe');      -- refused: the name
select 'own folder read' as t, count(*) = 2 as ok from storage.objects where bucket_id = 'receipts';
update storage.objects set name = name || 'x' where bucket_id = 'receipts';
select 'never replaced' as t, count(*) = 2 as ok from storage.objects where bucket_id = 'receipts' and (name like '%.jpg' or name like '%.pdf');
delete from storage.objects where bucket_id = 'receipts';
select as_user('bbbbbbbb-0000-0000-0000-00000000000b');
select 'others see none' as t, count(*) = 0 as ok from storage.objects where bucket_id = 'receipts';
reset role;
select 'never removed' as t, count(*) = 2 as ok from storage.objects where bucket_id = 'receipts';
