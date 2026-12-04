create temporary table act_deck_cycle_cases (
  deck_id text not null,
  other_deck_id text not null,
  user_id bigint not null,
  peer_id bigint not null,
  first_update bigint not null,
  finish_category text,
  precedes_cycle jsonb not null,
  full_stock jsonb not null,
  after_fresh_draw jsonb not null,
  last_card_id text not null,
  next_card_id text not null,
  primary key (deck_id, user_id)
) on commit drop;

insert into act_deck_cycle_cases
select deck_id, other_deck_id, user_id, 9000000000000053, 501, finish_category,
  '{"openness":0,"awareness":0,"engagement":1}'::jsonb,
  '{"openness":2,"awareness":1,"engagement":1}'::jsonb,
  '{"openness":2,"awareness":0,"engagement":1}'::jsonb, 'Z04', 'Z03'
from (values ('original', 'test'), ('test', 'original')) as decks(deck_id, other_deck_id)
cross join (values (9000000000000051, null), (9000000000000052, 'engagement'))
  as modes(user_id, finish_category);

insert into public.act_cards (deck_id, id, title, category, storage_path)
select deck.deck_id, card.id, card.title, card.category,
  deck.deck_id || '/' || card.id || '/' || repeat(card.digest, 64) || '.png'
from (select distinct deck_id from pg_temp.act_deck_cycle_cases) as deck
cross join (values
  ('Z01', 'Synthetic Opening 1', 'openness', 'a'),
  ('Z02', 'Synthetic Opening 2', 'openness', 'b'),
  ('Z03', 'Synthetic Awareness', 'awareness', 'c'),
  ('Z04', 'Synthetic Engagement', 'engagement', 'd')
) as card(id, title, category, digest);
