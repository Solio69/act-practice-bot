create temporary table act_favorite_browser_case (
  actor_id bigint not null,
  other_id bigint not null,
  test_deck text not null,
  original_deck text not null,
  first_id text not null,
  second_id text not null,
  draw_category text not null
) on commit drop;

insert into act_favorite_browser_case values
  (9000000000000225, 9000000000000226, 'test', 'original', 'Z24', 'Z25', 'engagement');

insert into public.act_cards (deck_id, id, title, category, storage_path) values
  ('test', 'Z24', 'Synthetic Browser First', 'openness', 'test/Z24/' || repeat('a', 64) || '.png'),
  ('test', 'Z25', 'Synthetic Browser Second', 'awareness', 'test/Z25/' || repeat('b', 64) || '.png'),
  ('test', 'Z26', 'Synthetic Browser Active', 'engagement', 'test/Z26/' || repeat('c', 64) || '.png'),
  ('original', 'Z24', 'Synthetic Original Browser First', 'openness', 'original/Z24/' || repeat('d', 64) || '.png'),
  ('original', 'Z25', 'Synthetic Original Browser Second', 'awareness', 'original/Z25/' || repeat('e', 64) || '.png');

grant select on pg_temp.act_favorite_browser_case to service_role;
