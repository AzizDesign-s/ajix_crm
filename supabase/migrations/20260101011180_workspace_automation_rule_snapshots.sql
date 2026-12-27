-- Record exact definitions of NEW executions only. Never backfill from the current workflow.
create table private.automation_execution_rule_snapshots (
  execution_id uuid primary key references public.automation_executions(id) on delete cascade,
  organization_id uuid not null,
  workflow_id uuid not null,
  trigger_event text not null,
  conditions jsonb not null,
  actions jsonb not null,
  max_runs_per_hour integer not null,
  captured_at timestamptz not null default statement_timestamp()
);
alter table private.automation_execution_rule_snapshots enable row level security;
revoke all on private.automation_execution_rule_snapshots from public,anon,authenticated,service_role;

create function private.capture_automation_execution_rule() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into private.automation_execution_rule_snapshots(execution_id,organization_id,workflow_id,trigger_event,conditions,actions,max_runs_per_hour)
  select new.id,w.organization_id,w.id,w.trigger_event,w.conditions,w.actions,w.max_runs_per_hour
  from public.automation_workflows w
  where w.organization_id=new.organization_id and w.id=new.workflow_id and w.trigger_event=new.trigger_event and w.is_active;
  return null;
end;
$$;
revoke all on function private.capture_automation_execution_rule() from public,anon,authenticated,service_role;
create trigger capture_automation_execution_rule
after insert on public.automation_executions
for each row execute function private.capture_automation_execution_rule();
create or replace function public.process_automation(p_limit int default 50)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_exec public.automation_executions%rowtype;
  v_wf public.automation_workflows%rowtype;
  snapshot private.automation_execution_rule_snapshots%rowtype;
  v_entity jsonb;
  v_cond jsonb;
  v_action jsonb;
  v_results jsonb;
  v_matched boolean;
  v_done int := 0;
  v_recent int;
begin
  -- Queue task.overdue events once per overdue task.
  insert into public.automation_executions (organization_id, workflow_id, trigger_event, entity_type, entity_id)
  select a.organization_id, w.id, 'task.overdue', 'activity', a.id
  from public.activities a
  join public.automation_workflows w on w.organization_id = a.organization_id and w.trigger_event = 'task.overdue' and w.is_active
  where a.status in ('open', 'in_progress') and a.due_at < now() and a.deleted_at is null
    and not exists (select 1 from public.automation_executions e where e.workflow_id = w.id and e.entity_id = a.id);

  for v_exec in
    select * from public.automation_executions e
    where e.status = 'queued' and e.attempts = 0
    order by e.created_at
    limit greatest(1, least(p_limit, 500))
    for update skip locked
  loop
    select * into v_wf from public.automation_workflows w where w.id=v_exec.workflow_id and w.organization_id=v_exec.organization_id for no key update;
    update public.automation_executions set status = 'running', started_at = now(), attempts = attempts + 1 where id = v_exec.id;

    if v_wf.is_active is not true then
      update public.automation_executions set status = 'skipped', error = 'Workflow disabled', finished_at = now() where id = v_exec.id;
      continue;
    end if;
    select * into snapshot from private.automation_execution_rule_snapshots
      where execution_id=v_exec.id and organization_id=v_exec.organization_id and workflow_id=v_exec.workflow_id;
    if not found then
      update public.automation_executions set status='skipped',error='No immutable rule snapshot',finished_at=now() where id=v_exec.id;
      continue;
    end if;
    if snapshot.trigger_event is distinct from v_wf.trigger_event
      or snapshot.conditions is distinct from v_wf.conditions or snapshot.actions is distinct from v_wf.actions
      or snapshot.max_runs_per_hour is distinct from v_wf.max_runs_per_hour
      or private.module_enabled_system(v_exec.organization_id,'automation') is not true then
      update public.automation_executions set status='skipped',error='Workflow changed or module unavailable',finished_at=now() where id=v_exec.id;
      continue;
    end if;    select count(*) into v_recent from public.automation_executions e
    where e.workflow_id = v_wf.id and e.status = 'succeeded' and e.finished_at > now() - interval '1 hour';
    if v_recent >= snapshot.max_runs_per_hour then
      update public.automation_executions set status = 'skipped', error = 'Hourly execution limit reached', finished_at = now() where id = v_exec.id;
      continue;
    end if;

    v_entity := private.automation_entity(v_exec.entity_type, v_exec.entity_id);
    if v_entity is null or v_entity->>'organization_id' is distinct from v_exec.organization_id::text then
      update public.automation_executions set status = 'skipped', error = 'Record no longer exists', finished_at = now() where id = v_exec.id;
      continue;
    end if;

    v_matched := true;
    for v_cond in select * from jsonb_array_elements(snapshot.conditions) loop
      if private.automation_condition_matches(v_entity, v_cond) is not true then
        v_matched := false;
        exit;
      end if;
    end loop;
    if not v_matched then
      update public.automation_executions set status = 'skipped', error = 'Conditions not met', finished_at = now() where id = v_exec.id;
      continue;
    end if;

    begin
      perform set_config('ajix.automation_depth', (v_exec.depth + 1)::text, true);
      v_results := '[]'::jsonb;
      for v_action in select * from jsonb_array_elements(snapshot.actions) loop
        v_results := v_results || jsonb_build_array(private.automation_run_action(v_exec, v_entity, v_action));
      end loop;
      perform set_config('ajix.automation_depth', '0', true);
      update public.automation_executions set status = 'succeeded', result = v_results, error = null, finished_at = now() where id = v_exec.id;
      update public.automation_workflows set run_count = run_count + 1, last_run_at = now() where id = v_wf.id;
    exception when others then
      perform set_config('ajix.automation_depth', '0', true);
      update public.automation_executions set status = 'failed', error = left(sqlerrm, 1000), finished_at = now() where id = v_exec.id;
    end;
    v_done := v_done + 1;
  end loop;
  return jsonb_build_object('processed', v_done);
end;
$$;

revoke execute on function public.process_automation(int) from public, anon, authenticated;
grant execute on function public.process_automation(int) to service_role;
create or replace function public.workspace_automation_run_history(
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
      e.created_at,e.finished_at,exists(select 1 from private.automation_execution_rule_snapshots s where s.execution_id=e.id and s.organization_id=e.organization_id) as has_rule_snapshot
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

