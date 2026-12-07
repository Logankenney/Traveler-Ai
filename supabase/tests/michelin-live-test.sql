-- Michelin Guide live pack: run after local-stand-in.sql and the migrations (see rules-test.sql)
\set ON_ERROR_STOP 0
set role anon;
select ta_michelin_put('{"rows":[]}');      -- refused: service key only
reset role; set role service_role;
select ta_michelin_put('{"updated":"2026-12-07","sources":[],"rows":[["Arpège",3,0,"Paris","France",48.85575,2.31701,"Creative",1]]}');
select ta_michelin_put('{"updated":"2026-12-07","sources":[],"rows":[["Arpège",3,0,"Paris","France",48.85575,2.31701,"Creative",1],["Kei",3,0,"Paris","France",48.86435,2.34217,"Modern Cuisine",1]]}');
select ta_michelin_put('{"rows":"x"}');     -- refused: rows must be a list
reset role; set role anon;
select rev, rows, pack->'rev' as pack_rev from ta_michelin_pack;   -- 2, 2, 2
select count(*) from ta_michelin_history;   -- refused: not readable
reset role;
delete from ta_michelin_pack;               -- refused: never delete
