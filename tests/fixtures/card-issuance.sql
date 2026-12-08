create temporary table act_issuance_test_case (
  user_id bigint not null,
  other_user_id bigint not null,
  deck_id text not null,
  other_deck_id text not null,
  category text not null,
  first_update bigint not null,
  second_update bigint not null,
  empty_update bigint not null,
  first_card jsonb not null,
  initial_remaining jsonb not null,
  remaining_after_first jsonb not null,
  other_deck_remaining jsonb not null,
  replacement_category text not null,
  replacement_path text not null,
  added_card jsonb not null,
  remaining_after_import jsonb not null
) on commit drop;

insert into act_issuance_test_case values (
  9000000000000031, 9000000000000032, 'test', 'original', 'awareness',
  201, 202, 203,
  jsonb_build_object(
    'deck_id', 'test', 'id', 'Z03', 'category', 'awareness',
    'storage_path', 'test/Z03/' || repeat('c', 64) || '.png'
  ),
  '{"openness":2,"awareness":1,"engagement":1}',
  '{"openness":2,"awareness":0,"engagement":1}',
  '{"openness":0,"awareness":1,"engagement":0}',
  'engagement', 'test/Z03/' || repeat('f', 64) || '.png',
  jsonb_build_object(
    'id', 'Z05', 'title', 'Synthetic Imported Awareness',
    'category', 'awareness', 'storage_path', 'test/Z05/' || repeat('a', 64) || '.png'
  ),
  '{"openness":2,"awareness":1,"engagement":2}'
);

insert into public.act_cards (deck_id, id, title, category, storage_path) values
  ('test', 'Z01', 'Synthetic Opening 1', 'openness', 'test/Z01/' || repeat('a', 64) || '.png'),
  ('test', 'Z02', 'Synthetic Opening 2', 'openness', 'test/Z02/' || repeat('b', 64) || '.png'),
  ('test', 'Z03', 'Synthetic Awareness', 'awareness', 'test/Z03/' || repeat('c', 64) || '.png'),
  ('test', 'Z04', 'Synthetic Engagement', 'engagement', 'test/Z04/' || repeat('d', 64) || '.png'),
  ('original', 'Z03', 'Synthetic Original Awareness', 'awareness',
    'original/Z03/' || repeat('e', 64) || '.png');

create temporary table act_issuance_invalid_requests (
  scenario text primary key,
  user_id bigint,
  deck_id text,
  update_id bigint,
  category text,
  invalid_read boolean not null
) on commit drop;

insert into act_issuance_invalid_requests values
  ('missing user', null, 'test', 301, null, true),
  ('zero user', 0, 'test', 301, null, true),
  ('missing deck', 9000000000000031, null, 301, null, true),
  ('unknown deck', 9000000000000031, 'other', 301, null, true),
  ('missing update', 9000000000000031, 'test', null, null, false),
  ('negative update', 9000000000000031, 'test', -1, null, false),
  ('unknown category', 9000000000000031, 'test', 301, 'other', false);
