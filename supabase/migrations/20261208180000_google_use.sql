-- Traveler Ai account service: Google Maps Platform use, stopped at the free limit (2026-12-08).
--
-- Logan 2026-12-08 17:51Z: "use google, stop at search limit, track it into the expense tracker". Every use of a Google
-- place service is counted here first, by month and by kind (a search or an autocomplete session), and refused once the
-- month reaches its stop, set under Google's free amount. The google-gate function hands the browser the Google key only
-- when the count allows it. The month's totals are read by the expense tracker's feed. Read and written by the function
-- only (service role). Nothing is deleted: a month's row stays as its record.

create table public.ta_google_cap (
  sku        text primary key check (sku ~ '^[a-z_]{3,40}$'),
  label      text not null check (length(label) <= 120),
  free       int  not null check (free >= 0),          -- Google's free amount a month
  stop_at    int  not null check (stop_at >= 0),       -- we stop here, under the free amount
  per_1000   numeric(10, 2) not null check (per_1000 >= 0),   -- US dollars per 1,000 past the free amount (for the expense line)
  updated    timestamptz not null default now()
);
alter table public.ta_google_cap enable row level security;
revoke all on public.ta_google_cap from anon, authenticated;
create trigger ta_google_cap_never_delete before delete on public.ta_google_cap for each row execute function private.never_delete();
create trigger ta_google_cap_touch before update on public.ta_google_cap for each row execute function private.touch();

-- Google Maps Platform pricing, 2026-12-08 (developers.google.com/maps/billing-and-pricing/pricing): Places UI Kit
-- Query and Autocomplete Per Session, 10,000 free a month each.
insert into public.ta_google_cap (sku, label, free, stop_at, per_1000) values
  ('places_query',        'Places UI Kit search',               10000, 9900, 1.00),
  ('places_autocomplete', 'Places UI Kit autocomplete session', 10000, 9900, 10.00);

create table public.ta_google_use (
  month      text not null check (month ~ '^\d{4}-\d\d$'),
  sku        text not null references public.ta_google_cap (sku),
  n          int  not null default 0 check (n >= 0),
  refused    int  not null default 0 check (refused >= 0),
  updated    timestamptz not null default now(),
  primary key (month, sku)
);
alter table public.ta_google_use enable row level security;
revoke all on public.ta_google_use from anon, authenticated;
create trigger ta_google_use_never_delete before delete on public.ta_google_use for each row execute function private.never_delete();
create trigger ta_google_use_touch before update on public.ta_google_use for each row execute function private.touch();

-- for the function only: take one use of a kind this month (UTC). True and counted while under the stop; false (and the
-- refusal counted) once the month has reached it. One statement, so two browsers at once never pass the stop.
create or replace function public.ta_google_take(p_sku text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare m text := to_char(now() at time zone 'utc', 'YYYY-MM'); lim int; got int;
begin
  select stop_at into lim from public.ta_google_cap where sku = p_sku;
  if lim is null then return false; end if;
  insert into public.ta_google_use (month, sku, n) values (m, p_sku, 0) on conflict (month, sku) do nothing;
  update public.ta_google_use set n = n + 1 where month = m and sku = p_sku and n < lim returning n into got;
  if got is null then
    update public.ta_google_use set refused = refused + 1 where month = m and sku = p_sku;
    return false;
  end if;
  return true;
end $$;
revoke all on function public.ta_google_take(text) from public, anon, authenticated;

-- the totals by month, with the free amount and the price, for the expense tracker's feed (no one's data in it)
create or replace function public.ta_google_months(p_from text default null)
returns table (month text, sku text, label text, n int, refused int, free int, stop_at int, per_1000 numeric)
language sql security definer set search_path = '' as $$
  select u.month, u.sku, c.label, u.n, u.refused, c.free, c.stop_at, c.per_1000
  from public.ta_google_use u join public.ta_google_cap c using (sku)
  where p_from is null or u.month >= p_from
  order by u.month, u.sku;
$$;
revoke all on function public.ta_google_months(text) from public, anon, authenticated;
