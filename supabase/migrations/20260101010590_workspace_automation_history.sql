-- Tenant-controlled execution history. Never send raw errors, result JSON, or record ids.
grant select (id,organization_id,name,description,trigger_event,conditions,actions,is_active,
  max_runs_per_hour,run_count,last_run_at,created_at) on public.automation_workflows to authenticated;
create index automation_executions_org_history_idx
  on public.automation_executions (organization_id,created_at desc,id desc);

create function public.workspace_automation_run_history(
  p_org uuid,p_status text default null,p_search text default null,p_offset integer default 0,p_limit integer default 25
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_status text := nullif(p_status,'');
  v_search text := lower(left(btrim(coalesce(p_search,'')),100));
  v_limit int := greatest(1,least(100,coalesce(p_limit,25)));
  v_offset int;
  v_total int;
  v_rows jsonb;
begin
  if (select auth.uid()) is null or not private.crm_allowed(p_org,'automation','automation.manage',false)
    then perform private.forbid(); end if;
  if v_status is not null and v_status not in ('queued','running','succeeded','failed','skipped') then
    raise exception 'Invalid execution state' using errcode='22023';
  end if;
  select count(*) into v_total from public.automation_executions e
  join public.automation_workflows w on w.organization_id=e.organization_id and w.id=e.workflow_id
  where e.organization_id=p_org and (v_status is null or e.status=v_status)
    and (v_search='' or strpos(lower(w.name),v_search)>0);
  v_offset := least(greatest(0,coalesce(p_offset,0)),greatest(0,((v_total-1)/v_limit)*v_limit),999900);

  select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at desc,s.id desc),'[]'::jsonb) into v_rows
  from (
    select e.id,w.name as workflow_name,e.trigger_event,e.entity_type,e.depth,e.status,e.attempts,
      e.created_at,e.finished_at
    from public.automation_executions e
    join public.automation_workflows w on w.organization_id=e.organization_id and w.id=e.workflow_id
    where e.organization_id=p_org and (v_status is null or e.status=v_status)
      and (v_search='' or strpos(lower(w.name),v_search)>0)
    order by e.created_at desc,e.id desc limit v_limit offset v_offset
  ) s;
  return jsonb_build_object('rows',v_rows,'total',v_total,'page',v_offset/v_limit+1);
end;
$$;
revoke all on function public.workspace_automation_run_history(uuid,text,text,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.workspace_automation_run_history(uuid,text,text,integer,integer) to authenticated;
