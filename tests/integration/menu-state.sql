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
  menu_entries constant regclass := 'public.act_menu_entries';
begin
  for blocked_role in select role_name from pg_temp.act_menu_test_blocked_roles loop
    if has_function_privilege(blocked_role, menu_start_rpc, 'execute') then
      raise exception 'Unexpected permission to register a start for %', blocked_role;
    end if;
    if has_table_privilege(blocked_role, menu_entries, 'select, insert, update, delete, truncate') then
      raise exception 'Unexpected permission to access menu entries for %', blocked_role;
    end if;
  end loop;

  if has_table_privilege(current_user, menu_entries, 'update, delete, truncate') then
    raise exception 'The role used for registration must preserve stored starts';
  end if;
end;
$$;
