do $$
declare
  test_case pg_temp.act_category_restart_cases%rowtype;
  first_opening jsonb;
  last_opening jsonb;
  current_card jsonb;
  other_deck_stock jsonb;
  other_user_stock jsonb;
  empty_draw constant jsonb := '{"card":null,"exhausted_category":null}';
  event_id bigint;
  first_restart_id bigint;
  last_opening_id bigint;
  noop_restart_id bigint;
  restarted_count integer;
  replayed_noop integer;
begin
  for test_case in select * from pg_temp.act_category_restart_cases order by deck_id loop
    event_id := test_case.first_update;
    other_deck_stock := public.act_read_card_remaining(test_case.user_id, test_case.other_deck_id);
    other_user_stock := public.act_read_card_remaining(test_case.other_user_id, test_case.deck_id);

    restarted_count := public.act_restart_category(test_case.user_id, test_case.deck_id, event_id,
      test_case.openness);
    if restarted_count is not null
      or exists (select 1 from public.act_card_progress
        where telegram_user_id = test_case.user_id and deck_id = test_case.deck_id) then
      raise exception 'An early request must leave fresh progress absent';
    end if;

    event_id := event_id + 1;
    perform public.act_draw_card(test_case.user_id, test_case.deck_id, event_id, test_case.awareness);
    event_id := event_id + 1;
    first_opening := public.act_draw_card_with_status(test_case.user_id, test_case.deck_id,
      event_id, test_case.openness);
    if jsonb_typeof(first_opening -> 'card') is distinct from 'object'
      or first_opening ->> 'exhausted_category' is not null then
      raise exception 'A draw must not offer a restart when its category still has cards';
    end if;

    event_id := event_id + 1;
    last_opening_id := event_id;
    last_opening := public.act_draw_card_with_status(test_case.user_id, test_case.deck_id,
      last_opening_id, test_case.openness);
    if last_opening ->> 'exhausted_category' is distinct from test_case.openness
      or public.act_read_active_card(test_case.user_id, test_case.deck_id)
        is distinct from last_opening -> 'card'
      or public.act_read_card_remaining(test_case.user_id, test_case.deck_id)
        is distinct from test_case.exhausted_stock then
      raise exception 'The last draw in a category must offer a restart and become active';
    end if;

    event_id := event_id + 1;
    if public.act_draw_card_with_status(test_case.user_id, test_case.deck_id, event_id, test_case.openness)
      is distinct from jsonb_build_object('card', null, 'exhausted_category', test_case.openness) then
      raise exception 'An already exhausted category must offer a restart separately';
    end if;

    restarted_count := public.act_restart_category(test_case.user_id, test_case.deck_id,
      test_case.first_update, test_case.openness);
    if restarted_count is not null
      or public.act_read_card_remaining(test_case.user_id, test_case.deck_id)
        is distinct from test_case.exhausted_stock then
      raise exception 'An early no-op receipt must stay empty after exhaustion';
    end if;

    event_id := event_id + 1;
    first_restart_id := event_id;
    restarted_count := public.act_restart_category(test_case.user_id, test_case.deck_id,
      first_restart_id, test_case.openness);
    if restarted_count is distinct from test_case.category_size
      or public.act_read_card_remaining(test_case.user_id, test_case.deck_id)
        is distinct from test_case.restarted_stock
      or public.act_read_active_card(test_case.user_id, test_case.deck_id)
        is distinct from last_opening -> 'card' then
      raise exception 'A restart must restore only its category and preserve the active card';
    end if;

    event_id := event_id + 1;
    current_card := public.act_draw_card_with_status(test_case.user_id, test_case.deck_id,
      event_id, test_case.openness);
    if current_card -> 'card' is distinct from first_opening -> 'card'
      and current_card -> 'card' is distinct from last_opening -> 'card' then
      raise exception 'A restored card must be available to draw again';
    end if;

    event_id := event_id + 1;
    noop_restart_id := event_id;
    if public.act_restart_category(test_case.user_id, test_case.deck_id, noop_restart_id,
      test_case.openness) is not null then
      raise exception 'A partially available category must not restart';
    end if;

    event_id := event_id + 1;
    perform public.act_draw_card(test_case.user_id, test_case.deck_id, event_id, test_case.openness);
    restarted_count := public.act_restart_category(test_case.user_id, test_case.deck_id,
      first_restart_id, test_case.openness);
    replayed_noop := public.act_restart_category(test_case.user_id, test_case.deck_id,
      noop_restart_id, test_case.openness);
    if restarted_count is distinct from test_case.category_size
      or replayed_noop is not null
      or public.act_read_card_remaining(test_case.user_id, test_case.deck_id)
        is distinct from test_case.exhausted_stock then
      raise exception 'Successful and no-op replays must not restart a later exhaustion';
    end if;

    event_id := event_id + 1;
    current_card := public.act_draw_card_with_status(test_case.user_id, test_case.deck_id, event_id, null);
    if current_card -> 'card' ->> 'category' is distinct from test_case.engagement
      or current_card -> 'exhausted_category' is distinct from 'null'::jsonb
      or public.act_read_card_remaining(test_case.user_id, test_case.deck_id)
        is distinct from test_case.empty_stock then
      raise exception 'The last card of the whole pool must not offer a manual restart';
    end if;

    event_id := event_id + 1;
    if public.act_restart_category(test_case.user_id, test_case.deck_id, event_id,
      test_case.openness) is not null then
      raise exception 'An exhausted pool must not restart a single category';
    end if;

    event_id := event_id + 1;
    if public.act_draw_card_with_status(test_case.user_id, test_case.deck_id, event_id, null)
        is distinct from empty_draw
      or public.act_draw_card(test_case.user_id, test_case.deck_id, event_id, null) is not null then
      raise exception 'A fully exhausted pool must return no card and no manual restart';
    end if;

    event_id := event_id + 1;
    if public.act_draw_card_with_status(test_case.user_id, test_case.deck_id, event_id, test_case.openness)
        is distinct from empty_draw
      or public.act_draw_card_with_status(test_case.user_id, test_case.deck_id, last_opening_id,
        test_case.openness) is distinct from last_opening
      or public.act_read_active_card(test_case.user_id, test_case.deck_id)
        is distinct from current_card -> 'card' then
      raise exception 'Neither an empty click nor a replay can replace the active card';
    end if;

    if public.act_read_card_remaining(test_case.user_id, test_case.other_deck_id)
        is distinct from other_deck_stock
      or public.act_read_card_remaining(test_case.other_user_id, test_case.deck_id)
        is distinct from other_user_stock then
      raise exception 'Restarts must not change another deck or user';
    end if;

    perform public.act_draw_card(test_case.other_user_id, test_case.deck_id, test_case.first_update,
      test_case.awareness);
    perform public.act_draw_card(test_case.other_user_id, test_case.deck_id, test_case.first_update + 1,
      test_case.openness);
    current_card := public.act_draw_card_with_status(test_case.other_user_id, test_case.deck_id,
      test_case.first_update + 2, null);
    if current_card ->> 'exhausted_category' is null
      or current_card ->> 'exhausted_category' is distinct from current_card -> 'card' ->> 'category' then
      raise exception 'A general draw must offer the exhausted category if another card remains';
    end if;
  end loop;
