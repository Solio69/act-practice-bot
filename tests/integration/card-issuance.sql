do $$
declare
  test_case pg_temp.act_issuance_test_case%rowtype;
  first_draw jsonb;
  second_draw jsonb;
  other_deck_draw jsonb;
  remaining_after_second jsonb;
  expected_after_second jsonb;
  second_category text;
  active_card_id text;
  last_card jsonb;
  deck_size integer;
begin
  select * into strict test_case from pg_temp.act_issuance_test_case;

  if public.act_read_card_remaining(test_case.user_id, test_case.deck_id)
    is distinct from test_case.initial_remaining then
    raise exception 'A fresh deck must have its full stock';
  end if;

  if public.act_read_card_menu_state(test_case.user_id, test_case.deck_id)
      is distinct from jsonb_build_object('remaining', test_case.initial_remaining,
        'is_active_card_available', false)
    or public.act_read_active_card(test_case.user_id, test_case.deck_id) is not null then
    raise exception 'A fresh deck must show the full stock and no active card';
  end if;

  if exists (select 1 from public.act_card_progress
    where telegram_user_id = test_case.user_id and deck_id = test_case.deck_id) then
    raise exception 'Reading a fresh deck must not create progress';
  end if;

  first_draw := public.act_draw_card(test_case.user_id, test_case.deck_id,
    test_case.first_update, test_case.category);
  if first_draw is distinct from test_case.first_card then
    raise exception 'A category draw must return its only matching card';
  end if;

  if public.act_read_card_remaining(test_case.user_id, test_case.deck_id)
    is distinct from test_case.remaining_after_first then
    raise exception 'A category draw must consume its card from the shared pool';
  end if;

  if public.act_read_card_menu_state(test_case.user_id, test_case.deck_id)
      is distinct from jsonb_build_object('remaining', test_case.remaining_after_first,
        'is_active_card_available', true)
    or public.act_read_active_card(test_case.user_id, test_case.deck_id)
      is distinct from first_draw then
    raise exception 'The menu and active card must both reflect the first draw';
  end if;

  second_draw := public.act_draw_card(test_case.user_id, test_case.deck_id,
    test_case.second_update, null);
  if second_draw is null or second_draw ->> 'id' = first_draw ->> 'id'
    or second_draw ->> 'deck_id' is distinct from test_case.deck_id then
    raise exception 'A general draw must choose a different card from the same deck';
  end if;

  second_category := second_draw ->> 'category';
  expected_after_second := jsonb_set(
    test_case.remaining_after_first,
    array[second_category],
    to_jsonb((test_case.remaining_after_first ->> second_category)::integer - 1)
  );
  remaining_after_second := public.act_read_card_remaining(test_case.user_id, test_case.deck_id);
  if remaining_after_second is distinct from expected_after_second then
    raise exception 'A general draw must decrement only the selected category';
  end if;

  if public.act_read_active_card(test_case.user_id, test_case.deck_id)
      is distinct from second_draw
    or public.act_read_card_menu_state(test_case.user_id, test_case.deck_id)
      is distinct from jsonb_build_object('remaining', expected_after_second,
        'is_active_card_available', true) then
    raise exception 'Reading the new active card must preserve the entire stock';
  end if;

  if public.act_draw_card(test_case.user_id, test_case.deck_id,
    test_case.empty_update, test_case.category) is not null then
    raise exception 'An exhausted category must return no card';
  end if;

  update public.act_cards set storage_path = test_case.replacement_path,
    category = test_case.replacement_category
    where deck_id = test_case.deck_id and id = first_draw ->> 'id';

  insert into public.act_cards (deck_id, id, title, category, storage_path)
    values (test_case.deck_id, test_case.added_card ->> 'id', test_case.added_card ->> 'title',
      test_case.added_card ->> 'category', test_case.added_card ->> 'storage_path');

  if public.act_draw_card(test_case.user_id, test_case.deck_id,
    test_case.first_update, test_case.category) is distinct from first_draw then
    raise exception 'Replay must preserve the previous image and category';
  end if;

  if public.act_draw_card(test_case.user_id, test_case.deck_id,
    test_case.empty_update, test_case.category) is not null then
    raise exception 'The same exhausted event must stay empty after a card becomes available';
  end if;

  select progress.active_card_id into strict active_card_id
    from public.act_card_progress as progress
    where progress.telegram_user_id = test_case.user_id and progress.deck_id = test_case.deck_id;
  if active_card_id is distinct from second_draw ->> 'id' then
    raise exception 'Empty and replayed draws must preserve the latest active card';
  end if;

  if public.act_read_active_card(test_case.user_id, test_case.deck_id)
    is distinct from second_draw then
    raise exception 'Repeated access must return the latest active card after draw replay';
  end if;

  if (select count(*) from public.act_issued_cards
    where telegram_user_id = test_case.user_id and deck_id = test_case.deck_id) <> 2 then
    raise exception 'Only two draws may consume stock';
  end if;

  if (select count(*) from public.act_card_draw_receipts
    where telegram_user_id = test_case.user_id and deck_id = test_case.deck_id) <> 3 then
    raise exception 'Reading the active card must not create draw receipts';
  end if;

  if public.act_read_card_remaining(test_case.other_user_id, test_case.deck_id)
    is distinct from test_case.remaining_after_import
    or public.act_read_card_remaining(test_case.user_id, test_case.other_deck_id)
      is distinct from test_case.other_deck_remaining then
    raise exception 'The pool must stay independent across users and decks';
  end if;

  if public.act_read_active_card(test_case.other_user_id, test_case.deck_id) is not null
    or public.act_read_active_card(test_case.user_id, test_case.other_deck_id) is not null
    or public.act_read_card_menu_state(test_case.other_user_id, test_case.deck_id)
      is distinct from jsonb_build_object('remaining', test_case.remaining_after_import,
        'is_active_card_available', false)
    or public.act_read_card_menu_state(test_case.user_id, test_case.other_deck_id)
      is distinct from jsonb_build_object('remaining', test_case.other_deck_remaining,
        'is_active_card_available', false) then
    raise exception 'The active card and menu must be isolated by user and deck';
  end if;

  other_deck_draw := public.act_draw_card(test_case.user_id, test_case.other_deck_id,
    test_case.first_update, test_case.category);
  if other_deck_draw ->> 'deck_id' is distinct from test_case.other_deck_id then
    raise exception 'The receipt key must distinguish decks even for matching update IDs';
  end if;

  if other_deck_draw ->> 'id' is distinct from first_draw ->> 'id'
    or public.act_read_active_card(test_case.user_id, test_case.other_deck_id)
      is distinct from other_deck_draw
    or public.act_read_active_card(test_case.user_id, test_case.deck_id)
      is distinct from second_draw then
    raise exception 'Matching catalog IDs must resolve to the requested deck';
  end if;

  select count(*) into deck_size from public.act_cards where deck_id = test_case.deck_id;
  for draw_index in 1..deck_size loop
    last_card := public.act_draw_card(
      test_case.other_user_id, test_case.deck_id, draw_index, null
    );
    if last_card is null then
      raise exception 'A general draw must return a card until the full deck is exhausted';
    end if;
  end loop;

  if public.act_read_card_remaining(test_case.other_user_id, test_case.deck_id)
    is distinct from test_case.remaining_after_import then
    raise exception 'The last general draw must restore all stock immediately';
  end if;

  select progress.active_card_id into strict active_card_id
    from public.act_card_progress as progress
    where progress.telegram_user_id = test_case.other_user_id
      and progress.deck_id = test_case.deck_id;
  if active_card_id is distinct from last_card ->> 'id' then
    raise exception 'A new cycle must preserve the final card';
  end if;

  if public.act_read_active_card(test_case.other_user_id, test_case.deck_id)
      is distinct from last_card
    or public.act_read_card_menu_state(test_case.other_user_id, test_case.deck_id)
      is distinct from jsonb_build_object('remaining', test_case.remaining_after_import,
        'is_active_card_available', true) then
    raise exception 'The final card must remain available when the deck starts a new cycle';
  end if;
