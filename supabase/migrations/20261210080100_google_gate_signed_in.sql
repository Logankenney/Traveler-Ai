-- Google gate for signed-in travellers only (2026-12-10, fault audit follow-up). Before, anyone on the internet could call
-- the gate and use up the month's free Google count, so the reviews went dark for everyone. Now the gate checks the
-- caller's sign-in and each account may take at most 100 Google look-ups a day; the month's stop stays as it was.
-- Counts only, no one's searches are kept. Nothing here deletes.

create table if not exists public.ta_google_user_use (
  user_id uuid not null references auth.users (id),
  day date not null,
  n int not null default 0,
  primary key (user_id, day)
);
alter table public.ta_google_user_use enable row level security;     -- no policies: only the gate (service role) touches it
revoke all on public.ta_google_user_use from anon, authenticated;
drop trigger if exists ta_google_user_use_never_delete on public.ta_google_user_use;
create trigger ta_google_user_use_never_delete before delete on public.ta_google_user_use for each row execute function private.never_delete();

create or replace function public.ta_google_take_for(p_sku text, p_user uuid)
returns boolean language plpgsql security definer set search_path to '' as $$
declare d date := (now() at time zone 'utc')::date; got int;
begin
  if p_user is null then return false; end if;
  insert into public.ta_google_user_use (user_id, day, n) values (p_user, d, 0) on conflict (user_id, day) do nothing;
  update public.ta_google_user_use set n = n + 1 where user_id = p_user and day = d and n < 100 returning n into got;
  if got is null then return false; end if;
  return public.ta_google_take(p_sku);
end $$;
revoke all on function public.ta_google_take_for(text, uuid) from public, anon, authenticated;
grant execute on function public.ta_google_take_for(text, uuid) to service_role;
