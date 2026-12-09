do $test$
declare
  fixture pg_temp.act_favorite_test_case%rowtype;
  start_update constant bigint := 1;
  draw_update constant bigint := 2;
  add_update constant bigint := 3;
  duplicate_add_update constant bigint := 4;
  remove_update constant bigint := 5;
  missing_update constant bigint := 6;
  original_update constant bigint := 7;
  menu_before jsonb;
  active_before jsonb;
  added boolean;
  added_again boolean;
  removed boolean;
  replayed boolean;
  original_added boolean;
begin
  select * into strict fixture from pg_temp.act_favorite_test_case;

  if has_table_privilege('anon', 'public.act_card_favorites', 'SELECT')
    or has_table_privilege('authenticated', 'public.act_card_favorites', 'INSERT,DELETE')
    or has_table_privilege('service_role', 'public.act_card_favorites', 'SELECT,INSERT,DELETE')
    or has_function_privilege('anon', 'public.act_read_card_favorite(bigint,text,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.act_set_card_favorite(bigint,text,text,bigint,boolean)', 'EXECUTE')
  then
    raise exception 'Favorites require the server RPCs';
  end if;

  set local role service_role;
  perform public.act_apply_deck_action(fixture.actor_id, fixture.test_deck, start_update, 'start', null, null);
  perform public.act_apply_deck_action(fixture.actor_id, fixture.test_deck, draw_update, 'draw', fixture.draw_category, null);
  menu_before := public.act_read_card_menu_state(fixture.actor_id, fixture.test_deck);
  active_before := public.act_read_active_card_with_reset_version(fixture.actor_id, fixture.test_deck);
  if active_before -> 'card' ->> 'id' is distinct from fixture.next_card_id
    or public.act_read_card_favorite(fixture.actor_id, fixture.test_deck, fixture.card_id) is distinct from false
    or public.act_set_card_favorite(fixture.actor_id, fixture.test_deck, fixture.card_id, draw_update, true) is not null
    or public.act_set_card_favorite(fixture.actor_id, fixture.test_deck, fixture.missing_id, missing_update, true) is not null
    or public.act_set_card_favorite(fixture.actor_id, fixture.original_deck, fixture.card_id, original_update, true) is not null
  then
    raise exception 'A valid photo can save a catalog card without changing the active card';
  end if;

  added := public.act_set_card_favorite(fixture.actor_id, fixture.test_deck, fixture.card_id, add_update, true);
  added_again := public.act_set_card_favorite(fixture.actor_id, fixture.test_deck, fixture.card_id, duplicate_add_update, true);
  if added is distinct from true
    or added_again is distinct from true
    or public.act_read_card_favorite(fixture.actor_id, fixture.test_deck, fixture.card_id) is distinct from true
    or public.act_read_card_favorite(fixture.other_id, fixture.test_deck, fixture.card_id) is distinct from false
    or public.act_apply_deck_action(fixture.actor_id, fixture.test_deck, add_update, 'draw', fixture.draw_category, null) is not null
  then
    raise exception 'Duplicate favorite requests and another account cannot change the user scope';
  end if;

  removed := public.act_set_card_favorite(fixture.actor_id, fixture.test_deck, fixture.card_id, remove_update, false);
  replayed := public.act_set_card_favorite(fixture.actor_id, fixture.test_deck, fixture.card_id, add_update, true);
  if removed is distinct from false
    or replayed is distinct from false
    or public.act_read_card_favorite(fixture.actor_id, fixture.test_deck, fixture.card_id) is distinct from false
    or public.act_read_card_menu_state(fixture.actor_id, fixture.test_deck) is distinct from menu_before
    or public.act_read_active_card_with_reset_version(fixture.actor_id, fixture.test_deck) is distinct from active_before
  then
    raise exception 'Old retries must preserve the newer removal, active card and all remaining counts';
  end if;
  reset role;

  insert into public.act_deck_access (telegram_user_id, use_original_deck)
    values (fixture.actor_id, true);

  set local role service_role;
  original_added := public.act_set_card_favorite(fixture.actor_id, fixture.original_deck, fixture.card_id, original_update, true);
  if public.act_read_card_favorite(fixture.actor_id, fixture.test_deck, fixture.card_id) is not null
    or public.act_set_card_favorite(fixture.actor_id, fixture.original_deck, fixture.card_id, add_update, true) is not null
    or original_added is distinct from true
    or public.act_read_card_favorite(fixture.actor_id, fixture.original_deck, fixture.card_id) is distinct from true
  then
    raise exception 'The same card ID is scoped to the current deck, including replay';
  end if;
  reset role;

  update public.act_deck_access set use_original_deck = false
    where telegram_user_id = fixture.actor_id;
  set local role service_role;
  if public.act_set_card_favorite(fixture.actor_id, fixture.original_deck, fixture.card_id, original_update, false) is not null
    or public.act_read_card_favorite(fixture.actor_id, fixture.test_deck, fixture.card_id) is distinct from false then
    raise exception 'Revoked access suppresses the original action and leaves the test scope unchanged';
  end if;
  reset role;

  if (select count(*) from public.act_card_favorites) <> 1
    or not exists (select 1 from public.act_card_favorites as favorite
      where favorite.telegram_user_id = fixture.actor_id and favorite.deck_id = fixture.original_deck
        and favorite.card_id = fixture.card_id)
  then
    raise exception 'The saved original survives an access change';
  end if;
end;
$test$;

do $test$
declare
  fixture pg_temp.act_favorite_test_case%rowtype;
  updates pg_temp.act_favorite_order_case%rowtype;
  is_removed boolean;
  is_delayed_favorite boolean;
  is_other_favorite boolean;
  is_favorite_after_idle boolean;
begin
  select * into strict fixture from pg_temp.act_favorite_test_case;
  select * into strict updates from pg_temp.act_favorite_order_case;

  set local role service_role;
  is_removed := public.act_set_card_favorite(fixture.other_id, fixture.test_deck, fixture.card_id, updates.later_remove, false);
  is_delayed_favorite := public.act_set_card_favorite(fixture.other_id, fixture.test_deck, fixture.card_id, updates.earlier_add, true);
  is_other_favorite := public.act_set_card_favorite(fixture.other_id, fixture.test_deck, fixture.next_card_id, updates.earlier_other_card, true);
  if is_removed is distinct from false
    or is_delayed_favorite is distinct from false
    or is_other_favorite is distinct from true then
    raise exception 'An unrecorded older delivery must preserve the newer action only for the same card';
  end if;
  if public.act_set_card_favorite(fixture.other_id, fixture.test_deck, fixture.next_card_id, updates.later_remove, true) is not null then
    raise exception 'A favorite receipt is scoped to the requested card';
  end if;
  reset role;

  update public.act_deck_action_receipts
    set favorite_order_until = updates.expired_at
    where telegram_user_id = fixture.other_id and favorite_card_id = fixture.card_id;

  set local role service_role;
  is_favorite_after_idle := public.act_set_card_favorite(
    fixture.other_id, fixture.test_deck, fixture.card_id, updates.first_after_idle, true
  );
  if is_favorite_after_idle is distinct from true then
    raise exception 'The first fresh update after the delivery window can have a lower ID';
  end if;
  reset role;
end;
$test$;
