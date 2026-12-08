-- Instagram post sync: run after local-stand-in.sql and the migrations (all but the two bucket ones; see rules-test.sql)
\set ON_ERROR_STOP 0
insert into auth.users (id, email) values ('aaaaaaaa-0000-0000-0000-000000000001','owner@x.com'),('bbbbbbbb-0000-0000-0000-000000000002','b@x.com');
insert into public.ta_admins (user_id) values ('aaaaaaaa-0000-0000-0000-000000000001');
create or replace function as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); end $$;
grant execute on function as_user(text) to anon, authenticated;
set role authenticated;
select as_user('bbbbbbbb-0000-0000-0000-000000000002');
select ta_profile_publish('bee', '{"name":"Bee"}', '{"name":"Bee"}', 'me');
select ta_social_put('me', 't1', array['bbbbbbbb-0000-0000-0000-000000000002/x1-ab.jpg'], 'Hi'); -- refused: not an admin
select * from ta_social_mine(); -- refused: not an admin
select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select ta_profile_publish('owner', '{"name":"Owner"}', '{"name":"Owner"}', 'me');
select ta_social_put('me', 't1', array['bbbbbbbb-0000-0000-0000-000000000002/x1-ab.jpg'], 'Not my folder'); -- refused
select ta_social_put('me', 't1', array['aaaaaaaa-0000-0000-0000-000000000001/x1-ab.png'], 'Not a jpg'); -- refused
select ta_social_put('me', 't1', array['aaaaaaaa-0000-0000-0000-000000000001/x1-ab.jpg'], 'card 4111 1111 1111 1111'); -- refused
select ta_social_put('me', 't1', array['aaaaaaaa-0000-0000-0000-000000000001/x1-ab.jpg'], (select string_agg('#t' || g, ' ') from generate_series(1, 31) g)); -- refused: 31 hashtags
select ta_social_put('me', 't1', array['aaaaaaaa-0000-0000-0000-000000000001/x1-ab.jpg'], repeat('x', 2201)); -- refused: too long
select ta_social_put('me', 'kyoto', array['aaaaaaaa-0000-0000-0000-000000000001/x1-ab.jpg'], 'Kyoto: 9 days, 7 places #Kyoto #TravelerAi', 'Map of Kyoto', 'route') is not null as queued;
select ta_social_put('me', 'nara', array['aaaaaaaa-0000-0000-0000-000000000001/x2-cd.jpg'], 'Nara #Nara', '', 'numbers') is not null as queued_second;
select count(*) as direct_read from ta_social_posts; -- refused: no direct read
select * from ta_social_take(5); -- refused: service key only
select kind, caption, (taken is null) as waiting from ta_social_mine() order by queued;
select ta_social_withdraw((select id from ta_social_mine() where trip = 'nara')) as withdrawn;
reset role; set role service_role;
select account, kind, media, caption, template from ta_social_take(5); -- only kyoto: nara was withdrawn
select count(*) as nothing_left from ta_social_take(5);
reset role;
select id as pid from public.ta_social_posts where trip = 'kyoto' \gset
set role service_role;
select ta_social_card(:'pid', 'ap_0123456789ab') as carded;
select ta_social_mark(:'pid', 'published', '1789', 'https://www.instagram.com/p/abc/') as published_before_approval; -- false
select ta_social_mark(:'pid', 'approved') as approved;
select ta_social_mark(:'pid', 'published', '17890000000000000', 'https://www.instagram.com/p/Cxyz123/') as published;
select ta_social_mark(:'pid', 'failed', '', '', 'late') as failed_after_publish; -- false
select ta_social_mark(:'pid', 'nonsense'); -- refused
reset role; set role authenticated; select as_user('aaaaaaaa-0000-0000-0000-000000000001');
select trip, approved, published is not null as posted, permalink, withdrawn is not null as withdrawn from ta_social_mine() order by queued;
select ta_social_withdraw(:'pid') as withdraw_after_post; -- false
reset role;
delete from ta_social_posts; -- refused by trigger
select count(*) as kept from ta_social_posts;
