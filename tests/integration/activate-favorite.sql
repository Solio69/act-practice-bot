do $test$
declare
  fixture pg_temp.act_activate_favorite_case%rowtype;
  current_deck text;
  other_deck text;
  is_original boolean;
  update_base bigint;
  first_save_offset constant bigint := 1;
  second_save_offset constant bigint := 2;
  no_access_offset constant bigint := 3;
  first_activate_offset constant bigint := 4;
  late_first_offset constant bigint := 5;
  late_second_offset constant bigint := 6;
  draw_offset constant bigint := 7;
  second_activate_offset constant bigint := 8;
  remove_offset constant bigint := 9;
  resave_offset constant bigint := 10;
  stale_save_offset constant bigint := 11;
  reset_offset constant bigint := 12;
  separate_user_save_offset constant bigint := 20;
  delayed_draw_offset constant bigint := 21;
  late_reset_offset constant bigint := 22;
  after_reset_draw_offset constant bigint := 23;
  newer_activation_offset constant bigint := 24;
  save_after_reset_offset constant bigint := 25;
  delayed_draw_after_reset_offset constant bigint := 26;
  activation_after_reset_offset constant bigint := 27;
  first_order bigint;
  second_order bigint;
  entries jsonb;
  full_remaining jsonb;
  reduced_remaining jsonb;
  outcome boolean;
  late_draw_result jsonb;
  expected_remaining jsonb;
