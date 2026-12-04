do $migration$
begin
  lock table public.act_card_progress in exclusive mode;
  lock table public.act_menu_entries in share row exclusive mode;

  alter table public.act_card_progress
    add column reset_version uuid,
    add column reset_update_id bigint check (reset_update_id >= 0),
    add column reset_fence_until timestamptz,
    add column is_reset_replay_open boolean not null default false,
    add check (
      (reset_version is null) = (reset_update_id is null)
      and (reset_version is null) = (reset_fence_until is null)
      and (not is_reset_replay_open or reset_version is not null)
    );

  create table public.act_card_reset_receipts (
    telegram_user_id bigint not null,
    deck_id text not null,
    update_id bigint not null check (update_id >= 0),
    remaining jsonb check (remaining is null or jsonb_typeof(remaining) = 'object'),
    primary key (telegram_user_id, deck_id, update_id),
    foreign key (telegram_user_id, deck_id)
      references public.act_card_progress (telegram_user_id, deck_id)
  );
  alter table public.act_card_reset_receipts enable row level security;
  revoke all on table public.act_card_reset_receipts from public, anon, authenticated, service_role;

  alter function public.act_draw_card_with_status(bigint, text, bigint, text)
    rename to act_draw_card_for_progress;
  alter function public.act_restart_category(bigint, text, bigint, text)
    rename to act_restart_category_for_progress;
  alter function public.act_register_menu_start(bigint, text, bigint)
    rename to act_register_menu_start_for_progress;

  create function public.act_is_card_progress_event_valid(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_update_id bigint
  )
  returns boolean
  language sql
  immutable
  security invoker
  set search_path = ''
  as $function$
    select coalesce(p_telegram_user_id > 0 and p_deck_id in ('original', 'test')
      and p_update_id >= 0, false);
  $function$;

  create function public.act_lock_card_progress(
    p_telegram_user_id bigint,
    p_deck_id text
  )
  returns public.act_card_progress
  language plpgsql
  volatile
  security invoker
  set search_path = ''
  as $function$
  begin
    insert into public.act_card_progress (telegram_user_id, deck_id)
      values (p_telegram_user_id, p_deck_id)
      on conflict (telegram_user_id, deck_id) do nothing;

    return (
      select progress from public.act_card_progress as progress
      where progress.telegram_user_id = p_telegram_user_id and progress.deck_id = p_deck_id
      for update
    );
  end;
  $function$;

  create function public.act_is_card_update_behind_reset(
    p_progress public.act_card_progress,
    p_update_id bigint
  )
  returns boolean
  language sql
  volatile
  security invoker
  set search_path = ''
  as $function$
    select coalesce(p_update_id <= p_progress.reset_update_id
      and clock_timestamp() < p_progress.reset_fence_until, false);
  $function$;

  create function public.act_guard_card_progress_write()
  returns trigger
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $function$
  declare
    locked_progress public.act_card_progress%rowtype;
    event_update_id bigint;
  begin
    if tg_table_name = 'act_menu_entries' then
      locked_progress := public.act_lock_card_progress(new.telegram_user_id, new.deck_id);
      event_update_id := new.first_start_update_id;
    else
      -- Выдача и перезапуск уже держат блокировку строки прогресса.
      select progress.* into locked_progress from public.act_card_progress as progress
        where progress.telegram_user_id = new.telegram_user_id and progress.deck_id = new.deck_id;
      event_update_id := new.update_id;
    end if;

    -- Клиент повторяет откатившуюся операцию через текущий RPC.
    if public.act_is_card_update_behind_reset(locked_progress, event_update_id) then
      raise exception 'Card progress write crossed a reset boundary' using errcode = '40001';
    end if;

    return new;
  end;
  $function$;

  create trigger act_guard_draw_receipt_after_reset
    before insert on public.act_card_draw_receipts
    for each row
    when (new.result is not null or new.exhausted_category is not null)
    execute function public.act_guard_card_progress_write();

  create trigger act_guard_restart_receipt_after_reset
    before update of restored_count on public.act_card_category_restart_receipts
    for each row
    when (new.restored_count > 0)
    execute function public.act_guard_card_progress_write();

  create trigger act_guard_menu_entry_after_reset
    before insert on public.act_menu_entries
    for each row
    execute function public.act_guard_card_progress_write();

  create function public.act_read_card_reset_epoch(
    p_telegram_user_id bigint,
    p_deck_id text
  )
  returns uuid
  language sql
  stable
  security definer
  set search_path = ''
  as $function$
    select progress.reset_version from public.act_card_progress as progress
    where progress.telegram_user_id = p_telegram_user_id and progress.deck_id = p_deck_id;
  $function$;

  create function public.act_read_card_reset_version(
    p_telegram_user_id bigint,
    p_deck_id text
  )
  returns uuid
  language sql
  stable
  security definer
  set search_path = ''
  as $function$
    select coalesce(
      (select entry.entry_version from public.act_menu_entries as entry
        where entry.telegram_user_id = p_telegram_user_id and entry.deck_id = p_deck_id),
      public.act_read_card_reset_epoch(p_telegram_user_id, p_deck_id)
    );
  $function$;

  create function public.act_read_active_card_with_reset_version(
    p_telegram_user_id bigint,
    p_deck_id text
  )
  returns jsonb
  language sql
  stable
  security definer
  set search_path = ''
  as $function$
    select jsonb_build_object(
      'card', public.act_read_active_card(p_telegram_user_id, p_deck_id),
      'reset_version', public.act_read_card_reset_epoch(p_telegram_user_id, p_deck_id)
    );
  $function$;

  create function public.act_can_deliver_card_update(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_update_id bigint
  )
  returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $function$
    select exists (
      select 1 from public.act_card_draw_receipts as receipt
      where receipt.telegram_user_id = p_telegram_user_id and receipt.deck_id = p_deck_id
        and receipt.update_id = p_update_id
        and (receipt.result is not null or receipt.exhausted_category is not null)
    ) or exists (
      select 1 from public.act_card_category_restart_receipts as receipt
      where receipt.telegram_user_id = p_telegram_user_id and receipt.deck_id = p_deck_id
        and receipt.update_id = p_update_id and receipt.restored_count > 0
    );
  $function$;

  create function public.act_draw_card_with_status(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_update_id bigint,
    p_category text
  )
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $function$
  declare
    locked_progress public.act_card_progress%rowtype;
  begin
    if not public.act_is_card_progress_event_valid(p_telegram_user_id, p_deck_id, p_update_id)
      or (p_category is not null and p_category not in ('openness', 'awareness', 'engagement'))
    then
      raise exception 'Invalid card draw request' using errcode = '22023';
    end if;

    locked_progress := public.act_lock_card_progress(p_telegram_user_id, p_deck_id);
    if public.act_is_card_update_behind_reset(locked_progress, p_update_id) then
      insert into public.act_card_draw_receipts (telegram_user_id, deck_id, update_id)
        values (p_telegram_user_id, p_deck_id, p_update_id)
        on conflict (telegram_user_id, deck_id, update_id) do nothing;
      return jsonb_build_object('card', null, 'exhausted_category', null);
    end if;

    return public.act_draw_card_for_progress(p_telegram_user_id, p_deck_id, p_update_id, p_category);
  end;
  $function$;

  create or replace function public.act_draw_card(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_update_id bigint,
    p_category text
  )
  returns jsonb
  language sql
  volatile
  security definer
  set search_path = ''
  as $function$
    select nullif(public.act_draw_card_with_status(
      p_telegram_user_id, p_deck_id, p_update_id, p_category
    ) -> 'card', 'null'::jsonb);
  $function$;

  create function public.act_restart_category(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_update_id bigint,
    p_category text
  )
  returns integer
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $function$
  declare
    locked_progress public.act_card_progress%rowtype;
    is_progress_available boolean;
  begin
    if not public.act_is_card_progress_event_valid(p_telegram_user_id, p_deck_id, p_update_id)
      or p_category is null or p_category not in ('openness', 'awareness', 'engagement')
    then
      raise exception 'Invalid category restart request' using errcode = '22023';
    end if;

    select progress.* into locked_progress from public.act_card_progress as progress
      where progress.telegram_user_id = p_telegram_user_id and progress.deck_id = p_deck_id
      for update;
    is_progress_available := found;
    if is_progress_available and not public.act_is_card_update_behind_reset(locked_progress, p_update_id) then
      return public.act_restart_category_for_progress(p_telegram_user_id, p_deck_id, p_update_id, p_category);
    end if;

    -- Квитанция сохраняет пустой результат без создания строки прогресса.
    insert into public.act_card_category_restart_receipts (telegram_user_id, deck_id, update_id)
      values (p_telegram_user_id, p_deck_id, p_update_id)
      on conflict (telegram_user_id, deck_id, update_id) do nothing;
    if is_progress_available then
      return null;
    end if;

    return (
      select receipt.restored_count from public.act_card_category_restart_receipts as receipt
      where receipt.telegram_user_id = p_telegram_user_id and receipt.deck_id = p_deck_id
        and receipt.update_id = p_update_id
    );
  end;
  $function$;

  create function public.act_register_menu_start(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_update_id bigint
  )
  returns boolean
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $function$
  declare
    locked_progress public.act_card_progress%rowtype;
    is_first_start boolean;
  begin
    if not public.act_is_card_progress_event_valid(p_telegram_user_id, p_deck_id, p_update_id) then
      return public.act_register_menu_start_for_progress(p_telegram_user_id, p_deck_id, p_update_id);
    end if;

    locked_progress := public.act_lock_card_progress(p_telegram_user_id, p_deck_id);
    if public.act_is_card_update_behind_reset(locked_progress, p_update_id) then
      return false;
    end if;

    is_first_start := public.act_register_menu_start_for_progress(p_telegram_user_id, p_deck_id, p_update_id);
    if locked_progress.is_reset_replay_open then
      update public.act_card_progress as progress set is_reset_replay_open = false
      where progress.telegram_user_id = p_telegram_user_id and progress.deck_id = p_deck_id;
    end if;

    return is_first_start;
  end;
  $function$;

  create function public.act_reset_card_progress(
    p_telegram_user_id bigint,
    p_deck_id text,
    p_update_id bigint,
    p_entry_version uuid
  )
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $function$
  declare
    locked_progress public.act_card_progress%rowtype;
    current_entry_version uuid;
    full_remaining jsonb;
  begin
    if not public.act_is_card_progress_event_valid(p_telegram_user_id, p_deck_id, p_update_id) then
      raise exception 'Invalid card progress reset request' using errcode = '22023';
    end if;

    locked_progress := public.act_lock_card_progress(p_telegram_user_id, p_deck_id);
    select receipt.remaining into full_remaining from public.act_card_reset_receipts as receipt
      where receipt.telegram_user_id = p_telegram_user_id and receipt.deck_id = p_deck_id
        and receipt.update_id = p_update_id;
    if found then
      return case when locked_progress.is_reset_replay_open and locked_progress.reset_update_id = p_update_id
        then full_remaining end;
    end if;

    select entry.entry_version into current_entry_version from public.act_menu_entries as entry
      where entry.telegram_user_id = p_telegram_user_id and entry.deck_id = p_deck_id
      for update;
    if coalesce(current_entry_version, locked_progress.reset_version) is distinct from p_entry_version
      or public.act_is_card_update_behind_reset(locked_progress, p_update_id)
    then
      insert into public.act_card_reset_receipts (telegram_user_id, deck_id, update_id)
        values (p_telegram_user_id, p_deck_id, p_update_id);
      return null;
    end if;

    delete from public.act_menu_entries as entry
      where entry.telegram_user_id = p_telegram_user_id and entry.deck_id = p_deck_id;
    delete from public.act_issued_cards as issued
      where issued.telegram_user_id = p_telegram_user_id and issued.deck_id = p_deck_id;
    update public.act_card_progress as progress set
      active_card_id = null,
      reset_version = gen_random_uuid(),
      reset_update_id = p_update_id,
      reset_fence_until = clock_timestamp() + interval '24 hours',
      is_reset_replay_open = true
      where progress.telegram_user_id = p_telegram_user_id and progress.deck_id = p_deck_id;
    update public.act_card_draw_receipts as receipt set result = null, exhausted_category = null
      where receipt.telegram_user_id = p_telegram_user_id and receipt.deck_id = p_deck_id
        and (receipt.result is not null or receipt.exhausted_category is not null);
    update public.act_card_category_restart_receipts as receipt set restored_count = null
      where receipt.telegram_user_id = p_telegram_user_id and receipt.deck_id = p_deck_id
        and receipt.restored_count is not null;

    full_remaining := public.act_read_card_remaining(p_telegram_user_id, p_deck_id);
    insert into public.act_card_reset_receipts (telegram_user_id, deck_id, update_id, remaining)
      values (p_telegram_user_id, p_deck_id, p_update_id, full_remaining);
    return full_remaining;
  end;
  $function$;

  revoke execute on function public.act_draw_card_for_progress(bigint, text, bigint, text),
    public.act_restart_category_for_progress(bigint, text, bigint, text),
    public.act_register_menu_start_for_progress(bigint, text, bigint),
    public.act_is_card_progress_event_valid(bigint, text, bigint),
    public.act_lock_card_progress(bigint, text),
    public.act_is_card_update_behind_reset(public.act_card_progress, bigint),
    public.act_guard_card_progress_write()
    from public, anon, authenticated, service_role;

  revoke execute on function public.act_draw_card_with_status(bigint, text, bigint, text),
    public.act_restart_category(bigint, text, bigint, text),
    public.act_register_menu_start(bigint, text, bigint),
    public.act_read_card_reset_epoch(bigint, text),
    public.act_read_card_reset_version(bigint, text),
    public.act_read_active_card_with_reset_version(bigint, text),
    public.act_can_deliver_card_update(bigint, text, bigint),
    public.act_reset_card_progress(bigint, text, bigint, uuid)
    from public, anon, authenticated;
  grant execute on function public.act_draw_card_with_status(bigint, text, bigint, text),
    public.act_restart_category(bigint, text, bigint, text),
    public.act_register_menu_start(bigint, text, bigint),
    public.act_read_card_reset_epoch(bigint, text),
    public.act_read_card_reset_version(bigint, text),
    public.act_read_active_card_with_reset_version(bigint, text),
    public.act_can_deliver_card_update(bigint, text, bigint),
    public.act_reset_card_progress(bigint, text, bigint, uuid)
    to service_role;
end;
$migration$;
