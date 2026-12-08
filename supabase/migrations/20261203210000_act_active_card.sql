create function public.act_read_card_menu_state(
  p_telegram_user_id bigint,
  p_deck_id text
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'remaining', public.act_read_card_remaining(p_telegram_user_id, p_deck_id),
    'is_active_card_available', exists (
      select 1
      from public.act_card_progress as progress
      where progress.telegram_user_id = p_telegram_user_id
        and progress.deck_id = p_deck_id
        and progress.active_card_id is not null
    )
  );
$$;

create function public.act_read_active_card(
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
    raise exception 'Invalid active card request' using errcode = '22023';
  end if;

  return (
    select jsonb_build_object(
      'deck_id', card.deck_id,
      'id', card.id,
      'category', card.category,
      'storage_path', card.storage_path
    )
    from public.act_card_progress as progress
    join public.act_cards as card
      on card.deck_id = progress.deck_id and card.id = progress.active_card_id
    where progress.telegram_user_id = p_telegram_user_id
      and progress.deck_id = p_deck_id
  );
end;
$$;

revoke execute on function public.act_read_card_menu_state(bigint, text),
  public.act_read_active_card(bigint, text) from public, anon, authenticated;
grant execute on function public.act_read_card_menu_state(bigint, text),
  public.act_read_active_card(bigint, text) to service_role;
