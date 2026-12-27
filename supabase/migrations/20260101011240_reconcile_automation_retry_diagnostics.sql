-- Only diagnose; this function cannot update execution state or enqueue a retry.
create or replace function public.preview_workspace_automation_retry(p_org uuid,p_execution uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare
  e public.automation_executions%rowtype;
  w public.automation_workflows%rowtype;
  snapshot private.automation_execution_rule_snapshots%rowtype;
begin
  if (select auth.uid()) is null
    or private.crm_allowed(p_org,'automation','automation.manage',true) is not true then
    perform private.forbid();
  end if;
  select * into e from public.automation_executions where id=p_execution and organization_id=p_org;
  if not found then return 'unavailable'; end if;
  if e.status <> 'failed' then return 'not_failed'; end if;
  if e.attempts >= 3 then return 'attempts_exhausted'; end if;
  select * into w from public.automation_workflows where id=e.workflow_id and organization_id=p_org;
  if not found or not w.is_active then return 'rule_disabled'; end if;
  if w.trigger_event is distinct from e.trigger_event then return 'rule_changed'; end if;
  select * into snapshot from private.automation_execution_rule_snapshots
    where execution_id=e.id and organization_id=p_org and workflow_id=w.id;
  if found and (snapshot.trigger_event is distinct from w.trigger_event
      or snapshot.conditions is distinct from w.conditions or snapshot.actions is distinct from w.actions
      or snapshot.max_runs_per_hour is distinct from w.max_runs_per_hour) then
    return 'rule_changed';
  end if;
  if exists(
    select 1 from jsonb_array_elements(coalesce(snapshot.actions,w.actions)) as a
    where (a->>'type') is null
      or a->>'type' not in ('assign_owner','create_task','notify','update_field','add_tag')
  ) then return 'external_or_unknown'; end if;
  if e.finished_at is null or e.attempts < 1 or e.result <> '[]'::jsonb then
    return 'unknown_effects';
  end if;
  if snapshot.execution_id is null then return 'missing_snapshot'; end if;
  return 'retry_safety_unverified';
end;
$$;
revoke all on function public.preview_workspace_automation_retry(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.preview_workspace_automation_retry(uuid,uuid) to authenticated;
