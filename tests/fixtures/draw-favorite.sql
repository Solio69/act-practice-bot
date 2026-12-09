create temporary table act_draw_favorite_case (
  actor_id bigint not null,
  other_id bigint not null,
  decks text[] not null,
  first_id text not null,
  second_id text not null,
  other_id_card text not null
) on commit drop;

insert into act_draw_favorite_case values
  (9000000000000235, 9000000000000236, array['test', 'original'], 'Z39', 'Z40', 'Z41');

insert into public.act_cards (deck_id, id, title, category, storage_path)
select deck_id, card.id, card.title, card.category,
  deck_id || '/' || card.id || '/' || repeat(card.hash, 64) || '.png'
from pg_temp.act_draw_favorite_case as fixture
cross join lateral unnest(fixture.decks) as deck(deck_id)
cross join (values
  ('Z39', 'Synthetic First Favorite', 'openness', 'a'),
  ('Z40', 'Synthetic Second Favorite', 'awareness', 'b'),
  ('Z41', 'Synthetic Neighbor Favorite', 'engagement', 'c')
) as card(id, title, category, hash);
