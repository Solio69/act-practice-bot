create temporary table act_deck_access_test_case (
  actor_id bigint not null,
  disabled_id bigint not null,
  absent_id bigint not null,
  legacy_id bigint not null,
  original text not null,
  test text not null,
  category text not null,
  full_stock jsonb not null,
  after_draw jsonb not null
) on commit drop;

insert into act_deck_access_test_case values (
  9000000000000071, 9000000000000072, 9000000000000073, 9000000000000074,
  'original', 'test', 'awareness',
  '{"openness":1,"awareness":1,"engagement":1}',
  '{"openness":1,"awareness":0,"engagement":1}'
);

insert into public.act_cards (deck_id, id, title, category, storage_path)
select deck.deck_id, card.id, card.title, card.category,
  deck.deck_id || '/' || card.id || '/' || repeat(card.digest, 64) || '.png'
from (values ('original'), ('test')) as deck(deck_id)
cross join (values
  ('Z01', 'Synthetic Opening', 'openness', 'a'),
  ('Z02', 'Synthetic Awareness', 'awareness', 'b'),
  ('Z03', 'Synthetic Engagement', 'engagement', 'c')
) as card(id, title, category, digest);
