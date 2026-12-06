-- Traveler Ai search, narrowed (Logan 2026-12-06 12:25Z: "only allow search by name, handle or location combinations, do
-- not show parameter search examples - leave search box text blank until user input is added, learn and predict text
-- using database and recommendation responses").
--
-- ta_search_travelers: every word typed must match the traveller's name, handle or a location (home city, a city or a
-- country they have been to), so "dana rome" finds Dana who has been to Rome. Bio and social links are no longer searched.
-- p_cc[i] is the country code the page found for word i ('' when the word is not a country). Each traveller is still
-- searched only through the card the searcher may see (the friends card for a friend, the public card for everyone else,
-- signed out too), archived ones never show, at most 20 results, words of two characters or more, at most four words.
--
-- ta_search_suggest: the type-ahead. Names, handles and places beginning with what is typed, from the same visible cards,
-- most common first, at most 8.
create or replace function public.ta_search_travelers(q text, p_cc text[] default '{}') returns table (handle text, card jsonb, why text)
language sql stable security definer set search_path = '' as $$
  with words as (
    select w.word, coalesce(upper(nullif(p_cc[w.i::int], '')), '') as cc,
           replace(replace(replace(w.word, '\', '\\'), '%', '\%'), '_', '\_') as e,
           regexp_replace(w.word, '[^a-z0-9_.]', '', 'g') as h
    from unnest((regexp_split_to_array(lower(btrim(coalesce(q, ''))), '\s+'))[1:4]) with ordinality as w(word, i)
    where length(w.word) >= 2
  ),
  pool as materialized (
    select p.handle::text as handle, case when private.sees_friend(p.uid) then p.card_friends else p.card_public end as card
    from public.ta_travel_profiles p
    where p.handle is not null and p.owner is distinct from auth.uid() and private.listed(p.uid)
  ),
  hits as (
    select pool.handle, pool.card, words.word,
      (words.h <> '' and pool.handle like '%' || words.h || '%') as by_handle,
      (coalesce(pool.card ->> 'n', '') ilike words.e || '%' or coalesce(pool.card ->> 'n', '') ilike '% ' || words.e || '%') as by_name,
      (coalesce(pool.card ->> 'hc', '') ilike '%' || words.e || '%'
        or exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(pool.card -> 'ci') = 'array' then pool.card -> 'ci' else '[]'::jsonb end) x where x ilike words.e || '%' or x ilike '% ' || words.e || '%')
        or (words.cc <> '' and exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(pool.card -> 'cc') = 'array' then pool.card -> 'cc' else '[]'::jsonb end) x where upper(x) = words.cc))) as by_place,
      (pool.handle = words.h or pool.handle like words.h || '%') as exact
    from pool, words
  ),
  scored as (
    select handle, card,
      bool_and(by_handle or by_name or by_place) as all_words,
      sum(case when exact then 30 when by_handle then 20 when by_name then 20 else 10 end) as score,
      bool_or(by_name) as n, bool_or(by_handle) as h, bool_or(by_place) as p
    from hits group by handle, card
  )
  select handle, card, array_to_string(array_remove(array[case when n then 'Name' end, case when h then 'Handle' end, case when p then 'Location' end], null), ' · ') as why
  from scored where all_words and (select count(*) from words) > 0
  order by score desc, handle limit 20;
$$;

create or replace function public.ta_search_suggest(q text) returns table (term text, kind text)
language sql stable security definer set search_path = '' as $$
  with t as (select lower(btrim(coalesce(q, ''))) as s),
  e as (select replace(replace(replace(s, '\', '\\'), '%', '\%'), '_', '\_') as v, s from t),
  pool as materialized (
    select p.handle::text as handle, case when private.sees_friend(p.uid) then p.card_friends else p.card_public end as card
    from public.ta_travel_profiles p
    where p.handle is not null and p.owner is distinct from auth.uid() and private.listed(p.uid)
  ),
  terms as (
    select '@' || handle as term, 'handle' as kind from pool
    union all select pool.card ->> 'n', 'name' from pool where coalesce(pool.card ->> 'n', '') <> ''
    union all select pool.card ->> 'hc', 'place' from pool where coalesce(pool.card ->> 'hc', '') <> ''
    union all select x, 'place' from pool, jsonb_array_elements_text(case when jsonb_typeof(pool.card -> 'ci') = 'array' then pool.card -> 'ci' else '[]'::jsonb end) x
  )
  select term, min(kind) from terms, e
  where length(e.s) >= 1 and length(e.s) <= 40 and (lower(term) like e.v || '%' or lower(term) like '@' || e.v || '%' or lower(term) like '% ' || e.v || '%')
  group by term order by count(*) desc, term limit 8;
$$;
revoke all on function public.ta_search_suggest(text) from public;
grant execute on function public.ta_search_suggest(text) to anon, authenticated;
