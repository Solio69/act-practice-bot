do $$
declare
  test_case pg_temp.act_card_reset_cases%rowtype;
  awareness constant text := 'awareness';
  openness constant text := 'openness';
  engagement constant text := 'engagement';
  empty_draw constant jsonb := '{"card":null,"exhausted_category":null}';
  old_entry uuid;
  next_entry uuid;
  reset_epoch uuid;
  old_draw_event bigint;
  old_restart_event bigint;
  old_issued_event bigint;
  reset_event bigint;
  fresh_draw_event bigint;
  old_unhandled_event bigint;
  old_unhandled_restart_event bigint;
  next_sequence_event bigint;
  reset_response jsonb;
  draw_response jsonb;
  other_deck_stock jsonb;
  peer_stock jsonb;
begin
  for test_case in select * from pg_temp.act_card_reset_cases order by deck_id loop
    old_draw_event := test_case.first_start_update + 1;
    old_restart_event := old_draw_event + 1;
    old_issued_event := old_restart_event + 1;
    old_unhandled_event := old_issued_event + 1;
    next_sequence_event := old_unhandled_event + 1;
    old_unhandled_restart_event := next_sequence_event + 1;
    reset_event := old_unhandled_restart_event + 1;
    fresh_draw_event := reset_event + 1;

    perform public.act_draw_card(test_case.peer_id, test_case.deck_id, old_draw_event, awareness);
    peer_stock := public.act_read_card_remaining(test_case.peer_id, test_case.deck_id);
    other_deck_stock := public.act_read_card_remaining(test_case.user_id, test_case.other_deck_id);
    perform public.act_register_menu_start(test_case.user_id, test_case.deck_id, test_case.first_start_update);
    old_entry := public.act_read_card_reset_version(test_case.user_id, test_case.deck_id);
    if old_entry is null then
      raise exception 'A registered start must provide a version for the reset prompt';
    end if;

    draw_response := public.act_draw_card_with_status(test_case.user_id, test_case.deck_id,
      old_draw_event, awareness);
    perform public.act_restart_category(test_case.user_id, test_case.deck_id, old_restart_event, awareness);
    if not public.act_can_deliver_card_update(test_case.user_id, test_case.deck_id, old_draw_event)
      or not public.act_can_deliver_card_update(test_case.user_id, test_case.deck_id, old_restart_event)
      or public.act_read_active_card_with_reset_version(test_case.user_id, test_case.deck_id)
        is distinct from jsonb_build_object('card', draw_response -> 'card', 'reset_version', null) then
      raise exception 'Existing draw and restart receipts and active card must be deliverable';
    end if;

    perform public.act_draw_card(test_case.user_id, test_case.deck_id, old_issued_event, openness);
    reset_response := public.act_reset_card_progress(test_case.user_id, test_case.deck_id,
      reset_event, old_entry);
    reset_epoch := public.act_read_card_reset_epoch(test_case.user_id, test_case.deck_id);
    if reset_response is distinct from test_case.full_stock or reset_epoch is null
      or public.act_read_card_reset_version(test_case.user_id, test_case.deck_id) is distinct from reset_epoch
      or public.act_read_active_card_with_reset_version(test_case.user_id, test_case.deck_id)
        is distinct from jsonb_build_object('card', null, 'reset_version', reset_epoch)
      or public.act_read_card_menu_state(test_case.user_id, test_case.deck_id)
        is distinct from jsonb_build_object('remaining', test_case.full_stock, 'is_active_card_available', false)
      or exists (select 1 from public.act_menu_entries
        where telegram_user_id = test_case.user_id and deck_id = test_case.deck_id) then
      raise exception 'Full reset must restore the menu state and rotate its prompt token';
    end if;

    if public.act_can_deliver_card_update(test_case.user_id, test_case.deck_id, old_draw_event)
      or public.act_can_deliver_card_update(test_case.user_id, test_case.deck_id, old_restart_event)
      or not exists (select 1 from public.act_card_draw_receipts where update_id = old_draw_event
        and telegram_user_id = test_case.user_id and deck_id = test_case.deck_id
        and result is null and exhausted_category is null)
      or not exists (select 1 from public.act_card_category_restart_receipts where update_id = old_restart_event
        and telegram_user_id = test_case.user_id and deck_id = test_case.deck_id and restored_count is null) then
      raise exception 'Historical card and restart responses must become tombstones';
    end if;

    if public.act_register_menu_start(test_case.user_id, test_case.deck_id, test_case.first_start_update)
      is distinct from false then
      raise exception 'A delayed start must not register the previous entry again';
    end if;

    if public.act_draw_card_with_status(test_case.user_id, test_case.deck_id, old_unhandled_event, openness)
      is distinct from empty_draw then
      raise exception 'Delayed older requests must not change the newly reset progress';
    end if;

    draw_response := public.act_draw_card_with_status(test_case.user_id, test_case.deck_id,
      fresh_draw_event, awareness);
    if public.act_restart_category(test_case.user_id, test_case.deck_id, old_unhandled_restart_event, awareness) is not null then
      raise exception 'An unhandled stale restart cannot reopen a newly exhausted category';
    end if;
    -- Внутренние функции воспроизводят запись из тела RPC, начатого до миграции.
    begin
      perform public.act_draw_card_for_progress(test_case.user_id, test_case.deck_id,
        next_sequence_event, openness);
      raise exception 'An in-flight legacy draw must fail at the receipt write';
    exception when serialization_failure then
      null;
    end;

    begin
      perform public.act_restart_category_for_progress(test_case.user_id, test_case.deck_id,
        next_sequence_event, awareness);
      raise exception 'An in-flight legacy restart must fail at the receipt write';
    exception when serialization_failure then
      null;
    end;

    begin
      perform public.act_register_menu_start_for_progress(test_case.user_id, test_case.deck_id,
        next_sequence_event);
      raise exception 'An in-flight legacy start must fail at the entry write';
    exception when serialization_failure then
      null;
    end;

    if exists (select 1 from public.act_card_draw_receipts where update_id = next_sequence_event
        and telegram_user_id = test_case.user_id and deck_id = test_case.deck_id)
      or exists (select 1 from public.act_card_category_restart_receipts where update_id = next_sequence_event
        and telegram_user_id = test_case.user_id and deck_id = test_case.deck_id)
      or exists (select 1 from public.act_menu_entries
        where telegram_user_id = test_case.user_id and deck_id = test_case.deck_id) then
      raise exception 'In-flight legacy operations must roll back without leaving entries or receipts';
    end if;

    reset_response := public.act_reset_card_progress(test_case.user_id, test_case.deck_id, reset_event, old_entry);
    if reset_response is distinct from test_case.full_stock
      or public.act_read_card_remaining(test_case.user_id, test_case.deck_id) is distinct from test_case.after_aware_draw
      or public.act_read_active_card(test_case.user_id, test_case.deck_id) is distinct from draw_response -> 'card'
      or not public.act_can_deliver_card_update(test_case.user_id, test_case.deck_id, fresh_draw_event) then
      raise exception 'A confirmation replay must return its saved stock without a second reset';
    end if;

    if public.act_reset_card_progress(test_case.user_id, test_case.deck_id, fresh_draw_event + 1, old_entry) is not null then
      raise exception 'A different update from the old prompt must be stale';
    end if;

    update public.act_card_progress set reset_fence_until = clock_timestamp() - interval '1 second'
    where telegram_user_id = test_case.user_id and deck_id = test_case.deck_id;
    if public.act_draw_card_with_status(test_case.user_id, test_case.deck_id, old_draw_event, awareness)
        is distinct from empty_draw
      or public.act_draw_card_with_status(test_case.user_id, test_case.deck_id, old_unhandled_event, openness)
        is distinct from empty_draw
      or public.act_restart_category(test_case.user_id, test_case.deck_id, old_restart_event, awareness) is not null
      or public.act_restart_category(test_case.user_id, test_case.deck_id, old_unhandled_restart_event, awareness) is not null then
      raise exception 'Known tombstones must survive the end of the sequence fence';
    end if;

    draw_response := public.act_draw_card_with_status(test_case.user_id, test_case.deck_id,
      next_sequence_event, engagement);
    if draw_response -> 'card' ->> 'category' is distinct from engagement then
      raise exception 'An unrecognized lower ID may start a fresh sequence after the fence expires';
    end if;

    if public.act_register_menu_start(test_case.user_id, test_case.deck_id, fresh_draw_event + 2)
      is distinct from true then
      raise exception 'The next fresh start must recreate the entry and show onboarding';
    end if;
    next_entry := public.act_read_card_reset_version(test_case.user_id, test_case.deck_id);
    if next_entry is not distinct from reset_epoch
      or public.act_read_card_reset_epoch(test_case.user_id, test_case.deck_id) is distinct from reset_epoch
      or public.act_reset_card_progress(test_case.user_id, test_case.deck_id, reset_event, old_entry) is not null then
      raise exception 'The next start must retire the confirmation while keeping the reset epoch';
    end if;

    perform public.act_reset_menu_start(test_case.user_id, test_case.deck_id, next_entry);
    if public.act_reset_card_progress(test_case.user_id, test_case.deck_id, reset_event, old_entry) is not null then
      raise exception 'The menu-only reset must not revive an expired full confirmation';
    end if;

    if public.act_read_card_remaining(test_case.peer_id, test_case.deck_id)
        is distinct from peer_stock
      or public.act_read_card_remaining(test_case.user_id, test_case.other_deck_id)
        is distinct from other_deck_stock then
      raise exception 'Full reset must preserve other users and decks';
    end if;

    perform public.act_draw_card(test_case.unregistered_user_id, test_case.deck_id, old_draw_event, awareness);
    if public.act_read_card_reset_version(test_case.unregistered_user_id, test_case.deck_id) is not null then
      raise exception 'Drawing without a start must keep the initial reset token nullable';
    end if;
    reset_response := public.act_reset_card_progress(test_case.unregistered_user_id,
      test_case.deck_id, reset_event, null);
    if reset_response is distinct from test_case.full_stock
      or public.act_read_active_card(test_case.unregistered_user_id, test_case.deck_id) is not null
      or public.act_reset_card_progress(test_case.unregistered_user_id,
        test_case.deck_id, reset_event + 1, null) is not null then
      raise exception 'A plain confirmation may reset the original no-entry generation exactly once';
    end if;
    next_entry := public.act_read_card_reset_version(test_case.unregistered_user_id, test_case.deck_id);
    reset_response := public.act_reset_card_progress(test_case.unregistered_user_id,
      test_case.deck_id, reset_event + 2, next_entry);
    if reset_response is distinct from test_case.full_stock
      or public.act_reset_card_progress(test_case.unregistered_user_id,
        test_case.deck_id, reset_event, null) is not null then
      raise exception 'A later reset without a start must retire the previous successful receipt';
    end if;
  end loop;
end;
$$;

do $$
declare
  nonowner_roles constant name[] := array['anon', 'authenticated', 'service_role']::name[];
  write_guard constant regprocedure := 'public.act_guard_card_progress_write()'::regprocedure;
begin
  if exists (
    select 1 from unnest(nonowner_roles) as roles(role_name)
    where has_function_privilege(role_name, write_guard, 'execute')
  ) then
    raise exception 'The reset write guard must only run inside its triggers';
  end if;
end;
$$;
