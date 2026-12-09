do $test$
declare
  fixture pg_temp.act_favorite_browser_case%rowtype;
  draw_event constant bigint := 1;
  first_save constant bigint := 2;
  second_save constant bigint := 3;
  removal constant bigint := 4;
  save_again constant bigint := 5;
  stale_removal constant bigint := 6;
  original_save constant bigint := 7;
  empty_event constant bigint := 8;
  menu_before jsonb;
  active_before jsonb;
  saved jsonb;
  previous_order bigint;
  replacement_order bigint;
  result boolean;
begin
  select * into strict fixture from pg_temp.act_favorite_browser_case;

  if has_function_privilege('authenticated', 'public.act_read_card_favorites(bigint,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.act_read_card_menu_with_favorites(bigint,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.act_remove_saved_favorite(bigint,text,text,bigint,bigint)', 'EXECUTE')
  then
    raise exception 'Favorite browser RPCs must be available to the server role only';
  end if;

  set local role service_role;
  perform public.act_apply_deck_action(fixture.actor_id, fixture.test_deck, draw_event, 'draw', fixture.draw_category, null);
  menu_before := public.act_read_card_menu_state(fixture.actor_id, fixture.test_deck);
  active_before := public.act_read_active_card_with_reset_version(fixture.actor_id, fixture.test_deck);
  if public.act_read_card_favorites(fixture.actor_id, fixture.test_deck) is distinct from '[]'::jsonb
    or public.act_read_card_menu_with_favorites(fixture.actor_id, fixture.test_deck)
      is distinct from menu_before || '{"favorite_count":0}'::jsonb
  then
    raise exception 'Empty favorites must keep unchanged progress and zero count';
  end if;

  perform public.act_set_card_favorite(fixture.actor_id, fixture.test_deck, fixture.first_id, first_save, true);
  perform public.act_set_card_favorite(fixture.actor_id, fixture.test_deck, fixture.second_id, second_save, true);
  saved := public.act_read_card_favorites(fixture.actor_id, fixture.test_deck);
  previous_order := (saved -> 0 ->> 'save_order')::bigint;
  if jsonb_array_length(saved) <> 2
    or saved -> 0 ->> 'card_id' is distinct from fixture.second_id
    or saved -> 1 ->> 'card_id' is distinct from fixture.first_id
    or previous_order <= (saved -> 1 ->> 'save_order')::bigint
    or public.act_read_card_favorites(fixture.other_id, fixture.test_deck) is distinct from '[]'::jsonb
    or public.act_read_card_favorites(fixture.actor_id, fixture.original_deck) is not null
    or public.act_read_card_menu_with_favorites(fixture.actor_id, fixture.original_deck) is not null
    or public.act_read_card_menu_with_favorites(fixture.actor_id, fixture.test_deck)
      is distinct from menu_before || '{"favorite_count":2}'::jsonb
  then
    raise exception 'Latest saved must come first and both list and count must be scoped';
  end if;

  result := public.act_remove_saved_favorite(fixture.actor_id, fixture.test_deck, fixture.second_id, previous_order, removal);
  saved := public.act_read_card_favorites(fixture.actor_id, fixture.test_deck);
  if result is distinct from false or jsonb_array_length(saved) <> 1
    or saved -> 0 ->> 'card_id' is distinct from fixture.first_id
  then
    raise exception 'Removal must keep the neighboring favorite';
  end if;

  perform public.act_set_card_favorite(fixture.actor_id, fixture.test_deck, fixture.second_id, save_again, true);
  saved := public.act_read_card_favorites(fixture.actor_id, fixture.test_deck);
  replacement_order := (saved -> 0 ->> 'save_order')::bigint;
  if replacement_order is null or replacement_order <= previous_order then
    raise exception 'Resaving must allocate a newer order';
  end if;
  perform public.act_remove_saved_favorite(fixture.actor_id, fixture.test_deck, fixture.second_id, previous_order, removal);
  perform public.act_remove_saved_favorite(fixture.actor_id, fixture.test_deck, fixture.second_id, previous_order, stale_removal);
  perform public.act_remove_saved_favorite(fixture.other_id, fixture.test_deck, fixture.second_id, replacement_order, stale_removal);
  if public.act_read_card_favorites(fixture.actor_id, fixture.test_deck) is distinct from saved
    or public.act_read_card_menu_state(fixture.actor_id, fixture.test_deck) is distinct from menu_before
    or public.act_read_active_card_with_reset_version(fixture.actor_id, fixture.test_deck) is distinct from active_before
  then
    raise exception 'An old entry or another user must not remove a replacement or change progress';
  end if;
  reset role;

  insert into public.act_deck_access (telegram_user_id, use_original_deck)
    values (fixture.actor_id, true);
  set local role service_role;
  perform public.act_set_card_favorite(fixture.actor_id, fixture.original_deck, fixture.first_id, original_save, true);
  saved := public.act_read_card_favorites(fixture.actor_id, fixture.original_deck);
  if saved -> 0 ->> 'card_id' is distinct from fixture.first_id
    or not starts_with(saved -> 0 ->> 'storage_path', 'original/')
    or public.act_read_card_menu_with_favorites(fixture.actor_id, fixture.original_deck) ->> 'favorite_count' is distinct from '1'
    or public.act_remove_saved_favorite(fixture.actor_id, fixture.test_deck, fixture.second_id, replacement_order, empty_event) is not null
  then
    raise exception 'The same card ID must stay in the currently authorized deck';
  end if;

  result := public.act_remove_saved_favorite(fixture.actor_id, fixture.original_deck, fixture.first_id,
    (saved -> 0 ->> 'save_order')::bigint, empty_event);
  if result is distinct from false
    or public.act_read_card_favorites(fixture.actor_id, fixture.original_deck) is distinct from '[]'::jsonb
    or public.act_read_card_menu_with_favorites(fixture.actor_id, fixture.original_deck) ->> 'favorite_count' is distinct from '0'
  then
    raise exception 'Removing the last favorite must clear the list and the counter';
  end if;
  reset role;
end;
$test$;
