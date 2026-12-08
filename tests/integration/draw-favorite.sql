do $test$
declare
  fixture pg_temp.act_draw_favorite_case%rowtype;
  current_deck text;
  other_deck text;
  update_base bigint;
  neighbor_save constant bigint := 1;
  empty_click constant bigint := 2;
  first_save constant bigint := 3;
  single_click constant bigint := 4;
  second_save constant bigint := 5;
  delayed_click constant bigint := 6;
  multiple_click constant bigint := 7;
  manual_click constant bigint := 8;
  removed_click constant bigint := 9;
  resaved_click constant bigint := 10;
  another_click constant bigint := 11;
  reset_click constant bigint := 12;
  denied_click constant bigint := 13;
  selected jsonb;
  selected_id text;
  other_saved_id text;
  other_save_order bigint;
  entries jsonb;
  remaining jsonb;
  reset_version uuid;
begin
  select * into strict fixture from pg_temp.act_draw_favorite_case;
  if has_function_privilege('anon', 'public.act_draw_saved_favorite(bigint,text,bigint)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.act_draw_saved_favorite(bigint,text,bigint)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.act_draw_saved_favorite(bigint,text,bigint)', 'EXECUTE')
    or has_function_privilege('service_role', 'public.act_read_favorite_draw_card(bigint,text,bigint)', 'EXECUTE')
    or has_function_privilege('service_role', 'public.act_apply_favorite_activation(bigint,text,text,bigint,bigint,text)', 'EXECUTE')
  then
    raise exception 'Favorite draw must be server-only and its internal helpers unavailable';
  end if;

  foreach current_deck in array fixture.decks loop
    other_deck := case when current_deck = fixture.decks[1] then fixture.decks[2] else fixture.decks[1] end;
    update_base := case when current_deck = 'original' then 200 else 100 end;
    insert into public.act_deck_access (telegram_user_id, use_original_deck)
      values (fixture.actor_id, current_deck = 'original'), (fixture.other_id, current_deck = 'original')
      on conflict (telegram_user_id) do update set use_original_deck = excluded.use_original_deck;
    set local role service_role;

    perform public.act_set_card_favorite(fixture.other_id, current_deck, fixture.other_id_card, update_base + neighbor_save, true);
    selected := public.act_draw_saved_favorite(fixture.actor_id, current_deck, update_base + empty_click);
    if selected is not null or public.act_can_deliver_deck_response(fixture.actor_id, current_deck, update_base + empty_click, null) then
      raise exception 'Empty favorites must ignore a neighbor card and suppress delivery';
    end if;

    remaining := public.act_read_card_remaining(fixture.actor_id, current_deck);
    perform public.act_set_card_favorite(fixture.actor_id, current_deck, fixture.first_id, update_base + first_save, true);
    selected := public.act_draw_saved_favorite(fixture.actor_id, current_deck, update_base + single_click);
    if selected ->> 'id' is distinct from fixture.first_id
      or selected ->> 'deck_id' is distinct from current_deck
      or selected ->> 'category' is distinct from 'openness'
      or selected ->> 'storage_path' is distinct from current_deck || '/' || fixture.first_id || '/' || repeat('a',64) || '.png'
      or public.act_draw_saved_favorite(fixture.actor_id, other_deck, update_base + single_click) is not null
      or public.act_draw_saved_favorite(fixture.actor_id, current_deck, update_base + empty_click) is not null
      or public.act_read_active_card_with_reset_version(fixture.actor_id, current_deck) -> 'card' is distinct from selected
    then
      raise exception 'One saved card must become active and an old empty event cannot select it';
    end if;

    perform public.act_set_card_favorite(fixture.actor_id, current_deck, fixture.second_id, update_base + second_save, true);
    entries := public.act_read_card_favorites(fixture.actor_id, current_deck);

    if public.act_draw_saved_favorite(fixture.actor_id, other_deck, update_base + denied_click) is not null then
      raise exception 'A request using the deck read before access changed must be denied';
    end if;
    if public.act_draw_saved_favorite(fixture.actor_id, current_deck, update_base + denied_click) is not null
      or public.act_can_deliver_deck_response(fixture.actor_id, current_deck, update_base + denied_click, null)
      or public.act_read_favorite_view(fixture.actor_id, current_deck) ->> 'active_card_id' is distinct from fixture.first_id
    then
      raise exception 'Redelivery must not redraw a denied event in the newly available deck';
    end if;
    selected := public.act_draw_saved_favorite(fixture.actor_id, current_deck, update_base + multiple_click);
    selected_id := selected ->> 'id';
    if selected_id is null or selected_id not in (fixture.first_id, fixture.second_id)
      or public.act_read_active_card_with_reset_version(fixture.actor_id, current_deck) -> 'card' is distinct from selected
      or public.act_read_card_menu_with_favorites(fixture.actor_id, current_deck) is distinct from
        jsonb_build_object('remaining', remaining, 'favorite_count', 2, 'is_active_card_available', true)
      or public.act_read_card_favorites(fixture.actor_id, current_deck) is distinct from entries
      or public.act_draw_saved_favorite(fixture.actor_id, current_deck, update_base + delayed_click) is not null
    then
      raise exception 'Draw must stay in the saved list, preserve all counts and honor newer selections';
    end if;

    other_saved_id := case when selected_id = fixture.first_id then fixture.second_id else fixture.first_id end;
    select (entry ->> 'save_order')::bigint into strict other_save_order
      from jsonb_array_elements(entries) as entry where entry ->> 'card_id' = other_saved_id;
    perform public.act_activate_saved_favorite(fixture.actor_id, current_deck, other_saved_id, other_save_order, update_base + manual_click);
    if public.act_draw_saved_favorite(fixture.actor_id, current_deck, update_base + multiple_click) is distinct from selected
      or public.act_draw_saved_favorite(fixture.actor_id, current_deck, update_base + manual_click) is not null
      or not public.act_can_deliver_deck_response(fixture.actor_id, current_deck, update_base + multiple_click, null)
      or public.act_read_favorite_view(fixture.actor_id, current_deck) ->> 'active_card_id' is distinct from other_saved_id
    then
      raise exception 'Replay must return the registered selection without replacing a newer active card';
    end if;

    reset role;
    update public.act_deck_access set use_original_deck = current_deck <> 'original'
      where telegram_user_id = fixture.actor_id;
    set local role service_role;
    if public.act_draw_saved_favorite(fixture.actor_id, current_deck, update_base + multiple_click) is not null
      or public.act_draw_saved_favorite(fixture.actor_id, other_deck, update_base + multiple_click) is not null
      or public.act_can_deliver_deck_response(fixture.actor_id, current_deck, update_base + multiple_click, null)
    then
      raise exception 'Revoked access must suppress replay in both decks';
    end if;
    reset role;
    update public.act_deck_access set use_original_deck = current_deck = 'original'
      where telegram_user_id = fixture.actor_id;
    set local role service_role;

    perform public.act_set_card_favorite(fixture.actor_id, current_deck, selected_id, update_base + removed_click, false);
    perform public.act_set_card_favorite(fixture.actor_id, current_deck, selected_id, update_base + resaved_click, true);
    if public.act_draw_saved_favorite(fixture.actor_id, current_deck, update_base + multiple_click) is not null
      or public.act_can_deliver_deck_response(fixture.actor_id, current_deck, update_base + multiple_click, null)
    then
      raise exception 'Resaving the same ID cannot authorize a previous generation';
    end if;

    selected := public.act_draw_saved_favorite(fixture.actor_id, current_deck, update_base + another_click);
    reset_version := public.act_read_card_reset_version(fixture.actor_id, current_deck);
    perform public.act_apply_deck_action(fixture.actor_id, current_deck, update_base + reset_click, 'reset', null, reset_version);
    if selected is null
      or public.act_draw_saved_favorite(fixture.actor_id, current_deck, update_base + another_click) is not null
      or public.act_can_deliver_deck_response(fixture.actor_id, current_deck, update_base + another_click, null)
      or public.act_read_favorite_view(fixture.actor_id, current_deck)
        is distinct from jsonb_build_object('entries', '[]'::jsonb, 'active_card_id', null)
      or public.act_read_card_favorites(fixture.other_id, current_deck) -> 0 ->> 'card_id' is distinct from fixture.other_id_card
    then
      raise exception 'Reset must suppress old delivery and preserve another user’s saved card';
    end if;
    reset role;
  end loop;
end;
$test$;
