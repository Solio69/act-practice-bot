do $$
declare
  test_case pg_temp.act_deck_access_test_case%rowtype;
  start_action constant text := 'start';
  draw_action constant text := 'draw';
  restart_action constant text := 'restart';
  reset_action constant text := 'reset';
  test_draw_event constant bigint := 1001;
  original_draw_event constant bigint := 1002;
  original_restart_event constant bigint := 1003;
  original_start_event constant bigint := 1004;
  original_reset_event constant bigint := 1005;
  test_start_event constant bigint := 1006;
  test_reset_event constant bigint := 1007;
  next_start_event constant bigint := 1008;
  legacy_draw_event constant bigint := 1101;
  legacy_restart_event constant bigint := 1102;
  legacy_reset_event constant bigint := 1103;
  legacy_start_event constant bigint := 1104;
  test_result jsonb;
  original_result jsonb;
  reset_result jsonb;
  reset_version uuid;
begin
  select * into strict test_case from pg_temp.act_deck_access_test_case;
  if public.act_read_deck_access(test_case.absent_id) is distinct from false then
    raise exception 'An unlisted Telegram account must receive only the test deck';
  end if;

  insert into public.act_deck_access (telegram_user_id, use_original_deck)
    values (test_case.disabled_id, false);
  if public.act_read_deck_access(test_case.disabled_id) is distinct from false
    or public.act_apply_deck_action(test_case.disabled_id, test_case.original,
      test_draw_event, draw_action, test_case.category, null) is not null then
    raise exception 'An explicitly disabled account has no original deck actions';
  end if;

  test_result := public.act_apply_deck_action(test_case.actor_id, test_case.test,
    test_draw_event, draw_action, test_case.category, null);
  if test_result -> 'result' -> 'card' ->> 'deck_id' is distinct from test_case.test
    or public.act_read_card_remaining(test_case.actor_id, test_case.test) is distinct from test_case.after_draw then
    raise exception 'A default test draw must apply once to the test stock';
  end if;

  insert into public.act_deck_access (telegram_user_id, use_original_deck)
    values (test_case.actor_id, true);
  if public.act_read_deck_access(test_case.actor_id) is distinct from true
    or public.act_apply_deck_action(test_case.actor_id, test_case.original,
      test_draw_event, draw_action, test_case.category, null) is not null
    or public.act_apply_deck_action(test_case.actor_id, test_case.test,
      original_draw_event, draw_action, test_case.category, null) is not null then
    raise exception 'An access change must not repeat a prior event or allow the previous deck';
  end if;

  original_result := public.act_apply_deck_action(test_case.actor_id, test_case.original,
    original_draw_event, draw_action, test_case.category, null);
  if original_result -> 'result' -> 'card' ->> 'deck_id' is distinct from test_case.original
    or public.act_apply_deck_action(test_case.actor_id, test_case.original,
      original_draw_event, draw_action, test_case.category, null) is distinct from original_result
    or public.act_read_card_remaining(test_case.actor_id, test_case.original) is distinct from test_case.after_draw
    or public.act_read_card_remaining(test_case.actor_id, test_case.test) is distinct from test_case.after_draw then
    raise exception 'Only a fresh original draw may consume original stock; its replay is stable';
  end if;

  if not public.act_can_deliver_deck_response(test_case.actor_id, test_case.original, original_draw_event, null)
    or not public.act_can_deliver_deck_response(test_case.actor_id, test_case.original, null, null)
    or public.act_can_deliver_deck_response(test_case.actor_id, test_case.test, test_draw_event, null) then
    raise exception 'Only current-deck output may be delivered for a valid receipt or active epoch';
  end if;

  if public.act_apply_deck_action(test_case.actor_id, test_case.original,
      original_draw_event, restart_action, test_case.category, null) is not null
    or public.act_apply_deck_action(test_case.actor_id, test_case.original,
      original_restart_event, restart_action, test_case.category, null)
      is distinct from jsonb_build_object('result', 1)
    or public.act_apply_deck_action(test_case.actor_id, test_case.original,
      original_start_event, start_action, null, null) is distinct from jsonb_build_object('result', true) then
    raise exception 'Action kinds share the event registry and keep native return shapes';
  end if;

  reset_version := public.act_read_card_reset_version(test_case.actor_id, test_case.original);
  update public.act_deck_access set use_original_deck = false where telegram_user_id = test_case.actor_id;
  if public.act_apply_deck_action(test_case.actor_id, test_case.test,
      original_restart_event, restart_action, test_case.category, null) is not null
    or public.act_apply_deck_action(test_case.actor_id, test_case.original,
      original_reset_event, reset_action, null, reset_version) is not null
    or public.act_read_card_remaining(test_case.actor_id, test_case.test) is distinct from test_case.after_draw
    or public.act_read_active_card(test_case.actor_id, test_case.original)
      is distinct from original_result -> 'result' -> 'card' then
    raise exception 'Revoking access must preserve both scopes and suppress old restart/reset actions';
  end if;

  if public.act_can_deliver_deck_response(test_case.actor_id, test_case.original, original_draw_event, null)
    or public.act_can_deliver_deck_response(test_case.actor_id, test_case.original, null, null)
    or not public.act_can_deliver_deck_response(test_case.actor_id, test_case.test, test_draw_event, null) then
    raise exception 'Revoking access must stop delivery without clearing the previous deck';
  end if;

  if public.act_apply_deck_action(test_case.actor_id, test_case.test,
    test_start_event, start_action, null, null) is distinct from jsonb_build_object('result', true) then
    raise exception 'A first start must retain its introductory result';
  end if;
  reset_version := public.act_read_card_reset_version(test_case.actor_id, test_case.test);
  reset_result := public.act_apply_deck_action(test_case.actor_id, test_case.test,
    test_reset_event, reset_action, null, reset_version);
  if reset_result is distinct from jsonb_build_object('result', test_case.full_stock)
    or public.act_apply_deck_action(test_case.actor_id, test_case.test,
      test_start_event, start_action, null, null) is distinct from jsonb_build_object('result', false)
    or public.act_read_card_reset_version(test_case.actor_id, test_case.test)
      is distinct from public.act_read_card_reset_epoch(test_case.actor_id, test_case.test) then
    raise exception 'Repeating an old start must not recreate its cleared entry';
  end if;

  if public.act_can_deliver_deck_response(test_case.actor_id, test_case.test, test_draw_event, null)
    or public.act_can_deliver_deck_response(test_case.actor_id, test_case.test, null, null)
    or not public.act_can_deliver_deck_response(test_case.actor_id, test_case.test, null,
      public.act_read_card_reset_epoch(test_case.actor_id, test_case.test)) then
    raise exception 'Reset must retire both delivery modes while keeping the same deck access';
  end if;

  if public.act_apply_deck_action(test_case.actor_id, test_case.test,
      next_start_event, start_action, null, null) is distinct from jsonb_build_object('result', true)
    or public.act_apply_deck_action(test_case.actor_id, test_case.test,
      test_reset_event, reset_action, null, reset_version) is distinct from jsonb_build_object('result', null) then
    raise exception 'A new start keeps a stale reset as an inner SQL-null result';
  end if;

  perform public.act_draw_card(test_case.legacy_id, test_case.test, legacy_draw_event, test_case.category);
  perform public.act_restart_category(test_case.legacy_id, test_case.test, legacy_restart_event, test_case.category);
  perform public.act_reset_card_progress(test_case.legacy_id, test_case.test, legacy_reset_event, null);
  perform public.act_register_menu_start(test_case.legacy_id, test_case.test, legacy_start_event);
  insert into public.act_deck_access (telegram_user_id, use_original_deck)
    values (test_case.legacy_id, true);
  if public.act_apply_deck_action(test_case.legacy_id, test_case.original,
      legacy_draw_event, draw_action, test_case.category, null) is not null
    or public.act_apply_deck_action(test_case.legacy_id, test_case.original,
      legacy_restart_event, restart_action, test_case.category, null) is not null
    or public.act_apply_deck_action(test_case.legacy_id, test_case.original,
      legacy_reset_event, reset_action, null, null) is not null
    or public.act_apply_deck_action(test_case.legacy_id, test_case.original,
      legacy_start_event, start_action, null, null) is not null
    or exists (select 1 from public.act_card_progress
      where telegram_user_id = test_case.legacy_id and deck_id = test_case.original) then
    raise exception 'Historical receipts and first starts must also suppress replay on the opposite deck';
  end if;

  delete from public.act_deck_access where telegram_user_id = test_case.legacy_id;
  if public.act_read_deck_access(test_case.legacy_id) is distinct from false then
    raise exception 'Deleting a flag must restore the default test deck';
  end if;

  begin
    update public.act_deck_access set telegram_user_id = test_case.absent_id
    where telegram_user_id = test_case.actor_id;
    raise exception 'Updating an access row must not move it to a new Telegram account';
  exception when invalid_parameter_value then
    null;
  end;
