-- Read-only, permission-scoped signals. No scheduler controls, payloads or worker identities.
create or replace function public.platform_integration_health()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  snapshot timestamptz := statement_timestamp();
  jobs jsonb;
  hooks jsonb;
  worker jsonb;
begin
  if not private.has_platform_permission('integrations.read') then perform private.forbid(); end if;

  select jsonb_build_object(
    'total', count(*),
    'queued', count(*) filter (where j.status = 'queued'),
    'due', count(*) filter (where claimable),
    'oldest_due', min(j.run_at) filter (where claimable),
    'failed', count(*) filter (where j.status = 'failed'),
    'dead', count(*) filter (where j.status = 'dead'),
    'latest_success', max(j.completed_at) filter (where j.status = 'succeeded')
  ) into jobs
  from public.background_jobs j
  cross join lateral (
    select j.run_at <= snapshot and j.attempts < j.max_attempts
      and (j.status in ('queued', 'failed') or (j.status = 'running' and j.locked_at < snapshot - interval '10 minutes'))
      as claimable
  ) signal
  where j.type <> 'qa_acceptance_noop';

  select jsonb_build_object(
    'latest_received', (select max(e.received_at) from public.webhook_events e where e.provider <> 'qa-fixture'),
    'recent', count(*),
    'failed', count(*) filter (where e.status = 'failed'),
    'rejected', count(*) filter (where e.status = 'rejected')
  ) into hooks
  from public.webhook_events e
  where e.provider <> 'qa-fixture' and e.received_at > snapshot - interval '24 hours' and e.received_at <= snapshot;

  select jsonb_build_object(
    'last_finished_at', w.last_finished_at,
    'last_success_at', w.last_success_at,
    'outcome', w.outcome
  ) into worker from private.platform_worker_status w where w.singleton;

  return jsonb_build_object('as_of', snapshot, 'jobs', jobs, 'webhooks', hooks, 'worker', worker);
end
$$;
revoke all on function public.platform_integration_health() from public, anon, authenticated;
grant execute on function public.platform_integration_health() to authenticated;
