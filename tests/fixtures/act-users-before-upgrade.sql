create temporary table act_users_upgrade_case (
  allowed_id bigint not null,
  disabled_id bigint not null,
  menu_id bigint not null,
  progress_id bigint not null,
  favorite_id bigint not null,
  action_id bigint not null,
  restart_id bigint not null,
  card_id text not null,
  old_table oid not null
) on commit drop;

insert into act_users_upgrade_case values (
  9000000000000260, 9000000000000261, 9000000000000262, 9000000000000263,
  9000000000000264, 9000000000000265, 9000000000000266, 'Z46',
  'public.act_deck_access'::regclass
);

insert into public.act_cards (deck_id, id, title, category, storage_path)
select deck.id, fixture.card_id, 'Synthetic Previous Card', 'openness',
  deck.id || '/' || fixture.card_id || '/' || repeat('a',64) || '.png'
from pg_temp.act_users_upgrade_case as fixture
cross join (values ('test'),('original')) as deck(id);

insert into public.act_deck_access (telegram_user_id, use_original_deck)
select allowed_id, true from pg_temp.act_users_upgrade_case
union all select disabled_id, false from pg_temp.act_users_upgrade_case;

insert into public.act_menu_entries (telegram_user_id, deck_id, first_start_update_id)
select menu_id, 'test', 31 from pg_temp.act_users_upgrade_case;

insert into public.act_card_progress (telegram_user_id, deck_id, active_card_id)
select progress_id, deck.id, card_id from pg_temp.act_users_upgrade_case
cross join (values ('test'),('original')) as deck(id);

insert into public.act_issued_cards (telegram_user_id, deck_id, card_id)
select progress_id, 'original', card_id from pg_temp.act_users_upgrade_case;
insert into public.act_card_draw_receipts (telegram_user_id, deck_id, update_id)
select progress_id, 'original', 32 from pg_temp.act_users_upgrade_case;
insert into public.act_card_reset_receipts (telegram_user_id, deck_id, update_id)
select progress_id, 'test', 33 from pg_temp.act_users_upgrade_case;
insert into public.act_card_favorites (telegram_user_id, deck_id, card_id)
select favorite_id, 'test', card_id from pg_temp.act_users_upgrade_case;
insert into public.act_deck_action_receipts (telegram_user_id, deck_id, update_id, action)
select action_id, 'original', 34, 'start' from pg_temp.act_users_upgrade_case;
insert into public.act_card_category_restart_receipts (telegram_user_id, deck_id, update_id, restored_count)
select restart_id, 'test', 35, 1 from pg_temp.act_users_upgrade_case;

create temporary view act_users_upgrade_state as
select 'menu' as source, to_jsonb(entry) as row_data from public.act_menu_entries as entry
union all select 'progress', to_jsonb(progress) from public.act_card_progress as progress
union all select 'issued', to_jsonb(issued) from public.act_issued_cards as issued
union all select 'favorite', to_jsonb(favorite) from public.act_card_favorites as favorite
union all select 'action', to_jsonb(receipt) from public.act_deck_action_receipts as receipt
union all select 'draw', to_jsonb(receipt) from public.act_card_draw_receipts as receipt
union all select 'restart', to_jsonb(receipt) from public.act_card_category_restart_receipts as receipt
union all select 'reset', to_jsonb(receipt) from public.act_card_reset_receipts as receipt;

create temporary table act_users_upgrade_snapshot on commit drop as
select * from pg_temp.act_users_upgrade_state;
