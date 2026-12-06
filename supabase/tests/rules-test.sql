\set ON_ERROR_STOP 0
insert into auth.users (id, email, raw_user_meta_data) values ('aaaaaaaa-0000-0000-0000-000000000001','a@x.com','{"first_name":"Alice","last_name":"Smith"}'),('bbbbbbbb-0000-0000-0000-000000000002','b@x.com',null),('cccccccc-0000-0000-0000-000000000003','c@x.com',null);
create or replace function as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); end $$;
grant execute on function as_user(text) to anon, authenticated;
set role authenticated;
-- A: two profiles, publish handles, push a log
select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select ta_profile_publish('alice', '{"name":"Alice"}', '{"name":"Alice","home":"Boston"}', 'me', '{"trips":"friends","upcoming":"private"}');
select ta_profile_publish('alice_kid', '{"name":"Kid"}', '{"name":"Kid"}', 'kid-1');
select ta_profile_publish('admin', '{}', '{}', 'x');   -- refused
select ta_sync_push('me', '[{"kind":"trips","id":"t1","rec":{"id":"t1","name":"Lisbon","destination":"Lisbon","start":"2025-05-10","end":"2025-05-17","updated":"2025-05-01T00:00:00Z"}},
 {"kind":"trips","id":"t2","rec":{"id":"t2","name":"Tokyo","destination":"Tokyo","start":"2027-04-01","end":"2027-04-10"}},
 {"kind":"trips","id":"t3","rec":{"id":"t3","name":"Secret","destination":"Paris","start":"2025-01-01","end":"2025-01-03","visibility":"private"}},
 {"kind":"legs","id":"l1","rec":{"id":"l1","tripId":"t1","mode":"flight","from":"BOS","to":"LIS","depart":"2025-05-10","ref":"ABC123"}},
 {"kind":"items","id":"i1","rec":{"id":"i1","tripId":"t1","category":"hotel","name":"Hotel","notes":"paid with 4111 1111 1111 1111"}},
 {"kind":"items","id":"i2","rec":{"id":"i2","tripId":"t1","category":"hotel","passportNumber":"X1"}},
 {"kind":"items","id":"i3","rec":{"id":"i3","tripId":"t1","category":"food","name":"Pasteis","co2kg":"3"}},
 {"kind":"items","id":"i4","rec":{"id":"i4","tripId":"t1","category":"food","name":"Dinner","cost":"40"}}]');
