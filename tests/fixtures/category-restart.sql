create temporary table act_category_restart_cases (
  deck_id text primary key,
  other_deck_id text not null,
  user_id bigint not null,
  other_user_id bigint not null,
  first_update bigint not null,
  openness text not null,
  awareness text not null,
  engagement text not null,
  category_size integer not null,
  exhausted_stock jsonb not null,
  restarted_stock jsonb not null,
  empty_stock jsonb not null
) on commit drop;

insert into act_category_restart_cases
select deck_id, other_deck_id, 9000000000000041, 9000000000000042, 401,
  'openness', 'awareness', 'engagement', 2, '{"openness":0,"awareness":0,"engagement":1}'::jsonb,
  '{"openness":2,"awareness":0,"engagement":1}'::jsonb, '{"openness":0,"awareness":0,"engagement":0}'::jsonb
from (values ('original', 'test'), ('test', 'original')) as decks(deck_id, other_deck_id);

insert into public.act_cards (deck_id, id, title, category, storage_path)
select deck.deck_id, card.id, card.title, card.category,
  deck.deck_id || '/' || card.id || '/' || repeat(card.digest, 64) || '.png'
from pg_temp.act_category_restart_cases as deck
cross join (values
  ('Z01', 'Synthetic Opening 1', 'openness', 'a'),
  ('Z02', 'Synthetic Opening 2', 'openness', 'b'),
  ('Z03', 'Synthetic Awareness', 'awareness', 'c'),
  ('Z04', 'Synthetic Engagement', 'engagement', 'd')
) as card(id, title, category, digest);
