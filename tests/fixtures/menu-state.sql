create temporary table act_menu_test_starts (
  step integer primary key,
  telegram_user_id bigint not null,
  deck_id text not null,
  update_id bigint not null,
  is_first_start boolean not null
) on commit drop;

insert into act_menu_test_starts values
  (1, 9000000000000011, 'test', 101, true),
  (2, 9000000000000011, 'test', 102, false),
  (3, 9000000000000011, 'test', 101, true),
  (4, 9000000000000011, 'original', 103, true),
  (5, 9000000000000011, 'test', 104, false),
  (6, 9000000000000012, 'test', 105, true);

create temporary table act_menu_test_reset (
  telegram_user_id bigint not null,
  deck_id text not null,
  first_start_update_id bigint not null,
  other_user_id bigint not null,
  other_deck_id text not null,
  unknown_version uuid not null
) on commit drop;

insert into act_menu_test_reset values
  (9000000000000011, 'test', 101, 9000000000000012, 'original',
    '00000000-0000-0000-0000-000000000000');

create temporary table act_menu_test_blocked_roles (
  role_name name primary key
) on commit drop;

insert into act_menu_test_blocked_roles values ('anon'), ('authenticated');
