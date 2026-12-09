create temporary table act_favorite_test_case (
  actor_id bigint not null,
  other_id bigint not null,
  test_deck text not null,
  original_deck text not null,
  card_id text not null,
  next_card_id text not null,
  missing_id text not null,
  draw_category text not null
) on commit drop;

insert into act_favorite_test_case values
  (9000000000000221, 9000000000000222, 'test', 'original', 'Z20', 'Z21', 'Z22', 'awareness');

insert into public.act_cards (deck_id, id, title, category, storage_path) values
  ('test', 'Z20', 'Synthetic Favorite', 'openness', 'test/Z20/' || repeat('a', 64) || '.png'),
  ('test', 'Z21', 'Synthetic Active', 'awareness', 'test/Z21/' || repeat('b', 64) || '.png'),
  ('original', 'Z20', 'Synthetic Original Favorite', 'openness', 'original/Z20/' || repeat('c', 64) || '.png');

grant select on pg_temp.act_favorite_test_case to service_role;

create temporary table act_favorite_order_case (
  earlier_add bigint not null,
  later_remove bigint not null,
  earlier_other_card bigint not null,
  first_after_idle bigint not null,
  expired_at timestamptz not null
) on commit drop;

insert into act_favorite_order_case values (101, 102, 100, 8, '-infinity');
grant select on pg_temp.act_favorite_order_case to service_role;
