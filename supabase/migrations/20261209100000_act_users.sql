do $migration$
begin
  lock table public.act_deck_access in access exclusive mode nowait;
  lock table public.act_menu_entries, public.act_card_progress,
    public.act_issued_cards, public.act_card_favorites, public.act_deck_action_receipts,
    public.act_card_draw_receipts, public.act_card_category_restart_receipts,
    public.act_card_reset_receipts in share row exclusive mode nowait;

  alter table public.act_deck_access rename to act_users;
  alter table public.act_users alter column use_original_deck set default false;

  -- Запросы со старым телом функции продолжают читать те же строки.
  create view public.act_deck_access with (security_invoker = true) as
    select telegram_user_id, use_original_deck from public.act_users;
  revoke all on public.act_deck_access from public, anon, authenticated, service_role;

  -- Миграция уже держит исключительную блокировку таблицы.
  alter table public.act_users disable trigger act_lock_deck_access_write;
  insert into public.act_users (telegram_user_id)
    select telegram_user_id from public.act_menu_entries
    union select telegram_user_id from public.act_card_progress
    union select telegram_user_id from public.act_issued_cards
    union select telegram_user_id from public.act_card_favorites
    union select telegram_user_id from public.act_deck_action_receipts
    union select telegram_user_id from public.act_card_draw_receipts
    union select telegram_user_id from public.act_card_category_restart_receipts
    union select telegram_user_id from public.act_card_reset_receipts
    on conflict (telegram_user_id) do nothing;
  alter table public.act_users enable trigger act_lock_deck_access_write;

  create or replace function public.act_read_deck_access(p_telegram_user_id bigint)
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
      (select account.use_original_deck from public.act_users as account
        where account.telegram_user_id = p_telegram_user_id),
      false
    );
  end;
  $function$;

  create function public.act_ensure_user_deck_access(p_telegram_user_id bigint)
  returns boolean
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $function$
  declare
    original_deck_access boolean;
  begin
    if p_telegram_user_id is null or p_telegram_user_id <= 0 then
      raise exception 'Invalid Telegram user ID' using errcode = '22023';
    end if;

    select account.use_original_deck into original_deck_access
      from public.act_users as account where account.telegram_user_id = p_telegram_user_id;
    if found then
      return original_deck_access;
    end if;

    insert into public.act_users (telegram_user_id) values (p_telegram_user_id)
      on conflict (telegram_user_id) do nothing;
    return public.act_read_deck_access(p_telegram_user_id);
  end;
  $function$;

  create function public.act_register_receipt_user()
  returns trigger
  language plpgsql
  volatile
  security invoker
  set search_path = ''
  as $function$
  begin
    perform public.act_ensure_user_deck_access(new.telegram_user_id);
    return new;
  end;
  $function$;

  create trigger act_register_receipt_user
    after insert on public.act_deck_action_receipts
    for each row execute function public.act_register_receipt_user();

  revoke execute on function public.act_register_receipt_user()
    from public, anon, authenticated, service_role;
  revoke execute on function public.act_ensure_user_deck_access(bigint)
    from public, anon, authenticated;
  grant execute on function public.act_ensure_user_deck_access(bigint)
    to service_role;
end;
$migration$;