begin
  select * into strict fixture from pg_temp.act_activate_favorite_case;
  if has_function_privilege('anon', 'public.act_read_favorite_view(bigint,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.act_activate_saved_favorite(bigint,text,text,bigint,bigint)', 'EXECUTE')
    or has_function_privilege('service_role', 'public.act_read_newer_active_card(bigint,text,bigint)', 'EXECUTE')
    or has_function_privilege('service_role', 'public.act_keep_newer_active_card_after_draw()', 'EXECUTE')
  then
    raise exception 'Favorite activation and view snapshot are server-only';
  end if;

  foreach current_deck in array fixture.decks loop
    is_original := current_deck = 'original';
    other_deck := case when is_original then fixture.decks[1] else fixture.decks[2] end;
    update_base := case when is_original then 200 else 100 end;
    insert into public.act_deck_access (telegram_user_id, use_original_deck)
      values (fixture.actor_id, is_original), (fixture.other_id, is_original)
      on conflict (telegram_user_id) do update set use_original_deck = excluded.use_original_deck;
    set local role service_role;

    perform public.act_set_card_favorite(fixture.actor_id, current_deck, fixture.first_id, update_base + first_save_offset, true);
    perform public.act_set_card_favorite(fixture.actor_id, current_deck, fixture.second_id, update_base + second_save_offset, true);
    entries := public.act_read_card_favorites(fixture.actor_id, current_deck);
    first_order := (entries -> 1 ->> 'save_order')::bigint;
    second_order := (entries -> 0 ->> 'save_order')::bigint;
    full_remaining := public.act_read_card_remaining(fixture.actor_id, current_deck);
    if public.act_read_favorite_view(fixture.actor_id, current_deck)
      is distinct from jsonb_build_object('entries', entries, 'active_card_id', null)
      or public.act_read_favorite_view(fixture.actor_id, other_deck) is not null
      or public.act_activate_saved_favorite(fixture.actor_id, other_deck, fixture.first_id, first_order, update_base + no_access_offset) is not null
      or public.act_activate_saved_favorite(fixture.other_id, current_deck, fixture.first_id, first_order, update_base + no_access_offset) is not null
    then
      raise exception 'Activation requires the caller and the exact favorite in the available deck';
    end if;

    outcome := public.act_activate_saved_favorite(fixture.actor_id, current_deck, fixture.first_id, first_order, update_base + first_activate_offset);
    if outcome is distinct from true
      or public.act_read_favorite_view(fixture.actor_id, current_deck)
        is distinct from jsonb_build_object('entries', entries, 'active_card_id', fixture.first_id)
      or public.act_read_active_card_with_reset_version(fixture.actor_id, current_deck) -> 'card' ->> 'id' is distinct from fixture.first_id
      or public.act_read_card_menu_with_favorites(fixture.actor_id, current_deck)
        is distinct from jsonb_build_object('remaining', full_remaining, 'favorite_count', 2, 'is_active_card_available', true)
      or public.act_activate_saved_favorite(fixture.actor_id, current_deck, fixture.first_id, first_order, update_base + first_activate_offset) is distinct from true
      or public.act_activate_saved_favorite(fixture.actor_id, current_deck, fixture.second_id, second_order, update_base + first_activate_offset) is not null
    then
      raise exception 'First explicit activation must expose the same favorite without drawing';
    end if;

    perform public.act_apply_deck_action(fixture.actor_id, current_deck, update_base + draw_offset, 'draw', fixture.draw_category, null);
    reduced_remaining := public.act_read_card_remaining(fixture.actor_id, current_deck);
    if public.act_activate_saved_favorite(fixture.actor_id, current_deck, fixture.first_id, first_order, update_base + first_activate_offset) is not null
      or public.act_activate_saved_favorite(fixture.actor_id, current_deck, fixture.second_id, second_order, update_base + late_second_offset) is not null
      or public.act_read_favorite_view(fixture.actor_id, current_deck) ->> 'active_card_id' is distinct from fixture.draw_id
    then
      raise exception 'A later successful draw must survive a replay and a delayed first activation';
    end if;

    outcome := public.act_activate_saved_favorite(fixture.actor_id, current_deck, fixture.second_id, second_order, update_base + second_activate_offset);
    if outcome is distinct from true
      or public.act_activate_saved_favorite(fixture.actor_id, current_deck, fixture.first_id, first_order, update_base + late_first_offset) is not null
      or public.act_read_favorite_view(fixture.actor_id, current_deck)
        is distinct from jsonb_build_object('entries', entries, 'active_card_id', fixture.second_id)
      or public.act_read_card_remaining(fixture.actor_id, current_deck) is distinct from reduced_remaining
    then
      raise exception 'Selecting another favorite must change only the active reference';
    end if;

    perform public.act_set_card_favorite(fixture.actor_id, current_deck, fixture.second_id, update_base + remove_offset, false);
    perform public.act_set_card_favorite(fixture.actor_id, current_deck, fixture.second_id, update_base + resave_offset, true);
    if public.act_activate_saved_favorite(fixture.actor_id, current_deck, fixture.second_id, second_order, update_base + stale_save_offset) is not null then
      raise exception 'A previous save order must not activate a new copy';
    end if;

    perform public.act_apply_deck_action(fixture.actor_id, current_deck, update_base + reset_offset, 'reset', null, null);
    if public.act_activate_saved_favorite(fixture.actor_id, current_deck, fixture.second_id, second_order, update_base + second_activate_offset) is not null
      or public.act_read_favorite_view(fixture.actor_id, current_deck)
        is distinct from jsonb_build_object('entries', '[]'::jsonb, 'active_card_id', null)
      or public.act_read_card_remaining(fixture.actor_id, current_deck) is distinct from full_remaining
    then
      raise exception 'A replay must not recreate practice or favorite after reset';
    end if;

    perform public.act_set_card_favorite(fixture.other_id, current_deck, fixture.first_id,
      update_base + separate_user_save_offset, true);
    first_order := (public.act_read_card_favorites(fixture.other_id, current_deck) -> 0 ->> 'save_order')::bigint;
    outcome := public.act_activate_saved_favorite(fixture.other_id, current_deck, fixture.first_id,
      first_order, update_base + newer_activation_offset);
    if outcome is distinct from true then
      raise exception 'A valid favorite must be activated before the delayed draw arrives';
    end if;

    late_draw_result := public.act_apply_deck_action(fixture.other_id, current_deck,
      update_base + delayed_draw_offset, 'draw', fixture.draw_category, null);
    expected_remaining := jsonb_set(full_remaining, array[fixture.draw_category],
      to_jsonb((full_remaining ->> fixture.draw_category)::integer - 1));
    if late_draw_result #>> '{result,card,id}' is distinct from fixture.draw_id
      or public.act_read_card_remaining(fixture.other_id, current_deck) is distinct from expected_remaining
    then
      raise exception 'A delayed draw must still return one card and decrement its stock';
    end if;
    if public.act_read_favorite_view(fixture.other_id, current_deck) ->> 'active_card_id' is distinct from fixture.first_id then
      raise exception 'A delayed successful draw must preserve a later activation';
    end if;
    if public.act_apply_deck_action(fixture.other_id, current_deck,
      update_base + delayed_draw_offset, 'draw', fixture.draw_category, null) is distinct from late_draw_result
      or public.act_read_card_remaining(fixture.other_id, current_deck) is distinct from expected_remaining
    then
      raise exception 'A delayed draw replay must return its original card and preserve all remaining counts';
    end if;

    perform public.act_apply_deck_action(fixture.other_id, current_deck,
      update_base + late_reset_offset, 'reset', null, null);
    late_draw_result := public.act_apply_deck_action(fixture.other_id, current_deck,
      update_base + after_reset_draw_offset, 'draw', fixture.draw_category, null);
    if late_draw_result #>> '{result,card,id}' is distinct from fixture.draw_id
      or public.act_read_favorite_view(fixture.other_id, current_deck)
        is distinct from jsonb_build_object('entries', '[]'::jsonb, 'active_card_id', fixture.draw_id)
    then
      raise exception 'A draw after reset must not restore an activation from the previous reset epoch';
    end if;

    perform public.act_set_card_favorite(fixture.other_id, current_deck, fixture.first_id,
      update_base + save_after_reset_offset, true);
    first_order := (public.act_read_card_favorites(fixture.other_id, current_deck) -> 0 ->> 'save_order')::bigint;
    outcome := public.act_activate_saved_favorite(fixture.other_id, current_deck, fixture.first_id,
      first_order, update_base + activation_after_reset_offset);
    late_draw_result := public.act_apply_deck_action(fixture.other_id, current_deck,
      update_base + delayed_draw_after_reset_offset, 'draw', fixture.second_category, null);
    if outcome is distinct from true
      or late_draw_result #>> '{result,card,id}' is distinct from fixture.second_id
      or public.act_read_favorite_view(fixture.other_id, current_deck) ->> 'active_card_id' is distinct from fixture.first_id
    then
      raise exception 'A newer activation in the current reset epoch must still take precedence';
    end if;
    reset role;
  end loop;
end;
$test$;
