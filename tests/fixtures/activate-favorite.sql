create temporary table act_activate_favorite_case (
  actor_id bigint not null,
  other_id bigint not null,
  decks text[] not null,
  first_id text not null,
  second_id text not null,
  draw_id text not null,
  draw_category text not null,
  second_category text not null
) on commit drop;

insert into act_activate_favorite_case values
  (9000000000000231, 9000000000000232, array['test', 'original'],
   'Z34', 'Z35', 'Z36', 'engagement', 'awareness');

insert into public.act_cards (deck_id, id, title, category, storage_path)
select deck_id, card.id, card.title, card.category,
  deck_id || '/' || card.id || '/' || repeat(card.hash, 64) || '.png'
from pg_temp.act_activate_favorite_case as fixture
cross join lateral unnest(fixture.decks) as deck(deck_id)
cross join (values
  ('Z34', 'Synthetic First Activation', 'openness', 'a'),
  ('Z35', 'Synthetic Second Activation', 'awareness', 'b'),
  ('Z36', 'Synthetic Active Draw', 'engagement', 'c')
) as card(id, title, category, hash);

grant select on pg_temp.act_activate_favorite_case to service_role;
