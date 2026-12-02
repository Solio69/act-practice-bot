create function public.act_webhook_healthcheck()
returns boolean
language sql
stable
set search_path = ''
as $$
  select true;
$$;

revoke execute on function public.act_webhook_healthcheck() from public, anon, authenticated;
grant execute on function public.act_webhook_healthcheck() to service_role;
