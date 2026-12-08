do $$
declare
  test_row pg_temp.act_card_test_rows%rowtype;
  has_catalog_row boolean;
begin
  for test_row in select * from pg_temp.act_card_test_rows loop
    begin
      insert into public.act_cards (deck_id, id, title, category, storage_path)
        values (test_row.deck_id, test_row.id, test_row.title,
          test_row.category, test_row.storage_path);

      if not test_row.is_valid then
        raise exception 'An invalid catalog row was accepted. Case %', test_row.scenario;
      end if;
    exception when check_violation then
      if test_row.is_valid then
        raise;
      end if;
    end;
  end loop;

  for test_row in select * from pg_temp.act_card_test_rows where is_valid loop
    select exists (
      select 1 from public.act_cards
      where deck_id = test_row.deck_id and id = test_row.id
        and title = test_row.title and category = test_row.category
        and storage_path = test_row.storage_path
    ) into has_catalog_row;

    if not has_catalog_row then
      raise exception 'A valid catalog row is missing. Case %', test_row.scenario;
    end if;

    begin
      insert into public.act_cards (deck_id, id, title, category, storage_path)
        values (test_row.deck_id, test_row.id, test_row.title,
          test_row.category, test_row.storage_path);
      raise exception 'A duplicate catalog row was accepted. Case %', test_row.scenario;
    exception when unique_violation then
      null;
    end;
  end loop;
end;
$$;

do $$
declare
  catalog constant regclass := 'public.act_cards';
  blocked_role name;
  required_permission text;
begin
  if not (select relrowsecurity from pg_catalog.pg_class where oid = catalog) then
    raise exception 'The catalog must have row-level security enabled';
  end if;

  for blocked_role in
    select rolname from pg_catalog.pg_roles where rolname in ('anon', 'authenticated')
  loop
    if has_table_privilege(
      blocked_role, catalog, 'select, insert, update, delete, truncate, references, trigger'
    ) then
      raise exception 'Unexpected catalog permission for %', blocked_role;
    end if;
  end loop;

  foreach required_permission in array array['select', 'insert', 'update'] loop
    if not has_table_privilege('service_role', catalog, required_permission) then
      raise exception 'Missing catalog permission for service_role. Permission %', required_permission;
    end if;
  end loop;

  if has_table_privilege('service_role', catalog, 'delete, truncate, references, trigger') then
    raise exception 'Unexpected admin catalog permission for service_role';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = catalog and contype = 'u'
      and conkey = array[(
        select attnum from pg_catalog.pg_attribute
        where attrelid = catalog and attname = 'storage_path'
      )]
  ) then
    raise exception 'Storage object paths must be unique';
  end if;
end;
$$;
