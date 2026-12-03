create temporary table act_card_reset_cases (
  deck_id text primary key,
  other_deck_id text not null,
  user_id bigint not null,
  peer_id bigint not null,
  unregistered_user_id bigint not null,
  first_start_update bigint not null,
  full_stock jsonb not null,
  after_aware_draw jsonb not null
) on commit drop;

insert into act_card_reset_cases
select deck_id, other_deck_id, 9000000000000061, 9000000000000062, 9000000000000063, 801,
  '{"openness":2,"awareness":1,"engagement":1}'::jsonb,
  '{"openness":2,"awareness":0,"engagement":1}'::jsonb
from (values ('original', 'test'), ('test', 'original')) as decks(deck_id, other_deck_id);

insert into public.act_cards (deck_id, id, title, category, storage_path)
select deck.deck_id, card.id, card.title, card.category,
  deck.deck_id || '/' || card.id || '/' || repeat(card.digest, 64) || '.png'
from pg_temp.act_card_reset_cases as deck
cross join (values
  ('Z01', 'Synthetic Opening 1', 'openness', 'a'),
  ('Z02', 'Synthetic Opening 2', 'openness', 'b'),
  ('Z03', 'Synthetic Awareness', 'awareness', 'c'),
  ('Z04', 'Synthetic Engagement', 'engagement', 'd')
) as card(id, title, category, digest);
