create table public.act_cards (
  deck_id text not null check (deck_id in ('original', 'test')),
  id text not null check (id collate "C" ~ '^[A-Z][0-9]{2}$'),
  title text not null check (title <> '' and title !~ '^[[:space:]]|[[:space:]]$'),
  category text not null check (category in ('openness', 'awareness', 'engagement')),
  storage_path text not null unique check (
    storage_path collate "C" ~ '^(original|test)/[A-Z][0-9]{2}/[0-9a-f]{64}[.]png$'
    and split_part(storage_path, '/', 1) = deck_id
    and split_part(storage_path, '/', 2) = id
  ),
  primary key (deck_id, id)
);

alter table public.act_cards enable row level security;
revoke all on table public.act_cards from public, anon, authenticated, service_role;
grant select, insert, update on table public.act_cards to service_role;
