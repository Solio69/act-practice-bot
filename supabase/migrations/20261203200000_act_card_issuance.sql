create table public.act_card_progress (
  telegram_user_id bigint not null check (telegram_user_id > 0),
  deck_id text not null check (deck_id in ('original', 'test')),
  active_card_id text,
  primary key (telegram_user_id, deck_id),
  foreign key (deck_id, active_card_id) references public.act_cards (deck_id, id)
);

create table public.act_issued_cards (
  telegram_user_id bigint not null,
  deck_id text not null,
  card_id text not null,
  primary key (telegram_user_id, deck_id, card_id),
  foreign key (telegram_user_id, deck_id)
    references public.act_card_progress (telegram_user_id, deck_id),
  foreign key (deck_id, card_id) references public.act_cards (deck_id, id)
);

create table public.act_card_draw_receipts (
  telegram_user_id bigint not null,
  deck_id text not null,
  update_id bigint not null check (update_id >= 0),
  result jsonb check (result is null or jsonb_typeof(result) = 'object'),
  primary key (telegram_user_id, deck_id, update_id),
  foreign key (telegram_user_id, deck_id)
    references public.act_card_progress (telegram_user_id, deck_id)
);

alter table public.act_card_progress enable row level security;
alter table public.act_issued_cards enable row level security;
alter table public.act_card_draw_receipts enable row level security;

revoke all on table public.act_card_progress, public.act_issued_cards, public.act_card_draw_receipts
  from public, anon, authenticated, service_role;

create function public.act_draw_card(
  p_telegram_user_id bigint,
  p_deck_id text,
  p_update_id bigint,
  p_category text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  selected_card public.act_cards%rowtype;
  draw_result jsonb;
begin
  if p_telegram_user_id is null or p_telegram_user_id <= 0
    or p_deck_id is null or p_deck_id not in ('original', 'test')
    or p_update_id is null or p_update_id < 0
    or (p_category is not null and p_category not in ('openness', 'awareness', 'engagement'))
  then
    raise exception 'Invalid card draw request' using errcode = '22023';
  end if;

  insert into public.act_card_progress (telegram_user_id, deck_id)
    values (p_telegram_user_id, p_deck_id)
    on conflict (telegram_user_id, deck_id) do nothing;

  perform 1 from public.act_card_progress
    where telegram_user_id = p_telegram_user_id and deck_id = p_deck_id
    for update;

  select result into draw_result
    from public.act_card_draw_receipts
    where telegram_user_id = p_telegram_user_id
      and deck_id = p_deck_id and update_id = p_update_id;

  if found then
    return draw_result;
  end if;

  select card.* into selected_card from public.act_cards as card
    where card.deck_id = p_deck_id
      and (p_category is null or card.category = p_category)
      and not exists (
        select 1 from public.act_issued_cards as issued
        where issued.telegram_user_id = p_telegram_user_id
          and issued.deck_id = card.deck_id and issued.card_id = card.id
      )
    order by random()
    limit 1;

  if found then
    insert into public.act_issued_cards (telegram_user_id, deck_id, card_id)
      values (p_telegram_user_id, p_deck_id, selected_card.id);

    update public.act_card_progress set active_card_id = selected_card.id
      where telegram_user_id = p_telegram_user_id and deck_id = p_deck_id;

    draw_result := jsonb_build_object(
      'deck_id', selected_card.deck_id,
      'id', selected_card.id,
      'category', selected_card.category,
      'storage_path', selected_card.storage_path
    );
  end if;

  insert into public.act_card_draw_receipts (telegram_user_id, deck_id, update_id, result)
    values (p_telegram_user_id, p_deck_id, p_update_id, draw_result);

  return draw_result;
end;
$$;

create function public.act_read_card_remaining(
  p_telegram_user_id bigint,
  p_deck_id text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_telegram_user_id is null or p_telegram_user_id <= 0
    or p_deck_id is null or p_deck_id not in ('original', 'test')
  then
    raise exception 'Invalid remaining stock request' using errcode = '22023';
  end if;

  return (
    select jsonb_build_object(
      'openness', count(*) filter (where card.category = 'openness'),
      'awareness', count(*) filter (where card.category = 'awareness'),
      'engagement', count(*) filter (where card.category = 'engagement')
    )
    from public.act_cards as card
    where card.deck_id = p_deck_id and not exists (
      select 1 from public.act_issued_cards as issued
      where issued.telegram_user_id = p_telegram_user_id
        and issued.deck_id = card.deck_id and issued.card_id = card.id
    )
  );
end;
$$;

revoke execute on function public.act_draw_card(bigint, text, bigint, text),
  public.act_read_card_remaining(bigint, text) from public, anon, authenticated;
grant execute on function public.act_draw_card(bigint, text, bigint, text),
  public.act_read_card_remaining(bigint, text) to service_role;
