do $migration$
begin
  lock table public.act_card_favorites in access exclusive mode;

  alter table public.act_card_favorites add column save_order bigint;

  with previous_order as (
    select favorite.telegram_user_id, favorite.deck_id, favorite.card_id,
      row_number() over (
        order by receipt.last_saved nulls first,
          favorite.telegram_user_id, favorite.deck_id, favorite.card_id
      ) as save_order
    from public.act_card_favorites as favorite
    left join lateral (
      select max(history.favorite_order_until) as last_saved
      from public.act_deck_action_receipts as history
      where history.telegram_user_id = favorite.telegram_user_id
        and history.deck_id = favorite.deck_id and history.action = 'favorite'
        and history.favorite_card_id = favorite.card_id
    ) as receipt on true
  )
  update public.act_card_favorites as favorite set save_order = previous_order.save_order
  from previous_order
  where (favorite.telegram_user_id, favorite.deck_id, favorite.card_id)
    = (previous_order.telegram_user_id, previous_order.deck_id, previous_order.card_id);

  alter table public.act_card_favorites
    alter column save_order set not null,
    alter column save_order add generated always as identity,
    add constraint act_card_favorites_save_order_key unique (save_order);

  perform pg_catalog.setval(
    pg_catalog.pg_get_serial_sequence('public.act_card_favorites', 'save_order'),
    coalesce(max(save_order), 1),
    count(*) > 0
  ) from public.act_card_favorites;

  create function public.act_read_card_menu_with_favorites(
    p_telegram_user_id bigint,
    p_deck_id text
  )
  returns jsonb
  language sql
  stable
  security definer
  set search_path = ''
  as $function$
    select case when p_deck_id = (
      case when public.act_read_deck_access(p_telegram_user_id) then 'original' else 'test' end
    ) then public.act_read_card_menu_state(p_telegram_user_id, p_deck_id)
      || jsonb_build_object('favorite_count', (
        select count(*) from public.act_card_favorites as favorite
        where favorite.telegram_user_id = p_telegram_user_id and favorite.deck_id = p_deck_id
      ))
    end;
  $function$;

  create function public.act_read_card_favorites(
    p_telegram_user_id bigint,
    p_deck_id text
  )
  returns jsonb
  language sql
  stable
  security definer
  set search_path = ''
  as $function$
    select case when p_deck_id = (
      case when public.act_read_deck_access(p_telegram_user_id) then 'original' else 'test' end
    ) then coalesce((
      select jsonb_agg(jsonb_build_object(
        'card_id', favorite.card_id, 'storage_path', card.storage_path,
        'save_order', favorite.save_order::text
      ) order by favorite.save_order desc)
      from public.act_card_favorites as favorite
      join public.act_cards as card
        on card.deck_id = favorite.deck_id and card.id = favorite.card_id
      where favorite.telegram_user_id = p_telegram_user_id and favorite.deck_id = p_deck_id
    ), '[]'::jsonb)
    end;
  $function$;

  create function public.act_remove_saved_favorite(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_card_id text,
    p_save_order bigint,
    p_update_id bigint
  )
  returns boolean
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $function$
  begin
    if not public.act_is_card_progress_event_valid(p_telegram_user_id, p_deck_id, p_update_id)
      or p_save_order is null or p_save_order <= 0 then
      raise exception 'Invalid saved favorite removal' using errcode = '22023';
    end if;

    perform public.act_lock_deck_access_user(p_telegram_user_id);
    if p_deck_id is distinct from (
      case when public.act_read_deck_access(p_telegram_user_id) then 'original' else 'test' end
    ) then
      return null;
    end if;

    if not exists (
      select 1 from public.act_card_favorites as favorite
      where favorite.telegram_user_id = p_telegram_user_id and favorite.deck_id = p_deck_id
        and favorite.card_id = p_card_id and favorite.save_order = p_save_order
    ) then
      return false;
    end if;

    return public.act_set_card_favorite(p_telegram_user_id, p_deck_id, p_card_id, p_update_id, false);
  end;
  $function$;

  revoke execute on function public.act_read_card_menu_with_favorites(bigint, text),
    public.act_read_card_favorites(bigint, text),
    public.act_remove_saved_favorite(bigint, text, text, bigint, bigint)
    from public, anon, authenticated;
  grant execute on function public.act_read_card_menu_with_favorites(bigint, text),
    public.act_read_card_favorites(bigint, text),
    public.act_remove_saved_favorite(bigint, text, text, bigint, bigint)
    to service_role;
end;
$migration$;
