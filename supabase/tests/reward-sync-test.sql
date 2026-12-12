-- reward sync (20261212100000_reward_sync.sql): run after local-stand-in.sql and every migration
\set ON_ERROR_STOP 0
insert into auth.users (id, email) values ('aaaaaaaa-0000-0000-0000-0000000000a1','a1@x.com'),('bbbbbbbb-0000-0000-0000-0000000000b2','b2@x.com') on conflict do nothing;
create or replace function as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); end $$;
grant execute on function as_user(text) to anon, authenticated;
-- the sync function writes with the service key: a link, an AwardWallet row
reset role;
insert into ta_reward_links (owner, profile_id, provider, state, ext_user, linked_at) values ('aaaaaaaa-0000-0000-0000-0000000000a1', 'me', 'awardwallet', 'linked', '12345', now());
insert into ta_rewards (owner, profile_id, id, kind, name, cat, tier, bal, unit, src, ext_id, synced_at) values ('aaaaaaaa-0000-0000-0000-0000000000a1', 'me', 'aw-77', 'reward', 'Hilton Honors', 'Hotels', 'Diamond', 182450, 'points', 'awardwallet', 'aw:77', now());
insert into ta_rewards (owner, profile_id, id, kind, name, src) values ('aaaaaaaa-0000-0000-0000-0000000000a1', 'me', 'x1', 'reward', 'Bad', 'scraped');                 -- refused: unknown source
insert into ta_rewards (owner, profile_id, id, kind, name, ext_id) values ('aaaaaaaa-0000-0000-0000-0000000000a1', 'me', 'x2', 'reward', 'Dup', 'aw:77');                  -- refused: same account twice
insert into ta_reward_links (owner, profile_id, provider) values ('aaaaaaaa-0000-0000-0000-0000000000a1', 'kid', 'plaid');                                                -- refused: unknown provider
set role authenticated;
select as_user('aaaaaaaa-0000-0000-0000-0000000000a1');
select 'links direct read (expect permission denied)', count(*) from ta_reward_links;
select 'log direct read (expect permission denied)', count(*) from ta_reward_sync_log;
select 'state', (ta_reward_sync_state('me') -> 'links' -> 0 ->> 'state') as link_state, jsonb_array_length(ta_reward_sync_state('me') -> 'rows') as rows_synced,
       ta_reward_sync_state('me') -> 'links' -> 0 ? 'ext_user' as ext_user_shown;
select ta_rewards_put('me', '[{"id":"m1","kind":"reward","name":"World of Hyatt","bal":"31000","unit":"points"}]');
select 'email import', ta_rewards_from_email('me', array['m1', 'aw-77'], array['World of Hyatt']);          -- 1: the AwardWallet row keeps its source
select 'sources (expect aw-77=awardwallet,m1=email)', string_agg((x ->> 'id') || '=' || (x ->> 'src'), ',' order by x ->> 'id') from jsonb_array_elements(ta_reward_sync_state('me') -> 'rows') x;
select 'traveller edit keeps source', ta_rewards_put('me', '[{"id":"aw-77","kind":"reward","name":"Hilton Honors","tier":"Diamond","bal":"190000","unit":"points"}]');
select 'log take as traveller (expect permission denied)', count(*) from ta_reward_sync_log_take(10);
select as_user('bbbbbbbb-0000-0000-0000-0000000000b2');
select 'other traveller sees (expect 0 0)', jsonb_array_length(ta_reward_sync_state('me') -> 'links'), jsonb_array_length(ta_reward_sync_state('me') -> 'rows');
select 'other traveller email import of a''s row (expect 0)', ta_rewards_from_email('me', array['m1'], array['x']);
reset role;
select 'after', id, src, bal from ta_rewards where owner = 'aaaaaaaa-0000-0000-0000-0000000000a1' order by id;
select 'take', count(*) from ta_reward_sync_log_take(10);
select 'take again (expect 0)', count(*) from ta_reward_sync_log_take(10);
delete from ta_reward_links;                                                                                                       -- refused: never delete
update ta_reward_links set state = 'unlinked';
select 'unlinked, still there', count(*) from ta_reward_links;
