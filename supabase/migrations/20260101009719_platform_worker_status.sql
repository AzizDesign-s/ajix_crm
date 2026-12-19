-- A scheduler records completion metadata only. No queue items, payloads or secrets.
create table if not exists private.platform_worker_status (
  singleton boolean primary key default true check (singleton),
  last_finished_at timestamptz not null,
  last_success_at timestamptz,
  outcome text not null check (outcome in ('succeeded', 'degraded', 'failed'))
);

create or replace function public.record_platform_worker_run(p_outcome text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_finished timestamptz := clock_timestamp();
begin
  if p_outcome is null or p_outcome not in ('succeeded', 'degraded', 'failed') then
    raise exception 'Invalid worker outcome' using errcode = '22023';
  end if;
  insert into private.platform_worker_status as previous (singleton, last_finished_at, last_success_at, outcome)
  values (true, v_finished, case when p_outcome = 'succeeded' then v_finished end, p_outcome)
  on conflict (singleton) do update set
    last_finished_at = greatest(excluded.last_finished_at, previous.last_finished_at),
    last_success_at = greatest(excluded.last_success_at, previous.last_success_at),
    outcome = case when excluded.last_finished_at >= previous.last_finished_at then excluded.outcome else previous.outcome end;
end;
$$;

revoke all on function public.record_platform_worker_run(text) from public, anon, authenticated;
grant execute on function public.record_platform_worker_run(text) to service_role;