end;
$$;

do $$
declare
  request pg_temp.act_issuance_invalid_requests%rowtype;
begin
  for request in select * from pg_temp.act_issuance_invalid_requests loop
    begin
      perform public.act_draw_card(request.user_id, request.deck_id, request.update_id, request.category);
      raise exception 'Draw accepted an invalid request. Case %', request.scenario;
    exception when invalid_parameter_value then
      null;
    end;

    if not request.invalid_read then
      continue;
    end if;

    begin
      perform public.act_read_card_remaining(request.user_id, request.deck_id);
      raise exception 'Read accepted an invalid request. Case %', request.scenario;
    exception when invalid_parameter_value then
      null;
    end;

    begin
      perform public.act_read_card_menu_state(request.user_id, request.deck_id);
      raise exception 'Menu accepted an invalid request. Case %', request.scenario;
    exception when invalid_parameter_value then
      null;
    end;

    begin
      perform public.act_read_active_card(request.user_id, request.deck_id);
      raise exception 'Active card accepted an invalid request. Case %', request.scenario;
    exception when invalid_parameter_value then
      null;
    end;
  end loop;
end;
$$;

do $$
declare
  client_roles constant name[] := array['anon', 'authenticated']::name[];
  server_role constant name := 'service_role';
  raw_draw_rpc constant regprocedure := 'public.act_draw_card(bigint,text,bigint,text)';
  blocked_role name;
  private_table regclass;
  private_rpc regprocedure;
begin
  foreach private_table in array array[
    'public.act_card_progress'::regclass, 'public.act_issued_cards'::regclass,
    'public.act_card_draw_receipts'::regclass
  ] loop
    if not (select relrowsecurity from pg_catalog.pg_class where oid = private_table) then
      raise exception 'Expected RLS on %', private_table;
    end if;

    select role_name into blocked_role
      from unnest(array_append(client_roles, server_role)) as roles(role_name)
      where has_table_privilege(role_name, private_table, 'select, insert, update, delete, truncate')
      limit 1;
    if found then
      raise exception 'Unexpected direct privilege on % for %', private_table, blocked_role;
    end if;
  end loop;

  if exists (
    select 1 from unnest(array_append(client_roles, server_role)) as roles(role_name)
    where has_function_privilege(role_name, raw_draw_rpc, 'execute')
  ) then
    raise exception 'The original draw function must stay internal to the guarded route';
  end if;

  foreach private_rpc in array array[
    'public.act_read_card_remaining(bigint,text)'::regprocedure,
    'public.act_read_card_menu_state(bigint,text)'::regprocedure,
    'public.act_read_active_card(bigint,text)'::regprocedure
  ] loop
    select role_name into blocked_role
      from unnest(client_roles) as roles(role_name)
      where has_function_privilege(role_name, private_rpc, 'execute')
      limit 1;
    if found then
      raise exception 'Unexpected privilege to execute % for %', private_rpc, blocked_role;
    end if;

    if not has_function_privilege(server_role, private_rpc, 'execute') then
      raise exception 'Missing server privilege to execute %', private_rpc;
    end if;
  end loop;
end;
$$;
