do $migration$
begin
  alter table public.act_deck_action_receipts
    add column registered_at timestamptz,
    add column activated_card_id text,
    add column activated_reset_version uuid,
    drop constraint act_deck_action_receipts_action_check,
    add constraint act_deck_action_receipts_action_check
      check (action in ('start', 'draw', 'restart', 'reset', 'favorite', 'activate')),
    add constraint act_deck_action_receipts_activated_card_check
      check ((action = 'activate' or activated_card_id is null)
        and (activated_card_id is not null or activated_reset_version is null));

  alter table public.act_deck_action_receipts
    alter column registered_at set default clock_timestamp();

  create function public.act_read_favorite_view(
    p_telegram_user_id bigint,
    p_deck_id text
  )
  returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $function$
  declare
    entries jsonb;
  begin
    entries := public.act_read_card_favorites(p_telegram_user_id, p_deck_id);
    if entries is null then
      return null;
    end if;
    return jsonb_build_object('entries', entries, 'active_card_id', (
      select progress.active_card_id from public.act_card_progress as progress
      where progress.telegram_user_id = p_telegram_user_id and progress.deck_id = p_deck_id
    ));
  end;
  $function$;

  create function public.act_read_newer_active_card(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_update_id bigint
  )
  returns text
  language plpgsql
  volatile
  security invoker
  set search_path = ''
  as $function$
  declare
    delivery_window constant interval := interval '24 hours';
    received_after timestamptz := clock_timestamp() - delivery_window;
  begin
    return (
      select coalesce(receipt.activated_card_id, draw.result ->> 'id')
      from public.act_deck_action_receipts as receipt
      join public.act_card_progress as progress
        on progress.telegram_user_id = receipt.telegram_user_id and progress.deck_id = receipt.deck_id
      left join public.act_card_draw_receipts as draw
        on receipt.action = 'draw'
        and draw.telegram_user_id = receipt.telegram_user_id
        and draw.deck_id = receipt.deck_id and draw.update_id = receipt.update_id
      where receipt.telegram_user_id = p_telegram_user_id
        and receipt.deck_id = p_deck_id and receipt.update_id > p_update_id
        and receipt.registered_at > received_after
        and (draw.result is not null or (receipt.activated_card_id is not null
          and receipt.activated_reset_version is not distinct from progress.reset_version))
      order by receipt.update_id desc
      limit 1
    );
  end;
  $function$;

  create function public.act_keep_newer_active_card_after_draw()
  returns trigger
  language plpgsql
  volatile
  security invoker
  set search_path = ''
  as $function$
  declare
    newer_card_id text;
  begin
    newer_card_id := public.act_read_newer_active_card(new.telegram_user_id, new.deck_id, new.update_id);
    if newer_card_id is null or newer_card_id = new.result ->> 'id' then
      return new;
    end if;

    update public.act_card_progress as progress set active_card_id = newer_card_id
      where progress.telegram_user_id = new.telegram_user_id and progress.deck_id = new.deck_id;
    return new;
  end;
  $function$;

  create trigger act_keep_newer_active_card_after_draw
    after insert on public.act_card_draw_receipts
    for each row when (new.result is not null)
    execute function public.act_keep_newer_active_card_after_draw();

  create function public.act_activate_saved_favorite(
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
  declare
    prior_receipt public.act_deck_action_receipts%rowtype;
    current_active_card_id text;
    current_reset_version uuid;
    is_behind_reset boolean;
    is_superseded boolean;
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

    select progress.active_card_id, progress.reset_version
      into current_active_card_id, current_reset_version
      from public.act_card_progress as progress
      where progress.telegram_user_id = p_telegram_user_id and progress.deck_id = p_deck_id;

    is_behind_reset := public.act_is_favorite_event_behind_reset(p_telegram_user_id, p_deck_id, p_update_id);
    select receipt.* into prior_receipt from public.act_deck_action_receipts as receipt
      where receipt.telegram_user_id = p_telegram_user_id and receipt.update_id = p_update_id;
    if found then
      return case when not is_behind_reset and prior_receipt.deck_id = p_deck_id
        and prior_receipt.activated_card_id = p_card_id and current_active_card_id = p_card_id
        and prior_receipt.activated_reset_version is not distinct from current_reset_version
        then true end;
    end if;

    if public.act_has_prior_deck_action(p_telegram_user_id, 'original', p_update_id)
      or public.act_has_prior_deck_action(p_telegram_user_id, 'test', p_update_id) then
      return null;
    end if;

    is_superseded := is_behind_reset
      or public.act_read_newer_active_card(p_telegram_user_id, p_deck_id, p_update_id) is not null;

    insert into public.act_deck_action_receipts (
      telegram_user_id, deck_id, update_id, action, activated_card_id, activated_reset_version
    ) values (
      p_telegram_user_id, p_deck_id, p_update_id, 'activate',
      case when not is_superseded then p_card_id end,
      case when not is_superseded then current_reset_version end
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

  revoke execute on function public.act_read_newer_active_card(bigint, text, bigint),
    public.act_keep_newer_active_card_after_draw()
    from public, anon, authenticated, service_role;
  revoke execute on function public.act_read_favorite_view(bigint, text),
    public.act_activate_saved_favorite(bigint, text, text, bigint, bigint)
    from public, anon, authenticated;
  grant execute on function public.act_read_favorite_view(bigint, text),
    public.act_activate_saved_favorite(bigint, text, text, bigint, bigint)
    to service_role;
end;
$migration$;
