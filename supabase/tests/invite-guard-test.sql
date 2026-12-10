-- Invite emails guard and the signed-in Google gate (migrations 20261210080000 and 20261210080100). Run after
-- local-stand-in.sql and every migration, on a fresh database. Each line prints what it expects next to what it got.
\set ON_ERROR_STOP 0
insert into auth.users (id, email) values ('aaaaaaaa-0000-0000-0000-0000000000a1','ga@x.com'),('bbbbbbbb-0000-0000-0000-0000000000b2','gb@x.com') on conflict do nothing;
create or replace function as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); end $$;
grant execute on function as_user(text) to anon, authenticated;
set role authenticated;
select as_user('aaaaaaaa-0000-0000-0000-0000000000a1');
select ta_profile_publish('guard_a', '{"n":"Ana evil.com"}', '{"n":"Ana evil.com"}', 'me');
select ta_sync_push('me', '[{"kind":"trips","id":"g1","rec":{"id":"g1","name":"Rome","destination":"Rome","start":"2027-05-01","end":"2027-05-05"}},
 {"kind":"trips","id":"g2","rec":{"id":"g2","name":"Oslo","destination":"Oslo","start":"2027-06-01","end":"2027-06-05"}}]');
-- one sender, same address, same trip twice in a week: the second is refused
select 'first invite (expect 1)', count(*) from ta_invite_create('me', 'g1', 'friend1@example.com');
select 'same trip again (expect error)', count(*) from ta_invite_create('me', 'g1', 'friend1@example.com');
-- a different trip to the same address is fine; the address then has 2 today
select 'other trip (expect 1)', count(*) from ta_invite_create('me', 'g2', 'friend1@example.com');
select 'friend invite, 3rd email today (expect 1)', count(*) from ta_friend_invite_create('me', 'friend1@example.com');
select as_user('bbbbbbbb-0000-0000-0000-0000000000b2');
select ta_profile_publish('guard_b', '{"n":"Ben"}', '{"n":"Ben"}', 'me');
select 'a 4th email to that address from someone else (expect error)', count(*) from ta_friend_invite_create('me', 'FRIEND1@example.com');
-- stop link: anyone holding an invite token can put the address on the list; then nobody can invite it
reset role;
select 'stop with a bad token (expect f)', ta_invite_stop('nope');
set role authenticated;
select as_user('bbbbbbbb-0000-0000-0000-0000000000b2');
select set_config('test.tok', (select token from ta_friend_invite_create('me', 'friend2@example.com')), false);
set role anon;
select 'stop with the link (expect t)', ta_invite_stop(current_setting('test.tok'));
set role authenticated;
select as_user('aaaaaaaa-0000-0000-0000-0000000000a1');
select 'invite a stopped address (expect error)', count(*) from ta_friend_invite_create('me', 'Friend2@Example.com');
select 'travellers cannot read the stop list (expect error)', count(*) from ta_email_optout;
reset role;
select 'stop list cannot be deleted from (expect error)'; delete from ta_email_optout;
select 'stop list rows (expect 1)', count(*) from ta_email_optout;
-- shared daily budget: 50 invite emails a day across every account
insert into ta_friend_invites (owner, profile_id, email, token_hash, created)
  select 'bbbbbbbb-0000-0000-0000-0000000000b2', 'me', 'bulk' || g || '@example.com', extensions.digest('bulk' || g, 'sha256'), now() - interval '1 hour' from generate_series(1, 46) g;
set role authenticated;
select as_user('aaaaaaaa-0000-0000-0000-0000000000a1');
select 'over the shared 50 a day (expect error)', count(*) from ta_friend_invite_create('me', 'someone.new@example.com');
-- peek gives the database's names, which the email function cleans of web addresses
reset role;
select 'peek from (expect the stored name)', ta_friend_invite_peek(current_setting('test.tok')) ->> 'from';
-- Google gate: service role only, 100 a day per account, then the month's stop
set role authenticated;
select 'travellers cannot call ta_google_take_for (expect error)', ta_google_take_for('places_query', 'aaaaaaaa-0000-0000-0000-0000000000a1');
reset role;
set role service_role;
select 'first 100 (expect 100)', count(*) filter (where ok) from (select ta_google_take_for('places_query', 'aaaaaaaa-0000-0000-0000-0000000000a1') ok from generate_series(1, 101)) s;
select '101st refused (expect f)', ta_google_take_for('places_query', 'aaaaaaaa-0000-0000-0000-0000000000a1');
select 'another account still gets one (expect t)', ta_google_take_for('places_query', 'bbbbbbbb-0000-0000-0000-0000000000b2');
select 'no account, no look-up (expect f)', ta_google_take_for('places_query', null);
reset role;
