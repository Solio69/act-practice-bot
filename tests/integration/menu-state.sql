do $$
declare
  test_start record;
  is_first_start boolean;
begin
  for test_start in select * from pg_temp.act_menu_test_starts order by step loop
    is_first_start := public.act_register_menu_start(
      test_start.telegram_user_id,
      test_start.deck_id,
      test_start.update_id
    );
    if is_first_start is distinct from test_start.is_first_start then
      raise exception 'Unexpected menu result at step %. Expected %, got %',
        test_start.step, test_start.is_first_start, is_first_start;
    end if;
  end loop;
end;
$$;

do $$
declare
  blocked_role name;
  menu_start_rpc constant regprocedure := 'public.act_register_menu_start(bigint,text,bigint)';
  menu_reset_rpc constant regprocedure := 'public.act_reset_menu_start(bigint,text,uuid)';
  menu_entries constant regclass := 'public.act_menu_entries';
begin
  for blocked_role in select role_name from pg_temp.act_menu_test_blocked_roles loop
    if has_function_privilege(blocked_role, menu_start_rpc, 'execute') then
      raise exception 'Unexpected permission to register a start for %', blocked_role;
    end if;
    if has_function_privilege(blocked_role, menu_reset_rpc, 'execute') then
      raise exception 'Unexpected permission to reset a start for %', blocked_role;
    end if;
    if has_table_privilege(blocked_role, menu_entries, 'select, insert, update, delete, truncate') then
      raise exception 'Unexpected permission to access menu entries for %', blocked_role;
    end if;
  end loop;

  if has_table_privilege('service_role', menu_entries, 'update, delete, truncate') then
    raise exception 'The role used for registration must preserve stored starts';
  end if;
end;
$$;

do $$
declare
  reset_case pg_temp.act_menu_test_reset%rowtype;
  first_version uuid;
  recreated_version uuid;
begin
  select * into strict reset_case from pg_temp.act_menu_test_reset;
  select entry_version into strict first_version
    from public.act_menu_entries
    where telegram_user_id = reset_case.telegram_user_id and deck_id = reset_case.deck_id;

  if public.act_reset_menu_start(
    reset_case.telegram_user_id, reset_case.deck_id, reset_case.unknown_version
  ) is distinct from false then
    raise exception 'A confirmation for a different version must not reset a start';
  end if;

  if public.act_reset_menu_start(
    reset_case.telegram_user_id, reset_case.deck_id, first_version
  ) is distinct from true then
    raise exception 'A confirmation for the current version must reset the start';
  end if;

  if public.act_reset_menu_start(
    reset_case.telegram_user_id, reset_case.deck_id, first_version
  ) is distinct from false then
    raise exception 'Repeating a reset with a missing entry must return false';
  end if;

  if public.act_register_menu_start(
    reset_case.telegram_user_id, reset_case.deck_id, reset_case.first_start_update_id
  ) is distinct from true then
    raise exception 'The same start update must register a first start after reset';
  end if;

  select entry_version into strict recreated_version
    from public.act_menu_entries
    where telegram_user_id = reset_case.telegram_user_id and deck_id = reset_case.deck_id;

  if first_version = recreated_version then
    raise exception 'Recreating a start must assign a new version';
  end if;

  if public.act_reset_menu_start(
    reset_case.telegram_user_id, reset_case.deck_id, first_version
  ) is distinct from false then
    raise exception 'An old confirmation must not reset a recreated start';
  end if;

  perform 1
    from public.act_menu_entries
    where telegram_user_id = reset_case.telegram_user_id
      and deck_id = reset_case.deck_id and entry_version = recreated_version;
  if not found then
    raise exception 'A recreated start must survive an old confirmation';
  end if;

  perform 1
    from public.act_menu_entries
    where telegram_user_id = reset_case.other_user_id and deck_id = reset_case.deck_id;
  if not found then
    raise exception 'A reset must preserve starts of other users';
  end if;

  perform 1
    from public.act_menu_entries
    where telegram_user_id = reset_case.telegram_user_id and deck_id = reset_case.other_deck_id;
  if not found then
    raise exception 'A reset must preserve starts of other decks';
  end if;
end;
$$;
