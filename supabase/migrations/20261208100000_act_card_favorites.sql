do $migration$
begin
  create table public.act_card_favorites (
    telegram_user_id bigint not null check (telegram_user_id > 0),
    deck_id text not null,
    card_id text not null,
    primary key (telegram_user_id, deck_id, card_id),
    foreign key (deck_id, card_id) references public.act_cards (deck_id, id)
  );
  alter table public.act_card_favorites enable row level security;
  revoke all on table public.act_card_favorites from public, anon, authenticated, service_role;

  alter table public.act_deck_action_receipts
    add column favorite_card_id text,
    add column favorite_order_until timestamptz,
    drop constraint act_deck_action_receipts_action_check,
    add constraint act_deck_action_receipts_action_check
      check (action in ('start', 'draw', 'restart', 'reset', 'favorite')),
    add constraint act_deck_action_receipts_favorite_check
      check ((action = 'favorite') = (favorite_card_id is not null)
        and (action = 'favorite') = (favorite_order_until is not null));

  create index act_favorite_receipts_order_idx on public.act_deck_action_receipts
    (telegram_user_id, deck_id, favorite_card_id, update_id)
    where action = 'favorite';

  create function public.act_read_card_favorite(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_card_id text
  )
  returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $function$
    select case
      when p_deck_id = (
        case when public.act_read_deck_access(p_telegram_user_id) then 'original' else 'test' end
      ) and exists (
        select 1 from public.act_cards as card
        where card.deck_id = p_deck_id and card.id = p_card_id
      ) then exists (
        select 1 from public.act_card_favorites as favorite
        where favorite.telegram_user_id = p_telegram_user_id
          and favorite.deck_id = p_deck_id and favorite.card_id = p_card_id
      )
    end;
  $function$;

  create function public.act_set_card_favorite(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_card_id text,
    p_update_id bigint,
    p_is_favorite boolean
  )
  returns boolean
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $function$
  declare
    is_favorite boolean;
    is_superseded boolean;
    received_at timestamptz;
    telegram_delivery_window constant interval := interval '24 hours';
    prior_receipt public.act_deck_action_receipts%rowtype;
  begin
    if not public.act_is_card_progress_event_valid(p_telegram_user_id, p_deck_id, p_update_id)
      or p_is_favorite is null then
      raise exception 'Invalid favorite action' using errcode = '22023';
    end if;

    perform public.act_lock_deck_access_user(p_telegram_user_id);
    is_favorite := public.act_read_card_favorite(p_telegram_user_id, p_deck_id, p_card_id);
    if is_favorite is null then
      return null;
    end if;

    select receipt.* into prior_receipt from public.act_deck_action_receipts as receipt
      where receipt.telegram_user_id = p_telegram_user_id and receipt.update_id = p_update_id;
    if found then
      if prior_receipt.deck_id <> p_deck_id
        or prior_receipt.favorite_card_id is distinct from p_card_id then
        return null;
      end if;
      return is_favorite;
    end if;

    if public.act_has_prior_deck_action(p_telegram_user_id, 'original', p_update_id)
      or public.act_has_prior_deck_action(p_telegram_user_id, 'test', p_update_id) then
      return null;
    end if;

    received_at := clock_timestamp();
    is_superseded := exists (
      select 1 from public.act_deck_action_receipts as receipt
      where receipt.telegram_user_id = p_telegram_user_id
        and receipt.deck_id = p_deck_id and receipt.action = 'favorite'
        and receipt.favorite_card_id = p_card_id and receipt.update_id > p_update_id
        and received_at < receipt.favorite_order_until
    );

    insert into public.act_deck_action_receipts (
      telegram_user_id, update_id, deck_id, action, favorite_card_id, favorite_order_until
    ) values (
      p_telegram_user_id, p_update_id, p_deck_id, 'favorite', p_card_id,
      received_at + telegram_delivery_window
    );
    if is_superseded or is_favorite is not distinct from p_is_favorite then
      return is_favorite;
    end if;

    if p_is_favorite then
      insert into public.act_card_favorites (telegram_user_id, deck_id, card_id)
        values (p_telegram_user_id, p_deck_id, p_card_id);
    else
      delete from public.act_card_favorites as favorite
        where favorite.telegram_user_id = p_telegram_user_id
          and favorite.deck_id = p_deck_id and favorite.card_id = p_card_id;
    end if;
    return p_is_favorite;
  end;
  $function$;

  revoke execute on function public.act_read_card_favorite(bigint, text, text),
    public.act_set_card_favorite(bigint, text, text, bigint, boolean)
    from public, anon, authenticated;
  grant execute on function public.act_read_card_favorite(bigint, text, text),
    public.act_set_card_favorite(bigint, text, text, bigint, boolean)
    to service_role;
end;
$migration$;
