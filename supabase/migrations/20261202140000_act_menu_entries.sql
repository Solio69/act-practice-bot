create table public.act_menu_entries (
  telegram_user_id bigint not null check (telegram_user_id > 0),
  deck_id text not null check (deck_id in ('original', 'test')),
  first_start_update_id bigint not null check (first_start_update_id >= 0),
  primary key (telegram_user_id, deck_id)
);

alter table public.act_menu_entries enable row level security;
revoke all on table public.act_menu_entries from public, anon, authenticated, service_role;
grant select, insert on table public.act_menu_entries to service_role;

create function public.act_register_menu_start(
  p_telegram_user_id bigint,
  p_deck_id text,
  p_update_id bigint
)
returns boolean
language plpgsql
volatile
security invoker
set search_path = ''
as $$
begin
  insert into public.act_menu_entries (telegram_user_id, deck_id, first_start_update_id)
    values (p_telegram_user_id, p_deck_id, p_update_id)
    on conflict (telegram_user_id, deck_id) do nothing;

  return (
    select first_start_update_id = p_update_id
    from public.act_menu_entries
    where telegram_user_id = p_telegram_user_id and deck_id = p_deck_id
  );
end;
$$;

revoke execute on function public.act_register_menu_start(bigint, text, bigint) from public, anon, authenticated;
grant execute on function public.act_register_menu_start(bigint, text, bigint) to service_role;
