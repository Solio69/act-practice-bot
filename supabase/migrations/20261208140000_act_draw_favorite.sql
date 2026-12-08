do $migration$
begin
  alter table public.act_deck_action_receipts
    add column draw_favorite_save_order bigint check (draw_favorite_save_order > 0),
    drop constraint act_deck_action_receipts_action_check,
    add constraint act_deck_action_receipts_action_check
      check (action in ('start', 'draw', 'restart', 'reset', 'favorite', 'activate', 'favorite_draw')),
    drop constraint act_deck_action_receipts_activated_card_check,
    add constraint act_deck_action_receipts_activated_card_check
      check ((action in ('activate', 'favorite_draw') or activated_card_id is null)
        and (activated_card_id is not null or activated_reset_version is null)
        and ((action = 'favorite_draw' and activated_card_id is not null)
          = (draw_favorite_save_order is not null)));

  create function public.act_apply_favorite_activation(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_card_id text,
    p_save_order bigint,
    p_update_id bigint,
    p_action text
  )
  returns boolean
  language plpgsql
  volatile
  security invoker
  set search_path = ''
  as $function$
  declare
    prior_receipt public.act_deck_action_receipts%rowtype;
    current_active_card_id text;
    current_reset_version uuid;
    is_behind_reset boolean;
    is_superseded boolean;
  begin
    -- Публичные RPC проверяют доступ и удерживают замок пользователя.
    select progress.active_card_id, progress.reset_version
      into current_active_card_id, current_reset_version
      from public.act_card_progress as progress
      where progress.telegram_user_id = p_telegram_user_id and progress.deck_id = p_deck_id;

    is_behind_reset := public.act_is_favorite_event_behind_reset(p_telegram_user_id, p_deck_id, p_update_id);
    select receipt.* into prior_receipt from public.act_deck_action_receipts as receipt
      where receipt.telegram_user_id = p_telegram_user_id and receipt.update_id = p_update_id;
    if found then
      return case when not is_behind_reset and prior_receipt.deck_id = p_deck_id
        and prior_receipt.action = p_action
        and prior_receipt.activated_card_id = p_card_id and current_active_card_id = p_card_id
        and prior_receipt.activated_reset_version is not distinct from current_reset_version
        then true end;
    end if;

    if public.act_has_prior_deck_action(p_telegram_user_id, 'original', p_update_id)
      or public.act_has_prior_deck_action(p_telegram_user_id, 'test', p_update_id) then
      return null;
    end if;

    is_superseded := p_card_id is null or is_behind_reset
      or public.act_read_newer_active_card(p_telegram_user_id, p_deck_id, p_update_id) is not null;

    insert into public.act_deck_action_receipts (
      telegram_user_id, deck_id, update_id, action,
      activated_card_id, activated_reset_version, draw_favorite_save_order
    ) values (
      p_telegram_user_id, p_deck_id, p_update_id, p_action,
      case when not is_superseded then p_card_id end,
      case when not is_superseded then current_reset_version end,
      case when not is_superseded and p_action = 'favorite_draw' then p_save_order end
    );
    if is_superseded then
      return null;
    end if;

    insert into public.act_card_progress (telegram_user_id, deck_id, active_card_id)
      values (p_telegram_user_id, p_deck_id, p_card_id)
      on conflict (telegram_user_id, deck_id) do update set active_card_id = excluded.active_card_id;
    return true;
  end;
  $function$;

  create or replace function public.act_activate_saved_favorite(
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
      raise exception 'Invalid saved favorite activation' using errcode = '22023';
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
      return null;
    end if;

    return public.act_apply_favorite_activation(
      p_telegram_user_id, p_deck_id, p_card_id, p_save_order, p_update_id, 'activate'
    );
  end;
  $function$;

  create function public.act_read_favorite_draw_card(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_update_id bigint
  )
  returns jsonb
  language sql
  stable
  security invoker
  set search_path = ''
  as $function$
    select jsonb_build_object(
      'deck_id', card.deck_id, 'id', card.id,
      'category', card.category, 'storage_path', card.storage_path
    )
    from public.act_deck_action_receipts as receipt
    join public.act_card_progress as progress
      on progress.telegram_user_id = receipt.telegram_user_id and progress.deck_id = receipt.deck_id
    join public.act_card_favorites as favorite
      on favorite.telegram_user_id = receipt.telegram_user_id and favorite.deck_id = receipt.deck_id
      and favorite.card_id = receipt.activated_card_id and favorite.save_order = receipt.draw_favorite_save_order
    join public.act_cards as card
      on card.deck_id = favorite.deck_id and card.id = favorite.card_id
    where receipt.telegram_user_id = p_telegram_user_id and receipt.deck_id = p_deck_id
      and receipt.update_id = p_update_id and receipt.action = 'favorite_draw'
      and receipt.activated_reset_version is not distinct from progress.reset_version;
  $function$;

  create function public.act_draw_saved_favorite(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_update_id bigint
  )
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $function$
  declare
    selected_card_id text;
    selected_save_order bigint;
    is_activated boolean;
  begin
    if not public.act_is_card_progress_event_valid(p_telegram_user_id, p_deck_id, p_update_id) then
      raise exception 'Invalid favorite draw request' using errcode = '22023';
    end if;

    perform public.act_lock_deck_access_user(p_telegram_user_id);
    if p_deck_id is distinct from (
      case when public.act_read_deck_access(p_telegram_user_id) then 'original' else 'test' end
    ) then
      insert into public.act_deck_action_receipts (telegram_user_id, deck_id, update_id, action)
        values (p_telegram_user_id, p_deck_id, p_update_id, 'favorite_draw')
        on conflict (telegram_user_id, update_id) do nothing;
      return null;
    end if;

    if exists (
      select 1 from public.act_deck_action_receipts as receipt
      where receipt.telegram_user_id = p_telegram_user_id and receipt.update_id = p_update_id
    ) then
      return public.act_read_favorite_draw_card(p_telegram_user_id, p_deck_id, p_update_id);
    end if;

    select favorite.card_id, favorite.save_order into selected_card_id, selected_save_order
      from public.act_card_favorites as favorite
      where favorite.telegram_user_id = p_telegram_user_id and favorite.deck_id = p_deck_id
      order by random() limit 1;
    is_activated := public.act_apply_favorite_activation(
      p_telegram_user_id, p_deck_id, selected_card_id, selected_save_order, p_update_id, 'favorite_draw'
    );
    if is_activated is distinct from true then
      return null;
    end if;
    return public.act_read_favorite_draw_card(p_telegram_user_id, p_deck_id, p_update_id);
  end;
  $function$;

  create or replace function public.act_can_deliver_deck_response(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_update_id bigint,
    p_reset_version uuid
  )
  returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $function$
    select case
      when p_deck_id is distinct from (
        case when public.act_read_deck_access(p_telegram_user_id) then 'original' else 'test' end
      ) then false
      when p_update_id is not null then
        public.act_can_deliver_card_update(p_telegram_user_id, p_deck_id, p_update_id)
        or public.act_read_favorite_draw_card(p_telegram_user_id, p_deck_id, p_update_id) is not null
      else public.act_read_card_reset_epoch(p_telegram_user_id, p_deck_id) is not distinct from p_reset_version
    end;
  $function$;

  revoke execute on function public.act_apply_favorite_activation(bigint, text, text, bigint, bigint, text),
    public.act_read_favorite_draw_card(bigint, text, bigint)
    from public, anon, authenticated, service_role;
  revoke execute on function public.act_draw_saved_favorite(bigint, text, bigint)
    from public, anon, authenticated;
  grant execute on function public.act_draw_saved_favorite(bigint, text, bigint)
    to service_role;
end;
$migration$;