-- older copy must not overwrite
select ta_sync_push('me', '[{"kind":"trips","id":"t1","rec":{"id":"t1","name":"OLD","updated":"2024-01-01T00:00:00Z"}}]');
select rec->>'name' as t1_name from ta_records where id='t1';
-- B: profile, friend request to alice, check what B sees
select as_user('bbbbbbbb-0000-0000-0000-000000000002');
select ta_profile_publish('bob', '{"name":"Bob"}', '{"name":"Bob"}');
select ta_profile_publish('alice', '{}', '{}', 'other');   -- taken
select 'B sees records (expect 0)', count(*) from ta_records;
select 'B card of alice before friends', ta_traveler_card('alice');
select 'B trips of alice before friends (expect 0)', count(*) from ta_traveler_trips('alice');
select ta_friend_request('alice');
select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select * from ta_my_friends();
select ta_friend_respond('bob', true);
select as_user('bbbbbbbb-0000-0000-0000-000000000002');
select 'B card of alice as friend', ta_traveler_card('alice');
select 'B trips of alice as friend (expect Lisbon only; Tokyo upcoming private, Secret private)', * from ta_traveler_trips('alice');
-- B attacks
insert into ta_records (owner, profile_id, kind, id, rec) values ('aaaaaaaa-0000-0000-0000-000000000001','me','legs','x1','{"tripId":"t1"}');
update ta_records set rec='{"name":"hacked"}' where id='t1';
select 'B direct profiles (expect only own)', count(*) from ta_travel_profiles;
update ta_travel_profiles set handle='zzz';
insert into ta_trip_members values ('aaaaaaaa-0000-0000-0000-000000000001','me','t1',(select uid from ta_travel_profiles limit 1),'editor');
select ta_access_report(30);
select ta_admin_roster();
-- A shares t1 with bob as editor, assigns leg l1 to kid-1 and bob
select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select ta_trip_share('me','t1','bob','editor');
select ta_assign('me','legs','l1','kid-1');
select ta_assign('me','legs','l1','@bob','traveler');
select ta_assign('me','trips','t2','@carol');  -- no such
select as_user('bbbbbbbb-0000-0000-0000-000000000002');
select 'B sees shared (expect t1,l1,i4)', kind, id from ta_records order by 1,2;
select ta_sync_push('me', '[{"kind":"items","id":"b1","rec":{"id":"b1","tripId":"t1","category":"food","name":"Bob lunch","by":"me","byName":"Bob"}}]', 'aaaaaaaa-0000-0000-0000-000000000001');
select ta_sync_push('me', '[{"kind":"trips","id":"t1","rec":{"id":"t1","name":"Bob renames"}}]', 'aaaaaaaa-0000-0000-0000-000000000001');
select 'shared with B', how, role, from_handle, kind, id from ta_shared_with_me();
-- C: stranger
select as_user('cccccccc-0000-0000-0000-000000000003');
select 'C sees (expect 0)', count(*) from ta_records;
select 'C card of alice (public)', ta_traveler_card('alice');
select 'C trips of alice (expect 0, trips=friends)', count(*) from ta_traveler_trips('alice');
select 'C find', * from ta_find_travelers('al');
-- invites
select as_user('aaaaaaaa-0000-0000-0000-000000000001');
create temp table tok as select * from ta_invite_create('me','t2','c@x.com','viewer');
select as_user('cccccccc-0000-0000-0000-000000000003');
select ta_invite_peek((select token from tok));
select ta_invite_accept((select token from tok));
select 'C sees after invite (expect t2)', kind, id from ta_records;
select ta_invite_accept((select token from tok), 'other');  -- already used
-- anon
reset role; set role anon; select as_user('');
select 'anon card', ta_traveler_card('alice');
select ta_handle_free('alice'), ta_handle_free('newname');
select count(*) from ta_records;
select ta_sync_pull();
reset role; set role authenticated;
-- export / delete
select as_user('bbbbbbbb-0000-0000-0000-000000000002');
select jsonb_array_length(ta_export_me()->'records') as b_own_records;
select ta_archive_me('nope');
select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select 'A pull', count(*) from ta_sync_pull();
insert into ta_access (profile, event, page) values ('me','page','app');
select ta_access_report(30);
reset role;
insert into ta_admins values ('aaaaaaaa-0000-0000-0000-000000000001');
set role authenticated; select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select * from ta_access_report(30);
select 'roster', member_key ~ '^TA-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$' as key_ok, first_name, last_name, email, profile, traveler_id, days_accessed, dates_accessed from ta_admin_roster();
select 'access log', count(*) from ta_admin_access_log();
select ta_friend_respond('bob', false);
select 'A friends after ending bob', count(*) from ta_my_friends();
delete from ta_records where id = 't1';
select ta_sync_push('me', '[{"kind":"items","id":"i4","deleted":true,"rec":{"id":"i4","updated":"2030-01-01T00:00:00Z"}}]');
select 'tombstone keeps content', deleted, rec->>'name' from ta_records where id = 'i4';
select ta_archive_me('archive my account');
select 'me after archive', ta_me()->>'archived' is not null;
select as_user('cccccccc-0000-0000-0000-000000000003');
select 'C finds alice after archive (expect 0)', count(*) from ta_find_travelers('al');
select 'C card of alice after archive (expect null)', ta_traveler_card('alice');
reset role;
delete from ta_records;
delete from auth.users where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select 'after attempts', (select count(*) from ta_records), (select count(*) from ta_travel_profiles), (select count(*) from ta_friendships), (select count(*) from auth.users);
set role authenticated; select as_user('aaaaaaaa-0000-0000-0000-000000000001'); select ta_restore_me();
select as_user('cccccccc-0000-0000-0000-000000000003'); select 'C finds alice after restore', count(*) from ta_find_travelers('al');
-- votes and splits (fresh users)
reset role;
insert into auth.users (id, email) values ('dddddddd-0000-0000-0000-000000000004','d@x.com'),('eeeeeeee-0000-0000-0000-000000000005','e@x.com'),('ffffffff-0000-0000-0000-000000000006','f@x.com');
set role authenticated;
select as_user('dddddddd-0000-0000-0000-000000000004'); select ta_profile_publish('dana', '{}', '{}');
select ta_sync_push('me', '[{"kind":"trips","id":"T","rec":{"id":"T","name":"Rome","start":"2027-06-01"}},
 {"kind":"items","id":"A1","rec":{"id":"A1","tripId":"T","category":"activity","name":"Colosseum","cost":"90","currency":"EUR","paidBy":"@dana","split":[{"who":"@dana"},{"who":"@erin"},{"who":"Sam"}]}},
 {"kind":"items","id":"A2","rec":{"id":"A2","tripId":"T","category":"activity","name":"Vatican"}}]');
