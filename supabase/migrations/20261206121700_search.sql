-- Traveler Ai: search travellers by handle (their ID), name or profile features (Logan 2026-12-06 12:16Z: "add feature to
-- search Traveler Ai database for user names (ID), name or profile features").
--
-- Each traveller is searched only through the card the person searching may see: the friends card for a friend, the
-- public card for everyone else. A field set to "Friends" or "Only me" is not on the public card, so nobody who may not
-- see it can find a traveller by it. Archived profiles and archived accounts never show. Open to everyone, signed in
-- or not (Logan 12:23Z: "allow search without sign in for now, but we will maybe change that in the future"): signed
-- out, only public cards are searched. At most 20 results, at least two characters. The search words are plain text: % and _ match themselves.
--
-- Fields: h handle (always public), n name, hc home city, b bio, ci cities, cc countries (the page turns a country name
-- into its code and passes it as p_cc), s social handles. Each result says why it matched, best first.
create or replace function public.ta_search_travelers(q text, p_cc text[] default '{}') returns table (handle text, card jsonb, why text)
language sql stable security definer set search_path = '' as $$
  with w as (
    select lower(btrim(coalesce(q, ''))) as t,
           replace(replace(replace(lower(btrim(coalesce(q, ''))), '\', '\\'), '%', '\%'), '_', '\_') as e,
           lower(regexp_replace(coalesce(q, ''), '[^a-z0-9_.]', '', 'gi')) as h,
           (select coalesce(array_agg(upper(c)), '{}') from unnest(coalesce(p_cc, '{}')) c where c ~* '^[a-z]{2}$') as cc
  ),
  pool as materialized (
    select p.handle::text as handle, case when private.sees_friend(p.uid) then p.card_friends else p.card_public end as card
    from public.ta_travel_profiles p
    where p.handle is not null and p.owner is distinct from auth.uid() and private.listed(p.uid)
  ),
  scored as (
    select pool.handle, pool.card,
      case
        when w.h <> '' and pool.handle = w.h then 100
        when length(w.h) >= 2 and pool.handle like w.h || '%' then 90
        when coalesce(pool.card ->> 'n', '') ilike w.e || '%' then 80
        when coalesce(pool.card ->> 'n', '') ilike '% ' || w.e || '%' then 75
        when length(w.h) >= 2 and pool.handle like '%' || w.h || '%' then 70
        when coalesce(pool.card ->> 'hc', '') ilike '%' || w.e || '%' then 60
        when exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(pool.card -> 'cc') = 'array' then pool.card -> 'cc' else '[]'::jsonb end) x where upper(x) = any (w.cc)) then 55
        when exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(pool.card -> 'ci') = 'array' then pool.card -> 'ci' else '[]'::jsonb end) x where x ilike '%' || w.e || '%') then 50
        when exists (select 1 from jsonb_each_text(case when jsonb_typeof(pool.card -> 's') = 'object' then pool.card -> 's' else '{}'::jsonb end) x where x.value ilike '%' || w.e || '%') then 40
        when coalesce(pool.card ->> 'b', '') ilike '%' || w.e || '%' then 30
        else 0 end as score
    from pool, w
    where length(w.t) >= 2 and length(w.t) <= 80
  )
  select handle, card,
    case when score >= 90 then 'Handle' when score >= 75 then 'Name' when score = 70 then 'Handle'
         when score = 60 then 'Home city' when score = 55 then 'Been to the country' when score = 50 then 'Been to the city'
         when score = 40 then 'Social link' else 'Bio' end as why
  from scored where score > 0
  order by score desc, handle limit 20;
$$;
revoke all on function public.ta_search_travelers(text, text[]) from public;
grant execute on function public.ta_search_travelers(text, text[]) to anon, authenticated;   -- to take signed-out search away later: revoke it from anon
