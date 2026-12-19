-- Return monitor metadata only. Never expose job payloads, webhook payloads, or raw provider errors.
create or replace function public.platform_integration_monitor(
  p_kind text, p_status text default null, p_query text default null, p_offset int default 0, p_limit int default 25
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_term text := lower(left(btrim(coalesce(p_query, '')), 100));
  v_offset int := greatest(0, least(coalesce(p_offset, 0), 1000000));
  v_limit int := greatest(1, least(coalesce(p_limit, 25), 100));
  v_show_orgs boolean;
  v_total bigint;
  v_rows jsonb;
begin
  if not private.has_platform_permission('integrations.read') then perform private.forbid(); end if;
  v_show_orgs := private.has_platform_permission('organizations.read');

  if p_kind = 'jobs' then
    select count(*) into v_total from public.background_jobs j
    where (p_status is null or j.status = p_status)
      and (v_term = '' or strpos(lower(j.type), v_term) > 0 or strpos(j.id::text, v_term) > 0);
    select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc), '[]'::jsonb) into v_rows
    from (
      select j.id, j.type, j.status, j.attempts, j.max_attempts, j.run_at, j.created_at, j.completed_at
      from public.background_jobs j
      where (p_status is null or j.status = p_status)
        and (v_term = '' or strpos(lower(j.type), v_term) > 0 or strpos(j.id::text, v_term) > 0)
      order by j.created_at desc, j.id desc offset v_offset limit v_limit
    ) r;
  elsif p_kind = 'webhooks' then
    select count(*) into v_total from public.webhook_events e
    where (p_status is null or e.status = p_status)
      and (v_term = '' or strpos(lower(e.provider), v_term) > 0 or strpos(lower(e.event_id), v_term) > 0);
    select coalesce(jsonb_agg(to_jsonb(r) order by r.received_at desc, r.id desc), '[]'::jsonb) into v_rows
    from (
      select e.id, e.provider, left(e.event_id, 128) as event_id, e.status, e.signature_valid,
             e.received_at, e.processed_at, e.attempts, o.name as organization_name
      from public.webhook_events e
      left join public.organizations o on v_show_orgs and o.id = e.organization_id
      where (p_status is null or e.status = p_status)
        and (v_term = '' or strpos(lower(e.provider), v_term) > 0 or strpos(lower(e.event_id), v_term) > 0)
      order by e.received_at desc, e.id desc offset v_offset limit v_limit
    ) r;
  else
    raise exception 'Unknown integration monitor tab' using errcode = '22023';
  end if;
  return jsonb_build_object('total', v_total, 'rows', v_rows);
end
$$;

revoke execute on function public.platform_integration_monitor(text,text,text,int,int) from public, anon;
grant execute on function public.platform_integration_monitor(text,text,text,int,int) to authenticated;