select as_user('eeeeeeee-0000-0000-0000-000000000005'); select ta_profile_publish('erin', '{}', '{}');
select as_user('dddddddd-0000-0000-0000-000000000004'); select ta_trip_share('me','T','erin','viewer');
select ta_vote('me','T','A1',1,'yes!');
select as_user('eeeeeeee-0000-0000-0000-000000000005');
select ta_vote('me','T','A1',1,'', 'me', 'dddddddd-0000-0000-0000-000000000004'); select ta_vote('me','T','A2',-1,'', 'me', 'dddddddd-0000-0000-0000-000000000004');
select 'votes seen by erin', * from ta_trip_votes('me','T','dddddddd-0000-0000-0000-000000000004');
select ta_sync_push('me', '[{"kind":"settles","id":"S1","rec":{"id":"S1","tripId":"T","from":"@erin","to":"@dana","amount":"30","currency":"EUR"}}]', 'dddddddd-0000-0000-0000-000000000004');  -- viewer: refused
select as_user('ffffffff-0000-0000-0000-000000000006');
select ta_vote('me','T','A1',-1,'', 'me', 'dddddddd-0000-0000-0000-000000000004');  -- stranger: refused
select 'stranger sees votes (expect 0)', count(*) from ta_trip_votes('me','T','dddddddd-0000-0000-0000-000000000004');
select as_user('dddddddd-0000-0000-0000-000000000004');
select 'balances before settle', * from ta_trip_balances('me','T');
select ta_sync_push('me', '[{"kind":"settles","id":"S1","rec":{"id":"S1","tripId":"T","from":"@erin","to":"@dana","amount":"30","currency":"EUR"}}]');
select 'balances after settle', * from ta_trip_balances('me','T');
-- search by handle, name or profile features, only through the card the searcher may see (12-06 12:16Z)
select as_user('dddddddd-0000-0000-0000-000000000004');
select ta_profile_publish('dana', '{"n":"Dana Rivers","b":"Gelato hunter","cc":["IT"],"ci":["Rome"]}', '{"n":"Dana Rivers","hc":"Naples","cc":["IT"],"ci":["Rome"]}', 'me', '{"home":"friends"}');
select as_user('ffffffff-0000-0000-0000-000000000006');
select 'stranger searches a name (expect dana, Name)', handle, why from ta_search_travelers('rivers');
select 'stranger searches a handle (expect dana, Handle)', handle, why from ta_search_travelers('dan');
select 'stranger searches a country (expect dana)', handle, why from ta_search_travelers('Italy', '{IT}');
select 'stranger searches a city (expect dana)', handle, why from ta_search_travelers('rome');
select 'stranger searches a friends-only home city (expect 0)', count(*) from ta_search_travelers('naples');
select 'one letter (expect 0)', count(*) from ta_search_travelers('d');
select 'wildcards are plain text (expect 0)', count(*) from ta_search_travelers('%%');
-- name, handle or location only, alone or combined (12-06 12:25Z)
select 'name and city (expect dana, Name · Handle · Location)', handle, why from ta_search_travelers('dana rome');
select 'name and country (expect dana, Name · Location)', handle, why from ta_search_travelers('rivers italy', '{"",IT}');
select 'name and a city she has not been to (expect 0)', count(*) from ta_search_travelers('dana paris');
select 'bio is not searched (expect 0)', count(*) from ta_search_travelers('gelato');
select 'type-ahead for a city (expect Rome, place)', term, kind from ta_search_suggest('ro');
select 'type-ahead for a name (expect Dana Rivers, name)', term, kind from ta_search_suggest('riv');
select 'type-ahead for a handle (expect @dana, handle)', term, kind from ta_search_suggest('@da');
select 'type-ahead never offers a friends-only home city (expect 0)', count(*) from ta_search_suggest('nap');
select as_user('eeeeeeee-0000-0000-0000-000000000005');
select 'erin, on dana''s trip but not a friend, searches the home city (expect 0)', count(*) from ta_search_travelers('naples');
select as_user('dddddddd-0000-0000-0000-000000000004');
select 'dana never finds herself (expect 0)', count(*) from ta_search_travelers('dana');
reset role; set role anon; select as_user('');
select 'anon searches a name (expect dana, public card only)', handle, why, card ? 'hc' as sees_home from ta_search_travelers('rivers');
select 'anon searches a friends-only home city (expect 0)', count(*) from ta_search_travelers('naples');
select 'anon type-ahead (expect Dana Rivers)', term from ta_search_suggest('dana');
-- Rova's trip tips: only the recommender (service role) writes; a traveller reads and marks their own; no deletes
reset role;   -- the owner stands in for the service role here
select ta_tip_put((select uid from ta_travel_profiles where local_id = 'me' and owner = 'aaaaaaaa-0000-0000-0000-000000000001'), 'How about a week-long train trip to Kyoto? I can help you plan it.', array['Kyoto'], 'wish', 'advanced-v1');
select ta_tip_put((select uid from ta_travel_profiles where local_id = 'me' and owner = 'aaaaaaaa-0000-0000-0000-000000000001'), 'paid 4111 1111 1111 1111');   -- refused: a card number
reset role;
set role authenticated;
select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select 'A tip (expect Kyoto)', tip, places from ta_my_tip('me');
update ta_profile_tips set opened = now();                       -- allowed: marks only
update ta_profile_tips set tip = 'changed';                      -- refused
select ta_tip_put((select uid from ta_travel_profiles where local_id = 'me' and owner = 'aaaaaaaa-0000-0000-0000-000000000001'), 'x');   -- refused: service role only
delete from ta_profile_tips;                                     -- refused
select as_user('bbbbbbbb-0000-0000-0000-000000000002');
select 'B sees A tips (expect 0)', count(*) from ta_profile_tips;
