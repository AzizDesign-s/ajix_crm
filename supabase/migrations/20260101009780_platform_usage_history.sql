-- A bounded ring of UTC-day platform usage totals; no per-workspace or membership details.
create table if not exists private.platform_usage_daily (
  day_slot smallint primary key check (day_slot between 0 and 29),
  day_utc date not null,
  sampled_at timestamptz not null,
  workspaces bigint not null check (workspaces >= 0),
  active_seats bigint not null check (active_seats >= 0),
  storage_bytes numeric not null check (storage_bytes >= 0)
);
revoke all on table private.platform_usage_daily from public, anon, authenticated, service_role;

create or replace function public.capture_platform_usage_snapshot()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_day date := (statement_timestamp() at time zone 'UTC')::date;
  v_time timestamptz := statement_timestamp();
begin
  insert into private.platform_usage_daily as previous(day_slot, day_utc, sampled_at, workspaces, active_seats, storage_bytes)
  select mod(mod(v_day - date '2000-01-01', 30) + 30, 30)::smallint, v_day, v_time,
    (select count(*) from public.organizations),
    (select count(*) from public.organization_memberships m where m.status = 'active'),
    (select coalesce(sum(o.storage_used_bytes), 0) from public.organizations o)
  on conflict (day_slot) do update set
    day_utc = excluded.day_utc, sampled_at = excluded.sampled_at, workspaces = excluded.workspaces,
    active_seats = excluded.active_seats, storage_bytes = excluded.storage_bytes
  where excluded.sampled_at >= previous.sampled_at;
end;
$$;
revoke all on function public.capture_platform_usage_snapshot() from public, anon, authenticated, service_role;
grant execute on function public.capture_platform_usage_snapshot() to service_role;

create or replace function public.platform_usage_history()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_day date := (statement_timestamp() at time zone 'UTC')::date;
begin
  if not private.has_platform_permission('organizations.read')
     or not private.has_platform_permission('subscriptions.read') then
    perform private.forbid();
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(p) - 'day_slot' - 'sampled_at' order by p.day_utc desc)
    from private.platform_usage_daily p where p.day_utc between v_day - 29 and v_day
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.platform_usage_history() from public, anon, authenticated;
grant execute on function public.platform_usage_history() to authenticated;
