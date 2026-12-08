create temporary table act_reset_favorites_case (
  actor_id bigint not null,
  other_id bigint not null,
  decks text[] not null,
  favorite_id text not null,
  late_favorite_id text not null,
  draw_category text not null,
  stale_version uuid not null
) on commit drop;

insert into act_reset_favorites_case values
  (9000000000000227, 9000000000000228, array['test', 'original'],
   'Z27', 'Z28', 'engagement', '00000000-0000-4000-8000-000000000001');

insert into public.act_cards (deck_id, id, title, category, storage_path)
select deck_id, card.id, card.title, card.category,
  deck_id || '/' || card.id || '/' || repeat(card.hash, 64) || '.png'
from pg_temp.act_reset_favorites_case as fixture
cross join lateral unnest(fixture.decks) as deck(deck_id)
cross join (values
  ('Z27', 'Synthetic Reset Favorite', 'openness', 'a'),
  ('Z28', 'Synthetic Delayed Favorite', 'awareness', 'b'),
  ('Z29', 'Synthetic Reset Active', 'engagement', 'c')
) as card(id, title, category, hash);

grant select on pg_temp.act_reset_favorites_case to service_role;
