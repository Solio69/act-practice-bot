do $test$
declare
  fixture pg_temp.act_users_upgrade_case%rowtype;
  actual_users jsonb;
  expected_users jsonb;
begin
  select * into strict fixture from pg_temp.act_users_upgrade_case;
  select jsonb_object_agg(telegram_user_id,use_original_deck) into actual_users
    from public.act_users;
  expected_users := jsonb_build_object(
    fixture.allowed_id, true, fixture.disabled_id, false, fixture.menu_id, false,
    fixture.progress_id, false, fixture.favorite_id, false, fixture.action_id, false,
    fixture.restart_id, false
  );
  if actual_users is distinct from expected_users
    or 'public.act_users'::regclass::oid is distinct from fixture.old_table
  then raise exception 'Rename must retain flags and backfill the union of known users'; end if;

  if exists(
    select * from pg_temp.act_users_upgrade_snapshot
    except all select * from pg_temp.act_users_upgrade_state
  ) or exists(
    select * from pg_temp.act_users_upgrade_state
    except all select * from pg_temp.act_users_upgrade_snapshot
  ) then raise exception 'Existing progress, favorites and receipts must remain unchanged'; end if;
end;
$test$;
