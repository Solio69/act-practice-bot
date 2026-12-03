alter table public.act_menu_entries
  add column entry_version uuid not null default pg_catalog.gen_random_uuid();

create function public.act_reset_menu_start(
  p_telegram_user_id bigint,
  p_deck_id text,
  p_entry_version uuid
)
returns boolean
language sql
volatile
security definer
set search_path = ''
as $$
  with deleted_entry as (
    delete from public.act_menu_entries
    where telegram_user_id = p_telegram_user_id
      and deck_id = p_deck_id
      and entry_version = p_entry_version
    returning 1
  )
  select exists (select 1 from deleted_entry);
$$;

revoke execute on function public.act_reset_menu_start(bigint, text, uuid) from public, anon, authenticated;
grant execute on function public.act_reset_menu_start(bigint, text, uuid) to service_role;
