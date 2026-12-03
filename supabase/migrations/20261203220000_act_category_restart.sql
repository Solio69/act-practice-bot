alter table public.act_card_draw_receipts
  add column exhausted_category text check (
    exhausted_category in ('openness', 'awareness', 'engagement')
  );

create table public.act_card_category_restart_receipts (
  telegram_user_id bigint not null check (telegram_user_id > 0),
  deck_id text not null check (deck_id in ('original', 'test')),
  update_id bigint not null check (update_id >= 0),
  restored_count integer check (restored_count > 0),
  primary key (telegram_user_id, deck_id, update_id)
);

alter table public.act_card_category_restart_receipts enable row level security;
revoke all on table public.act_card_category_restart_receipts
  from public, anon, authenticated, service_role;

create function public.act_can_restart_card_category(
  p_telegram_user_id bigint,
  p_deck_id text,
  p_category text
)
returns boolean
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  remaining_cards jsonb := public.act_read_card_remaining(p_telegram_user_id, p_deck_id);
begin
  return (remaining_cards ->> p_category)::integer = 0
    and exists (
      select 1 from public.act_cards as card
      where card.deck_id = p_deck_id and card.category = p_category
    )
    and exists (
      select 1 from pg_catalog.jsonb_each_text(remaining_cards) as stock(category, remaining)
      where stock.category <> p_category and stock.remaining::integer > 0
    );
end;
$$;

create function public.act_draw_card_with_status(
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
  selected_category text;
  draw_result jsonb;
  exhausted_category text;
  saved_outcome jsonb;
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

  select jsonb_build_object('card', receipt.result, 'exhausted_category', receipt.exhausted_category)
    into saved_outcome
    from public.act_card_draw_receipts as receipt
    where receipt.telegram_user_id = p_telegram_user_id
      and receipt.deck_id = p_deck_id and receipt.update_id = p_update_id;

  if found then
    return saved_outcome;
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

  selected_category := coalesce(selected_card.category, p_category);
  if selected_category is not null
    and public.act_can_restart_card_category(p_telegram_user_id, p_deck_id, selected_category)
  then
    exhausted_category := selected_category;
  end if;

  insert into public.act_card_draw_receipts (
    telegram_user_id, deck_id, update_id, result, exhausted_category
  ) values (p_telegram_user_id, p_deck_id, p_update_id, draw_result, exhausted_category);

  return jsonb_build_object('card', draw_result, 'exhausted_category', exhausted_category);
end;
$$;

create or replace function public.act_draw_card(
  p_telegram_user_id bigint,
  p_deck_id text,
  p_update_id bigint,
  p_category text
)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select nullif(public.act_draw_card_with_status(
    p_telegram_user_id, p_deck_id, p_update_id, p_category
  ) -> 'card', 'null'::jsonb);
$$;

create function public.act_restart_category(
  p_telegram_user_id bigint,
  p_deck_id text,
  p_update_id bigint,
  p_category text
)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  is_progress_available boolean;
  restored_cards integer;
begin
  if p_telegram_user_id is null or p_telegram_user_id <= 0
    or p_deck_id is null or p_deck_id not in ('original', 'test')
    or p_update_id is null or p_update_id < 0
    or p_category is null or p_category not in ('openness', 'awareness', 'engagement')
  then
    raise exception 'Invalid category restart request' using errcode = '22023';
  end if;

  perform 1 from public.act_card_progress
    where telegram_user_id = p_telegram_user_id and deck_id = p_deck_id
    for update;
  is_progress_available := found;

  insert into public.act_card_category_restart_receipts (telegram_user_id, deck_id, update_id)
    values (p_telegram_user_id, p_deck_id, p_update_id)
    on conflict (telegram_user_id, deck_id, update_id) do nothing;

  if not found then
    select receipt.restored_count into restored_cards
      from public.act_card_category_restart_receipts as receipt
      where receipt.telegram_user_id = p_telegram_user_id
        and receipt.deck_id = p_deck_id and receipt.update_id = p_update_id;
    return restored_cards;
  end if;

  if not is_progress_available then
    return null;
  end if;

  delete from public.act_issued_cards as issued
    using public.act_cards as card
    where issued.telegram_user_id = p_telegram_user_id and issued.deck_id = p_deck_id
      and issued.deck_id = card.deck_id and issued.card_id = card.id
      and card.category = p_category
      and (select public.act_can_restart_card_category(p_telegram_user_id, p_deck_id, p_category));
  get diagnostics restored_cards = row_count;

  if restored_cards = 0 then
    return null;
  end if;

  update public.act_card_category_restart_receipts as receipt
    set restored_count = restored_cards
    where receipt.telegram_user_id = p_telegram_user_id
      and receipt.deck_id = p_deck_id and receipt.update_id = p_update_id;

  return restored_cards;
end;
$$;

revoke execute on function public.act_can_restart_card_category(bigint, text, text)
  from public, anon, authenticated, service_role;
revoke execute on function public.act_draw_card(bigint, text, bigint, text),
  public.act_draw_card_with_status(bigint, text, bigint, text),
  public.act_restart_category(bigint, text, bigint, text) from public, anon, authenticated;
grant execute on function public.act_draw_card(bigint, text, bigint, text),
  public.act_draw_card_with_status(bigint, text, bigint, text),
  public.act_restart_category(bigint, text, bigint, text) to service_role;