end;
$$;

do $$
declare
  service_user constant name := 'service_role';
  public_functions constant regprocedure[] := array[
    'public.act_draw_card_with_status(bigint,text,bigint,text)'::regprocedure,
    'public.act_restart_category(bigint,text,bigint,text)'::regprocedure
  ];
  eligibility_check constant regprocedure := 'public.act_can_restart_card_category(bigint,text,text)';
  restart_receipts constant regclass := 'public.act_card_category_restart_receipts';
  nonserver_users constant name[] := array['anon', 'authenticated']::name[];
begin
  if exists (
    select 1
    from unnest(nonserver_users) as users(role_name)
    cross join unnest(public_functions) as endpoints(function_name)
    where has_function_privilege(role_name, function_name, 'execute')
  ) or exists (
    select 1 from unnest(public_functions) as endpoints(function_name)
    where not has_function_privilege(service_user, function_name, 'execute')
  ) then
    raise exception 'Only the server role may call the new RPCs';
  end if;

  if exists (
    select 1 from unnest(array_append(nonserver_users, service_user)) as users(role_name)
    where has_function_privilege(role_name, eligibility_check, 'execute')
      or has_table_privilege(role_name, restart_receipts, 'select, insert, update, delete, truncate')
  ) or not (select relrowsecurity from pg_catalog.pg_class where oid = restart_receipts) then
    raise exception 'The eligibility check and restart receipts must stay private';
  end if;
end;
$$;
