do $test$
declare
  fixture pg_temp.act_users_case%rowtype;
  outcome jsonb;
  entry_version uuid;
  client_roles constant name[] := array['anon', 'authenticated'];
  account_function constant regprocedure := 'public.act_ensure_user_deck_access(bigint)';
  legacy_function constant regprocedure := 'public.act_read_deck_access(bigint)';
  trigger_function constant regprocedure := 'public.act_register_receipt_user()';
begin
  select * into strict fixture from pg_temp.act_users_case;
  if exists (
    select from unnest(client_roles) as roles(role_name)
    where has_function_privilege(role_name, account_function, 'execute')
      or has_function_privilege(role_name, legacy_function, 'execute')
  ) or exists (
    select from unnest(array_append(client_roles, 'service_role')) as roles(role_name)
    where has_table_privilege(role_name, 'public.act_users', 'select, insert, update, delete')
      or has_table_privilege(role_name, 'public.act_deck_access', 'select, insert, update, delete')
      or has_function_privilege(role_name, trigger_function, 'execute')
  ) or not has_function_privilege('service_role', account_function, 'execute')
    or not has_function_privilege('service_role', legacy_function, 'execute')
    or not exists (
      select from pg_class where oid = 'public.act_users'::regclass
        and relkind = 'r' and relrowsecurity
    )
  then raise exception 'The user registry and compatibility view must stay private'; end if;

  set local role service_role;
  if public.act_read_deck_access(fixture.actor_id) is distinct from false then
    raise exception 'The previous RPC must still read a missing user as test access';
  end if;
  reset role;
  if exists(select from public.act_users where telegram_user_id=fixture.actor_id) then
    raise exception 'The previous access check must remain a read';
  end if;

  set local role service_role;
  if public.act_ensure_user_deck_access(fixture.actor_id) is distinct from false
    or public.act_ensure_user_deck_access(fixture.actor_id) is distinct from false
  then raise exception 'New and repeat requests must choose the test deck'; end if;
  outcome := public.act_apply_deck_action(fixture.actor_id,'test',fixture.test_start_id,'start',null,null);
  if outcome->'result' is distinct from 'true'::jsonb then
    raise exception 'A new account must retain the test first entry behavior';
  end if;
  perform public.act_apply_deck_action(fixture.legacy_actor_id,'test',fixture.test_start_id,'start',null,null);
  reset role;

  if (select count(*) from public.act_users where telegram_user_id=fixture.actor_id and not use_original_deck) <> 1
    or not exists(select from public.act_users where telegram_user_id=fixture.legacy_actor_id and not use_original_deck)
  then raise exception 'A supported request from either webhook version must leave one user'; end if;

  update public.act_users set use_original_deck=true where telegram_user_id=fixture.actor_id;
  if (select use_original_deck from public.act_deck_access where telegram_user_id=fixture.actor_id) is distinct from true then
    raise exception 'A query compiled with the previous relation must see the same flag';
  end if;
  set local role service_role;
  if public.act_ensure_user_deck_access(fixture.actor_id) is distinct from true then
    raise exception 'Registration must preserve the newly enabled original deck';
  end if;
  perform public.act_apply_deck_action(fixture.actor_id,'original',fixture.original_start_id,'start',null,null);
  outcome := public.act_apply_deck_action(fixture.actor_id,'original',fixture.draw_id,'draw','openness',null);
  if outcome->'result'->'card'->>'id' is distinct from fixture.card_id
    or not public.act_can_deliver_deck_response(fixture.actor_id,'original',fixture.draw_id,null)
  then raise exception 'Original deck selection and delivery must work'; end if;

  entry_version := public.act_read_card_reset_version(fixture.actor_id,'original');
  outcome := public.act_apply_deck_action(fixture.actor_id,'original',fixture.reset_id,'reset',null,entry_version);
  if outcome->'result' is null
    or public.act_ensure_user_deck_access(fixture.actor_id) is distinct from true
    or public.act_read_active_card_with_reset_version(fixture.actor_id,'original')->>'card' is not null
  then raise exception 'Reset must remove progress and preserve the original deck flag'; end if;
  reset role;

  if not exists(
    select from public.act_menu_entries where telegram_user_id=fixture.actor_id and deck_id='test'
  ) then raise exception 'Reset must keep the other deck'; end if;
  update public.act_users set use_original_deck=false where telegram_user_id=fixture.actor_id;
  set local role service_role;
  if public.act_ensure_user_deck_access(fixture.actor_id) is distinct from false then
    raise exception 'A later operation must pick up the revoked flag';
  end if;
  reset role;
end;
$test$;
