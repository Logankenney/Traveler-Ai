-- The Michelin Guide, live (Logan 2026-12-07 10:05Z: "make it an editable document and live update to the site - map").
--
-- One row, id 1: the newest pack of Michelin-starred restaurants the site may show ({updated, rev, sources, rows}, the same
-- shape as michelin-data.js), written by the guide's publisher with the service key through ta_michelin_put() after each
-- saved edit of the editable document. Everyone may read it. Each pack is also kept in ta_michelin_history; nothing is
-- ever deleted.

create table public.ta_michelin_pack (
  id       smallint primary key check (id = 1),
  rev      integer not null check (rev > 0),
  rows     integer not null default 0,
  pack     jsonb not null check (jsonb_typeof(pack) = 'object' and pg_column_size(pack) < 4000000),
  updated  timestamptz not null default now()
);
create table public.ta_michelin_history (
  rev      integer primary key,
  rows     integer not null,
  updated  timestamptz not null default now()
);
comment on table public.ta_michelin_pack is 'The Michelin Guide pack the site reads: rows cleared for public display, with their sources and licences.';

alter table public.ta_michelin_pack enable row level security;
alter table public.ta_michelin_history enable row level security;
revoke all on public.ta_michelin_pack, public.ta_michelin_history from anon, authenticated;
create policy "michelin pack: everyone reads" on public.ta_michelin_pack for select to anon, authenticated using (true);
grant select on public.ta_michelin_pack to anon, authenticated;
create trigger ta_michelin_pack_never_delete before delete on public.ta_michelin_pack for each row execute function private.never_delete();
create trigger ta_michelin_history_never_delete before delete on public.ta_michelin_history for each row execute function private.never_delete();

create or replace function public.ta_michelin_put(p_pack jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer := coalesce(jsonb_array_length(p_pack -> 'rows'), 0); r integer;
begin
  if jsonb_typeof(p_pack -> 'rows') is distinct from 'array' then raise exception 'a pack has rows' using errcode = '22023'; end if;
  r := coalesce((select max(h.rev) from public.ta_michelin_history h), 0) + 1;
  insert into public.ta_michelin_pack (id, rev, rows, pack, updated) values (1, r, n, p_pack || jsonb_build_object('rev', r), now())
    on conflict (id) do update set rev = excluded.rev, rows = excluded.rows, pack = excluded.pack, updated = excluded.updated;
  insert into public.ta_michelin_history (rev, rows) values (r, n);
  return r;
end $$;
revoke all on function public.ta_michelin_put(jsonb) from public, anon, authenticated;
grant execute on function public.ta_michelin_put(jsonb) to service_role;