end;
$$;

do $$
declare
  access_table constant regclass := 'public.act_deck_access';
  receipt_table constant regclass := 'public.act_deck_action_receipts';
  client_roles constant name[] := array['anon', 'authenticated']::name[];
  service_user constant name := 'service_role';
  authorized_functions constant regprocedure[] := array[
    'public.act_read_deck_access(bigint)'::regprocedure,
    'public.act_apply_deck_action(bigint,text,bigint,text,text,uuid)'::regprocedure,
    'public.act_can_deliver_deck_response(bigint,text,bigint,uuid)'::regprocedure
  ];
  private_functions constant regprocedure[] := array[
    'public.act_register_menu_start(bigint,text,bigint)'::regprocedure,
    'public.act_draw_card(bigint,text,bigint,text)'::regprocedure,
    'public.act_draw_card_with_status(bigint,text,bigint,text)'::regprocedure,
    'public.act_restart_category(bigint,text,bigint,text)'::regprocedure,
    'public.act_reset_menu_start(bigint,text,uuid)'::regprocedure,
    'public.act_reset_card_progress(bigint,text,bigint,uuid)'::regprocedure,
    'public.act_can_deliver_card_update(bigint,text,bigint)'::regprocedure,
    'public.act_read_card_reset_epoch(bigint,text)'::regprocedure,
    'public.act_lock_deck_access_user(bigint)'::regprocedure,
    'public.act_lock_deck_access_write()'::regprocedure,
    'public.act_has_prior_deck_action(bigint,text,bigint)'::regprocedure
  ];
begin
  if exists (
    select 1
    from unnest(client_roles) as users(role_name)
    cross join unnest(authorized_functions) as endpoints(function_name)
    where has_function_privilege(role_name, function_name, 'execute')
  ) or exists (
    select 1 from unnest(authorized_functions) as endpoints(function_name)
    where not has_function_privilege(service_user, function_name, 'execute')
  ) then
    raise exception 'Only the server role may call the new RPCs';
  end if;

  if exists (
    select 1 from unnest(array_append(client_roles, service_user)) as users(role_name)
    cross join unnest(private_functions) as endpoints(function_name)
    where has_function_privilege(role_name, function_name, 'execute')
  ) or exists (
    select 1 from unnest(array_append(client_roles, service_user)) as users(role_name)
    where has_table_privilege(role_name, access_table, 'select, insert, update, delete, truncate')
      or has_table_privilege(role_name, receipt_table, 'select, insert, update, delete, truncate')
  ) or exists (
    select 1 from pg_catalog.pg_class where oid in (access_table, receipt_table) and not relrowsecurity
  ) then
    raise exception 'Access flags, event receipts and unguarded functions must stay private';
  end if;
end;
$$;
