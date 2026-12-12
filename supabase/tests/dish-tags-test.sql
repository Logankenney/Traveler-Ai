-- Tag a dish mailbox: run after local-stand-in.sql and the migrations (see rules-test.sql)
\set ON_ERROR_STOP 0
insert into auth.users (id, email) values ('aaaaaaaa-0000-0000-0000-000000000001','a@x.com'),('bbbbbbbb-0000-0000-0000-000000000002','b@x.com');
create or replace function as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); end $$;
grant execute on function as_user(text) to anon, authenticated;
set role authenticated;
select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select ta_profile_publish('alice', '{"name":"Alice"}', '{"name":"Alice"}', 'me');
select ta_dish_send('me', 'd1abcd', 'Cacio e pepe', 'Da Felice', 'Rome', 'it', 'Roman', 'pecorino, pepper', 'very peppery', 'a white plate', '', '2027-05-11') as sent \gset
select ta_dish_send('me', 'd1abcd', 'Cacio e pepe') = :'sent' as same_dish_same_row;
select ta_dish_send('me', 'd2abcd', 'Gelato', '', 'Rome', 'ITA');  -- refused: the country is a two-letter code
select ta_dish_send('me', 'd3abcd', 'Pizza', '', '', '', '', 'card 4111 1111 1111 1111');  -- refused: a card number
select ta_dish_send('me', 'd4abcd', 'Pizza', '', '', '', '', '', '', '', 'bbbbbbbb-0000-0000-0000-000000000002/d4abcd.jpg');  -- refused: not their picture
select ta_dish_send('nope', 'd5abcd', 'Pizza');  -- refused: no such profile
select ta_dish_send('me', 'd6abcd', 'Pad thai', 'Jay Fai', p_map_place => '../etc');  -- refused: not a Map Ai place
select ta_dish_send('me', 'd7abcd', 'Pad thai', 'Jay Fai', 'Bangkok', p_map_place => 'osm:n123') is not null as map_place_kept;
select count(*) from ta_dish_tags;  -- refused: no direct read
select * from ta_dish_take(5);  -- refused: service key only
select local_id, status from ta_dish_status(array[:'sent']::uuid[]);
select as_user('bbbbbbbb-0000-0000-0000-000000000002');
select count(*) as not_bs from ta_dish_status(array[:'sent']::uuid[]);
reset role; set role service_role;
select dish, city, country from ta_dish_take(5);
select ta_dish_filed(:'sent', 'DT-0001', true) as filed;
select ta_dish_recipe(:'sent', 'RC-0001', '{"title":"Cacio e pepe","match":"inspired by","ingredients":["200 g spaghetti"],"steps":["Boil."]}') as returned;
reset role;
delete from public.ta_dish_tags;  -- refused: never deleted
set role authenticated; select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select status, tag_id, recipe_id, recipe->>'title' as title from ta_dish_status(array[:'sent']::uuid[]);
-- Dish identification and comments (20261211120000_dish_food.sql)
select ta_dish_comment(:'sent', 'No cilantro, it was mint') as c1;
select ta_dish_comment(:'sent', 'card 4111 1111 1111 1111');  -- refused: a card number
select ta_dish_comment(:'sent', '   ');  -- refused: no words
select ta_dish_ident(:'sent', '{"dish":"x"}', 1);  -- refused: service key only
select as_user('bbbbbbbb-0000-0000-0000-000000000002');
select ta_dish_comment(:'sent', 'not mine');  -- refused: no such dish
select count(*) as not_bs_ident from ta_dish_ident_status(array[:'sent']::uuid[]);
reset role; set role service_role;
select ta_dish_ident(:'sent', '{"tag":"DT-0001","dish":"Cacio e pepe","status":"might_need_edits","items":[{"name":"pecorino","kind":"ingredient","status":"identified"}]}', 1) as ident1;
select ta_dish_ident(:'sent', '{"dish":"older"}', 1) as same_rev_kept;
select words from ta_dish_comments_take(10);
select count(*) as taken_once from ta_dish_comments_take(10);
reset role;
delete from public.ta_dish_comments;  -- refused: never deleted
set role authenticated; select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select ident->>'dish' as dish, ident_rev, comments from ta_dish_ident_status(array[:'sent']::uuid[]);
