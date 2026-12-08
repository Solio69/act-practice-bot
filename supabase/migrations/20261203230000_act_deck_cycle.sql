do $migration$
begin
  -- Выдача и перезапуск держат блокировку строки прогресса до записи квитанции.
  lock table public.act_card_progress in exclusive mode;

  create function public.act_is_card_pool_exhausted(
    p_telegram_user_id bigint,
    p_deck_id text
  )
  returns boolean
  language sql
  stable
  security invoker
  set search_path = ''
  as $function$
    select exists (
      select 1 from public.act_cards as card
      where card.deck_id = p_deck_id
    ) and not exists (
      select 1 from public.act_cards as card
      where card.deck_id = p_deck_id and not exists (
        select 1 from public.act_issued_cards as issued
        where issued.telegram_user_id = p_telegram_user_id
          and issued.deck_id = card.deck_id and issued.card_id = card.id
      )
    );
  $function$;

  create function public.act_restore_card_pool_after_draw()
  returns trigger
  language plpgsql
  volatile
  security invoker
  set search_path = ''
  as $function$
  begin
    if public.act_is_card_pool_exhausted(new.telegram_user_id, new.deck_id) then
      delete from public.act_issued_cards as issued
      where issued.telegram_user_id = new.telegram_user_id and issued.deck_id = new.deck_id;
    end if;

    return new;
  end;
  $function$;

  revoke execute on function public.act_is_card_pool_exhausted(bigint, text),
    public.act_restore_card_pool_after_draw() from public, anon, authenticated, service_role;



  create trigger act_restore_card_pool_after_draw
    after insert on public.act_card_draw_receipts
    for each row
    when (new.result is not null and new.exhausted_category is null)
    execute function public.act_restore_card_pool_after_draw();

  with exhausted_pools as materialized (
    select progress.telegram_user_id, progress.deck_id
    from public.act_card_progress as progress
    where public.act_is_card_pool_exhausted(progress.telegram_user_id, progress.deck_id)
  )
  delete from public.act_issued_cards as issued
    using exhausted_pools as pool
    where issued.telegram_user_id = pool.telegram_user_id and issued.deck_id = pool.deck_id;
end;
$migration$;
