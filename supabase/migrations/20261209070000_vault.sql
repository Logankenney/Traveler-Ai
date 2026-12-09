-- Traveler Ai account service: travel paper numbers and the passport picture, synced locked (2026-12-09).
--
-- Logan 2026-12-09 06:32Z asked for document numbers and a passport picture; 06:50Z: "keep them synced once the user has
-- created a profile". The browser seals every value with AES-GCM under a key made from the owner's passcode (PBKDF2,
-- SHA-256, 600,000 rounds) before sending it, so these rows hold only sealed text the server cannot open: iv and ct are
-- base64. salt is set on the one '__check' row (profile '*'), which proves a passcode on a new device. Each person reads
-- and writes only their own rows. Nothing is deleted: a removed picture is marked gone.

create table public.ta_vault (
  owner    uuid not null default auth.uid() references auth.users (id),
  profile  text not null check (profile ~ '^(\*|[A-Za-z0-9_.-]{1,60})$'),
  item     text not null check (item ~ '^(__check|(num|pic)\|[A-Za-z0-9_.:-]{1,80})$'),
  salt     text check (salt is null or length(salt) <= 64),
  iv       text not null check (length(iv) between 8 and 40),
  ct       text not null check (length(ct) between 8 and 1500000),
  gone     boolean not null default false,
  updated  timestamptz not null default now(),
  primary key (owner, profile, item)
);
alter table public.ta_vault enable row level security;
revoke all on public.ta_vault from anon, authenticated;
grant select, insert, update on public.ta_vault to authenticated;
create policy ta_vault_own_read on public.ta_vault for select to authenticated using (owner = (select auth.uid()));
create policy ta_vault_own_add on public.ta_vault for insert to authenticated with check (owner = (select auth.uid()));
create policy ta_vault_own_change on public.ta_vault for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create trigger ta_vault_never_delete before delete on public.ta_vault for each row execute function private.never_delete();
create trigger ta_vault_touch before update on public.ta_vault for each row execute function private.touch();
