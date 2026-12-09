create temporary table act_users_case (
  actor_id bigint not null,
  legacy_actor_id bigint not null,
  card_id text not null,
  test_start_id bigint not null,
  original_start_id bigint not null,
  draw_id bigint not null,
  reset_id bigint not null
) on commit drop;

insert into act_users_case values (
  9000000000000251, 9000000000000252, 'Z45', 10, 11, 12, 13
);

insert into public.act_cards (deck_id, id, title, category, storage_path)
select deck.id, fixture.card_id, 'Synthetic Account Card', 'openness',
  deck.id || '/' || fixture.card_id || '/' || repeat('a',64) || '.png'
from pg_temp.act_users_case as fixture
cross join (values ('test'),('original')) as deck(id);
