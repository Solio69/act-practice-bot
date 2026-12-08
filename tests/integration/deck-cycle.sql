do $$
declare
  test_case pg_temp.act_deck_cycle_cases%rowtype;
  openness constant text := 'openness';
  awareness constant text := 'awareness';
  engagement constant text := 'engagement';
  event_id bigint;
  category_end_id bigint;
  restart_id bigint;
  last_draw_id bigint;
  category_end jsonb;
  last_draw jsonb;
  fresh_draw jsonb;
  old_last_draw jsonb;
  old_category_end jsonb;
  restored_cards integer;
  peer_stock jsonb;
  other_deck_stock jsonb;
begin
  for test_case in select * from pg_temp.act_deck_cycle_cases order by deck_id, user_id loop
    event_id := test_case.first_update;
    perform public.act_draw_card(test_case.peer_id, test_case.deck_id, event_id, openness);
    peer_stock := public.act_read_card_remaining(test_case.peer_id, test_case.deck_id);
    other_deck_stock := public.act_read_card_remaining(test_case.user_id, test_case.other_deck_id);

    perform public.act_draw_card(test_case.user_id, test_case.deck_id, event_id, openness);
    event_id := event_id + 1;
    category_end_id := event_id;
    category_end := public.act_draw_card_with_status(test_case.user_id, test_case.deck_id, event_id, openness);
    if category_end ->> 'exhausted_category' is distinct from openness then
      raise exception 'Exhausting only one category must still offer a manual restart';
    end if;

    event_id := event_id + 1;
    restart_id := event_id;
    restored_cards := public.act_restart_category(test_case.user_id, test_case.deck_id, event_id, openness);
    if restored_cards is distinct from (test_case.full_stock ->> openness)::integer then
      raise exception 'A restart receipt must be recorded before the full cycle';
    end if;

    event_id := event_id + 1;
    perform public.act_draw_card(test_case.user_id, test_case.deck_id, event_id, openness);
    event_id := event_id + 1;
    perform public.act_draw_card(test_case.user_id, test_case.deck_id, event_id, openness);
    event_id := event_id + 1;
    perform public.act_draw_card(test_case.user_id, test_case.deck_id, event_id, awareness);
    if public.act_read_card_remaining(test_case.user_id, test_case.deck_id)
      is distinct from test_case.precedes_cycle then
      raise exception 'A partial cycle must keep the actual stock';
    end if;

    event_id := event_id + 1;
    last_draw_id := event_id;
    last_draw := public.act_draw_card_with_status(test_case.user_id, test_case.deck_id,
      event_id, test_case.finish_category);
    if last_draw -> 'card' ->> 'id' is distinct from test_case.last_card_id
      or last_draw -> 'card' ->> 'category' is distinct from engagement
      or last_draw -> 'card' ->> 'deck_id' is distinct from test_case.deck_id
      or last_draw -> 'exhausted_category' is distinct from 'null'::jsonb then
      raise exception 'The final card must keep the existing response and expose no restart';
    end if;

    if public.act_read_card_menu_state(test_case.user_id, test_case.deck_id)
        is distinct from jsonb_build_object('remaining', test_case.full_stock, 'is_active_card_available', true)
      or public.act_read_active_card(test_case.user_id, test_case.deck_id)
        is distinct from last_draw -> 'card'
      or exists (select 1 from public.act_issued_cards
        where telegram_user_id = test_case.user_id and deck_id = test_case.deck_id) then
      raise exception 'The final draw must immediately restore all stock and keep the final card active';
    end if;

    event_id := event_id + 1;
    fresh_draw := public.act_draw_card_with_status(test_case.user_id, test_case.deck_id, event_id, awareness);
    if fresh_draw -> 'card' ->> 'id' is distinct from test_case.next_card_id
      or public.act_read_card_remaining(test_case.user_id, test_case.deck_id)
        is distinct from test_case.after_fresh_draw then
      raise exception 'Only a new draw may consume stock from the reopened cycle';
    end if;

    old_last_draw := public.act_draw_card_with_status(test_case.user_id, test_case.deck_id,
      last_draw_id, test_case.finish_category);
    old_category_end := public.act_draw_card_with_status(test_case.user_id, test_case.deck_id,
      category_end_id, openness);
    restored_cards := public.act_restart_category(test_case.user_id, test_case.deck_id, restart_id, openness);
    if old_last_draw is distinct from last_draw or old_category_end is distinct from category_end
      or restored_cards is distinct from (test_case.full_stock ->> openness)::integer
      or public.act_read_card_remaining(test_case.user_id, test_case.deck_id)
        is distinct from test_case.after_fresh_draw
      or public.act_read_active_card(test_case.user_id, test_case.deck_id)
        is distinct from fresh_draw -> 'card' then
      raise exception 'Prior replies must replay without updating the new cycle or active card';
    end if;

    if public.act_read_card_remaining(test_case.peer_id, test_case.deck_id)
        is distinct from peer_stock
      or public.act_read_card_remaining(test_case.user_id, test_case.other_deck_id)
        is distinct from other_deck_stock then
      raise exception 'The new cycle must preserve stock for other users and decks';
    end if;
  end loop;
end;
$$;

do $$
declare
  nonowner_roles constant name[] := array['anon', 'authenticated', 'service_role']::name[];
  private_functions constant regprocedure[] := array[
    'public.act_is_card_pool_exhausted(bigint,text)'::regprocedure,
    'public.act_restore_card_pool_after_draw()'::regprocedure
  ];
begin
  if exists (
    select 1
    from unnest(nonowner_roles) as roles(role_name)
    cross join unnest(private_functions) as endpoints(function_name)
    where has_function_privilege(role_name, function_name, 'execute')
  ) then
    raise exception 'Cycle helpers must only run inside the server-owned draw path';
  end if;
end;
$$;
