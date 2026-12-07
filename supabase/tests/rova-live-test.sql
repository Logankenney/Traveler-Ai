-- Rova Live mailbox and answer pack: run after local-stand-in.sql and the migrations (see rules-test.sql)
\set ON_ERROR_STOP 0
insert into auth.users (id, email) values ('aaaaaaaa-0000-0000-0000-000000000001','a@x.com'),('bbbbbbbb-0000-0000-0000-000000000002','b@x.com');
create or replace function as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); end $$;
grant execute on function as_user(text) to anon, authenticated;
set role authenticated;
select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select ta_profile_publish('alice', '{"name":"Alice"}', '{"name":"Alice"}', 'me');
select ta_rova_ask('me', 'what should I eat in Lisbon?', 'Trip Lisbon: Lisbon, 2027-05-10 to 2027-05-17') is not null as asked;
select ta_rova_ask('me', 'x', 'card 4111 1111 1111 1111');  -- refused
select ta_rova_ask('nope', 'x', '');  -- refused
select count(*) as mine from ta_rova_questions;  -- no direct read
select * from ta_rova_take(5); -- refused
reset role; set role service_role;
select question, length(context) from ta_rova_take(5);
select ta_rova_put((select id from public.ta_rova_questions limit 1), 'Try a pastel de nata.', 'ra_0123456789abcd', 'model', 'places', true);
reset role; set role authenticated; select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select * from ta_rova_reply((select id from public.ta_rova_questions limit 1));
reset role;
select id as qid from public.ta_rova_questions limit 1 \gset
set role service_role;
select ta_rova_put(:'qid', 'Try a pastel de nata.', 'ra_0123456789abcd', 'model', 'places', true);
reset role; set role authenticated; select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select * from ta_rova_reply(:'qid');
select ta_rova_vote(:'qid', 1::smallint);
select as_user('bbbbbbbb-0000-0000-0000-000000000002');
select * from ta_rova_reply(:'qid');   -- nothing: not B's
select ta_rova_vote(:'qid', -1::smallint);  -- false
reset role; set role service_role;
select * from ta_rova_votes(10);
select * from ta_rova_votes(10); -- empty now
reset role; set role anon;
select count(*) from ta_rova_answers;
reset role;
delete from ta_rova_questions;  -- refused by trigger
