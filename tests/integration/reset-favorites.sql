do $test$
declare
  fixture pg_temp.act_reset_favorites_case%rowtype;
  scope_index integer;
  deck_id text;
  other_deck text;
  is_original boolean;
  update_base bigint;
  start_offset constant bigint := 1;
  save_offset constant bigint := 2;
  late_save_offset constant bigint := 3;
  draw_offset constant bigint := 4;
  stale_reset_offset constant bigint := 8;
  reset_offset constant bigint := 10;
  new_save_offset constant bigint := 11;
  save_delayed_card_offset constant bigint := 12;
  full_remaining jsonb;
  entry_version uuid;
  reset_result jsonb;
  late_result boolean;
begin
  select * into strict fixture from pg_temp.act_reset_favorites_case;

  if has_function_privilege('anon', 'public.act_clear_favorites_after_reset()', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.act_guard_favorite_receipt_after_reset()', 'EXECUTE')
    or has_function_privilege('service_role', 'public.act_is_favorite_event_behind_reset(bigint,text,bigint)', 'EXECUTE')
  then
    raise exception 'Reset triggers must stay internal';
  end if;

  for scope_index in 1..cardinality(fixture.decks) loop
    deck_id := fixture.decks[scope_index];
    is_original := deck_id = 'original';
    update_base := scope_index * 100;
    insert into public.act_deck_access (telegram_user_id, use_original_deck)
      values (fixture.actor_id, is_original), (fixture.other_id, is_original)
      on conflict (telegram_user_id) do update set use_original_deck = excluded.use_original_deck;
    set local role service_role;
    perform public.act_set_card_favorite(fixture.actor_id, deck_id, fixture.favorite_id, update_base + save_offset, true);
    perform public.act_set_card_favorite(fixture.other_id, deck_id, fixture.favorite_id, update_base + save_offset, true);
    reset role;
  end loop;

  for scope_index in 1..cardinality(fixture.decks) loop
    deck_id := fixture.decks[scope_index];
    other_deck := fixture.decks[cardinality(fixture.decks) + 1 - scope_index];
    is_original := deck_id = 'original';
    update_base := scope_index * 100;
    update public.act_deck_access set use_original_deck = is_original
      where telegram_user_id in (fixture.actor_id, fixture.other_id);
    set local role service_role;

    perform public.act_apply_deck_action(fixture.actor_id, deck_id, update_base + start_offset, 'start', null, null);
    entry_version := public.act_read_card_reset_version(fixture.actor_id, deck_id);
    full_remaining := public.act_read_card_remaining(fixture.actor_id, deck_id);
    perform public.act_apply_deck_action(fixture.actor_id, deck_id, update_base + draw_offset, 'draw', fixture.draw_category, null);
    if public.act_apply_deck_action(fixture.actor_id, deck_id, update_base + stale_reset_offset, 'reset', null, fixture.stale_version)
      is distinct from jsonb_build_object('result', null)
      or public.act_read_card_favorite(fixture.actor_id, deck_id, fixture.favorite_id) is distinct from true
    then
      raise exception 'An outdated confirmation must keep favorites';
    end if;

    reset_result := public.act_apply_deck_action(fixture.actor_id, deck_id, update_base + reset_offset, 'reset', null, entry_version);
    if reset_result is distinct from jsonb_build_object('result', full_remaining)
      or public.act_read_card_favorites(fixture.actor_id, deck_id) is distinct from '[]'::jsonb
      or public.act_read_card_menu_with_favorites(fixture.actor_id, deck_id)
        is distinct from jsonb_build_object('remaining', full_remaining, 'is_active_card_available', false, 'favorite_count', 0)
    then
      raise exception 'Confirmed reset did not clear favorites and restore progress in %', deck_id;
    end if;
    if public.act_read_card_favorite(fixture.other_id, deck_id, fixture.favorite_id) is distinct from true then
      raise exception 'An unrelated user lost a favorite';
    end if;
    reset role;
    if not exists (
      select 1 from public.act_card_favorites as favorite
      where favorite.telegram_user_id = fixture.actor_id and favorite.deck_id = other_deck
        and favorite.card_id = fixture.favorite_id
    ) then
      raise exception 'The same user lost a favorite in the opposite deck';
    end if;

    set local role service_role;
    late_result := public.act_set_card_favorite(fixture.actor_id, deck_id, fixture.late_favorite_id, update_base + late_save_offset, true);
    if late_result is not null then
      raise exception 'A delayed save must return a suppressed result';
    end if;
    if public.act_read_card_favorites(fixture.actor_id, deck_id) is distinct from '[]'::jsonb then
      raise exception 'A delayed save repopulated the reset deck';
    end if;

    perform public.act_set_card_favorite(fixture.actor_id, deck_id, fixture.favorite_id, update_base + new_save_offset, true);
    late_result := public.act_set_card_favorite(fixture.actor_id, deck_id, fixture.favorite_id, update_base + save_offset, true);
    if late_result is not null then
      raise exception 'A replay from before the reset must return a suppressed result';
    end if;
    if public.act_apply_deck_action(fixture.actor_id, deck_id, update_base + reset_offset, 'reset', null, entry_version)
      is distinct from reset_result
      or public.act_read_card_favorite(fixture.actor_id, deck_id, fixture.favorite_id) is distinct from true
    then
      raise exception 'Repeated reset removed a fresh save';
    end if;
    reset role;

    update public.act_card_progress as progress set reset_fence_until = '-infinity'
      where progress.telegram_user_id = fixture.actor_id and progress.deck_id = fixture.decks[scope_index];
    set local role service_role;
    perform public.act_set_card_favorite(fixture.actor_id, deck_id, fixture.late_favorite_id, update_base + save_delayed_card_offset, true);
    late_result := public.act_set_card_favorite(fixture.actor_id, deck_id, fixture.late_favorite_id, update_base + late_save_offset, true);
    if late_result is not null
      or public.act_read_card_favorite(fixture.actor_id, deck_id, fixture.late_favorite_id) is distinct from true then
      raise exception 'A suppressed event must stay silent after the reset window and keep the fresh save';
    end if;
    reset role;
  end loop;
end;
$test$;

create function pg_temp.act_reject_test_favorite_removal()
returns trigger language plpgsql
as $test$
begin
  raise exception 'Synthetic favorite deletion failed' using errcode = 'P0200';
end;
$test$;

create trigger act_reject_test_favorite_removal
  before delete on public.act_card_favorites
  for each row execute function pg_temp.act_reject_test_favorite_removal();

do $test$
declare
  fixture pg_temp.act_reset_favorites_case%rowtype;
  start_update constant bigint := 301;
  draw_update constant bigint := 302;
  reset_update constant bigint := 303;
  current_deck text;
  entry_version uuid;
  previous_menu jsonb;
  previous_card jsonb;
  previous_list jsonb;
  is_reset_rejected boolean := false;
begin
  select * into strict fixture from pg_temp.act_reset_favorites_case;
  current_deck := fixture.decks[2];
  set local role service_role;
  perform public.act_apply_deck_action(fixture.actor_id, current_deck, start_update, 'start', null, null);
  perform public.act_apply_deck_action(fixture.actor_id, current_deck, draw_update, 'draw', fixture.draw_category, null);
  entry_version := public.act_read_card_reset_version(fixture.actor_id, current_deck);
  previous_menu := public.act_read_card_menu_with_favorites(fixture.actor_id, current_deck);
  previous_card := public.act_read_active_card_with_reset_version(fixture.actor_id, current_deck);
  previous_list := public.act_read_card_favorites(fixture.actor_id, current_deck);

  begin
    perform public.act_apply_deck_action(fixture.actor_id, current_deck, reset_update, 'reset', null, entry_version);
  exception when sqlstate 'P0200' then
    is_reset_rejected := true;
  end;
  if not is_reset_rejected
    or public.act_read_card_menu_with_favorites(fixture.actor_id, current_deck) is distinct from previous_menu
    or public.act_read_active_card_with_reset_version(fixture.actor_id, current_deck) is distinct from previous_card
    or public.act_read_card_favorites(fixture.actor_id, current_deck) is distinct from previous_list
    or public.act_read_card_reset_version(fixture.actor_id, current_deck) is distinct from entry_version
  then
    raise exception 'A failure while deleting favorites must roll back the entire reset';
  end if;
  reset role;
  if exists (select 1 from public.act_deck_action_receipts as receipt
    where receipt.telegram_user_id = fixture.actor_id and receipt.update_id = reset_update)
    or exists (select 1 from public.act_card_reset_receipts as receipt
      where receipt.telegram_user_id = fixture.actor_id and receipt.update_id = reset_update)
  then
    raise exception 'A failed reset must not record a receipt';
  end if;
end;
$test$;

drop trigger act_reject_test_favorite_removal on public.act_card_favorites;
drop function pg_temp.act_reject_test_favorite_removal();
