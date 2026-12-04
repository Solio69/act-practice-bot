do $migration$
begin
  lock table public.act_card_progress in exclusive mode;
  lock table public.act_menu_entries in share row exclusive mode;

  create table public.act_deck_access (
    telegram_user_id bigint primary key check (telegram_user_id > 0),
    use_original_deck boolean not null
  );
  alter table public.act_deck_access enable row level security;
  revoke all on table public.act_deck_access from public, anon, authenticated, service_role;

  create table public.act_deck_action_receipts (
    telegram_user_id bigint not null check (telegram_user_id > 0),
    update_id bigint not null check (update_id >= 0),
    deck_id text not null check (deck_id in ('original', 'test')),
    action text not null check (action in ('start', 'draw', 'restart', 'reset')),
    primary key (telegram_user_id, update_id)
  );
  alter table public.act_deck_action_receipts enable row level security;
  revoke all on table public.act_deck_action_receipts from public, anon, authenticated, service_role;

  create function public.act_lock_deck_access_user(p_telegram_user_id bigint)
  returns void
  language sql
  volatile
  security invoker
  set search_path = ''
  as $function$
    select pg_advisory_xact_lock(hashtextextended('ACT deck access/' || p_telegram_user_id::text, 0));
  $function$;

  create function public.act_lock_deck_access_write()
  returns trigger
  language plpgsql
  volatile
  security invoker
  set search_path = ''
  as $function$
  begin
    if tg_op = 'DELETE' then
      perform public.act_lock_deck_access_user(old.telegram_user_id);
      return old;
    end if;

    if tg_op = 'UPDATE' and new.telegram_user_id is distinct from old.telegram_user_id then
      raise exception 'Telegram user ID is immutable' using errcode = '22023';
    end if;

    perform public.act_lock_deck_access_user(new.telegram_user_id);
    return new;
  end;
  $function$;

  create trigger act_lock_deck_access_write
    before insert or update or delete on public.act_deck_access
    for each row execute function public.act_lock_deck_access_write();

  create function public.act_read_deck_access(p_telegram_user_id bigint)
  returns boolean
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $function$
  begin
    if p_telegram_user_id is null or p_telegram_user_id <= 0 then
      raise exception 'Invalid Telegram user ID' using errcode = '22023';
    end if;

    return coalesce(
      (select access.use_original_deck from public.act_deck_access as access
        where access.telegram_user_id = p_telegram_user_id),
      false
    );
  end;
  $function$;

  create function public.act_has_prior_deck_action(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_update_id bigint
  )
  returns boolean
  language sql
  stable
  security invoker
  set search_path = ''
  as $function$
    select exists (
      select 1 from public.act_card_draw_receipts as receipt
      where receipt.telegram_user_id = p_telegram_user_id and receipt.deck_id = p_deck_id
        and receipt.update_id = p_update_id
    ) or exists (
      select 1 from public.act_card_category_restart_receipts as receipt
      where receipt.telegram_user_id = p_telegram_user_id and receipt.deck_id = p_deck_id
        and receipt.update_id = p_update_id
    ) or exists (
      select 1 from public.act_card_reset_receipts as receipt
      where receipt.telegram_user_id = p_telegram_user_id and receipt.deck_id = p_deck_id
        and receipt.update_id = p_update_id
    ) or exists (
      select 1 from public.act_menu_entries as entry
      where entry.telegram_user_id = p_telegram_user_id and entry.deck_id = p_deck_id
        and entry.first_start_update_id = p_update_id
    );
  $function$;

  create function public.act_apply_deck_action(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_update_id bigint,
    p_action text,
    p_category text,
    p_entry_version uuid
  )
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $function$
  declare
    current_deck text;
    other_deck text;
    prior_receipt public.act_deck_action_receipts%rowtype;
    is_replayed boolean;
  begin
    if not public.act_is_card_progress_event_valid(p_telegram_user_id, p_deck_id, p_update_id)
      or p_action is null or p_action not in ('start', 'draw', 'restart', 'reset')
      or (p_action = 'restart' and p_category is null)
      or (p_category is not null and p_action not in ('draw', 'restart'))
      or (p_category is not null and p_category not in ('openness', 'awareness', 'engagement'))
      or (p_entry_version is not null and p_action <> 'reset')
    then
      raise exception 'Invalid deck action' using errcode = '22023';
    end if;

    perform public.act_lock_deck_access_user(p_telegram_user_id);
    current_deck := case when public.act_read_deck_access(p_telegram_user_id) then 'original' else 'test' end;
    if current_deck <> p_deck_id then
      return null;
    end if;

    select receipt.* into prior_receipt from public.act_deck_action_receipts as receipt
      where receipt.telegram_user_id = p_telegram_user_id and receipt.update_id = p_update_id;
    is_replayed := found;
    if is_replayed and (prior_receipt.deck_id <> p_deck_id or prior_receipt.action <> p_action) then
      return null;
    end if;

    other_deck := case when p_deck_id = 'original' then 'test' else 'original' end;
    if not is_replayed and public.act_has_prior_deck_action(p_telegram_user_id, other_deck, p_update_id) then
      return null;
    end if;

    if not is_replayed then
      insert into public.act_deck_action_receipts (telegram_user_id, update_id, deck_id, action)
        values (p_telegram_user_id, p_update_id, p_deck_id, p_action);
    end if;

    if is_replayed and p_action = 'start' then
      return jsonb_build_object('result', exists (
        select 1 from public.act_menu_entries as entry
        where entry.telegram_user_id = p_telegram_user_id and entry.deck_id = p_deck_id
          and entry.first_start_update_id = p_update_id
      ));
    end if;

    return jsonb_build_object('result', case p_action
      when 'start' then to_jsonb(public.act_register_menu_start(p_telegram_user_id, p_deck_id, p_update_id))
      when 'draw' then public.act_draw_card_with_status(p_telegram_user_id, p_deck_id, p_update_id, p_category)
      when 'restart' then to_jsonb(public.act_restart_category(p_telegram_user_id, p_deck_id, p_update_id, p_category))
      when 'reset' then public.act_reset_card_progress(p_telegram_user_id, p_deck_id, p_update_id, p_entry_version)
    end);
  end;
  $function$;

  create function public.act_can_deliver_deck_response(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_update_id bigint,
    p_reset_version uuid
  )
  returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $function$
    select case
      when p_deck_id is distinct from (
        case when public.act_read_deck_access(p_telegram_user_id) then 'original' else 'test' end
      ) then false
      when p_update_id is not null
        then public.act_can_deliver_card_update(p_telegram_user_id, p_deck_id, p_update_id)
      else public.act_read_card_reset_epoch(p_telegram_user_id, p_deck_id) is not distinct from p_reset_version
    end;
  $function$;

  revoke execute on function public.act_lock_deck_access_user(bigint),
    public.act_lock_deck_access_write(),
    public.act_has_prior_deck_action(bigint, text, bigint),
    public.act_register_menu_start(bigint, text, bigint),
    public.act_draw_card(bigint, text, bigint, text),
    public.act_draw_card_with_status(bigint, text, bigint, text),
    public.act_restart_category(bigint, text, bigint, text),
    public.act_reset_menu_start(bigint, text, uuid),
    public.act_reset_card_progress(bigint, text, bigint, uuid),
    public.act_can_deliver_card_update(bigint, text, bigint),
    public.act_read_card_reset_epoch(bigint, text)
    from public, anon, authenticated, service_role;

  revoke execute on function public.act_read_deck_access(bigint),
    public.act_apply_deck_action(bigint, text, bigint, text, text, uuid),
    public.act_can_deliver_deck_response(bigint, text, bigint, uuid)
    from public, anon, authenticated;
  grant execute on function public.act_read_deck_access(bigint),
    public.act_apply_deck_action(bigint, text, bigint, text, text, uuid),
    public.act_can_deliver_deck_response(bigint, text, bigint, uuid)
    to service_role;
end;
$migration$;
