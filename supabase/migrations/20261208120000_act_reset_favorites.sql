do $migration$
begin
  lock table public.act_deck_action_receipts in share row exclusive mode;
  lock table public.act_card_progress in share row exclusive mode;

  create function public.act_clear_favorites_after_reset()
  returns trigger
  language plpgsql
  volatile
  security invoker
  set search_path = ''
  as $function$
  begin
    delete from public.act_card_favorites as favorite
      where favorite.telegram_user_id = new.telegram_user_id
        and favorite.deck_id = new.deck_id;
    return new;
  end;
  $function$;

  create trigger act_clear_favorites_after_reset
    after update of reset_version on public.act_card_progress
    for each row
    when (new.reset_version is not null and old.reset_version is distinct from new.reset_version)
    execute function public.act_clear_favorites_after_reset();

  create function public.act_is_favorite_event_behind_reset(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_update_id bigint
  )
  returns boolean
  language sql
  volatile
  security invoker
  set search_path = ''
  as $function$
    select exists (
      select 1 from public.act_card_progress as progress
      where progress.telegram_user_id = p_telegram_user_id and progress.deck_id = p_deck_id
        and public.act_is_card_update_behind_reset(progress, p_update_id)
    );
  $function$;

  create function public.act_guard_favorite_receipt_after_reset()
  returns trigger
  language plpgsql
  volatile
  security invoker
  set search_path = ''
  as $function$
  begin
    -- Старая функция не различает квитанции, уже подавленные сбросом.
    -- Откат заставляет повтор события пройти новую проверку.
    if new.favorite_order_until > clock_timestamp()
      and public.act_is_favorite_event_behind_reset(new.telegram_user_id, new.deck_id, new.update_id)
    then
      raise exception 'Favorite update crossed a reset boundary' using errcode = '40001';
    end if;
    return new;
  end;
  $function$;

  create trigger act_guard_favorite_receipt_after_reset
    before insert on public.act_deck_action_receipts
    for each row when (new.action = 'favorite')
    execute function public.act_guard_favorite_receipt_after_reset();

  create or replace function public.act_set_card_favorite(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_card_id text,
    p_update_id bigint,
    p_is_favorite boolean
  )
  returns boolean
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $function$
  declare
    is_favorite boolean;
    is_behind_reset boolean;
    is_superseded boolean;
    received_at timestamptz;
    telegram_delivery_window constant interval := interval '24 hours';
    ignored_order_until constant timestamptz := '-infinity';
    prior_receipt public.act_deck_action_receipts%rowtype;
  begin
    if not public.act_is_card_progress_event_valid(p_telegram_user_id, p_deck_id, p_update_id)
      or p_is_favorite is null then
      raise exception 'Invalid favorite action' using errcode = '22023';
    end if;

    perform public.act_lock_deck_access_user(p_telegram_user_id);
    is_favorite := public.act_read_card_favorite(p_telegram_user_id, p_deck_id, p_card_id);
    if is_favorite is null then
      return null;
    end if;

    is_behind_reset := public.act_is_favorite_event_behind_reset(p_telegram_user_id, p_deck_id, p_update_id);
    select receipt.* into prior_receipt from public.act_deck_action_receipts as receipt
      where receipt.telegram_user_id = p_telegram_user_id and receipt.update_id = p_update_id;
    if found then
      return case
        when prior_receipt.deck_id = p_deck_id
          and prior_receipt.favorite_card_id = p_card_id
          and prior_receipt.favorite_order_until <> ignored_order_until
          and not is_behind_reset then is_favorite
      end;
    end if;

    if public.act_has_prior_deck_action(p_telegram_user_id, 'original', p_update_id)
      or public.act_has_prior_deck_action(p_telegram_user_id, 'test', p_update_id) then
      return null;
    end if;

    received_at := clock_timestamp();
    is_superseded := not is_behind_reset and exists (
      select 1 from public.act_deck_action_receipts as receipt
      where receipt.telegram_user_id = p_telegram_user_id
        and receipt.deck_id = p_deck_id and receipt.action = 'favorite'
        and receipt.favorite_card_id = p_card_id and receipt.update_id > p_update_id
        and received_at < receipt.favorite_order_until
    );

    insert into public.act_deck_action_receipts (
      telegram_user_id, update_id, deck_id, action, favorite_card_id, favorite_order_until
    ) values (
      p_telegram_user_id, p_update_id, p_deck_id, 'favorite', p_card_id,
      case when is_behind_reset then ignored_order_until else received_at + telegram_delivery_window end
    );
    if is_behind_reset then
      return null;
    end if;
    if is_superseded or is_favorite is not distinct from p_is_favorite then
      return is_favorite;
    end if;

    if p_is_favorite then
      insert into public.act_card_favorites (telegram_user_id, deck_id, card_id)
        values (p_telegram_user_id, p_deck_id, p_card_id);
    else
      delete from public.act_card_favorites as favorite
        where favorite.telegram_user_id = p_telegram_user_id
          and favorite.deck_id = p_deck_id and favorite.card_id = p_card_id;
    end if;
    return p_is_favorite;
  end;
  $function$;

  revoke execute on function public.act_clear_favorites_after_reset(),
    public.act_is_favorite_event_behind_reset(bigint, text, bigint),
    public.act_guard_favorite_receipt_after_reset()
    from public, anon, authenticated, service_role;
end;
$migration$;
