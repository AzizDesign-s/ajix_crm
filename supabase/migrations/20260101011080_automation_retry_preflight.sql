-- Diagnostic only: failed legacy rows do not pin an immutable workflow version.
-- Never requeue or execute from this procedure.
create function public.preview_workspace_automation_retry(p_org uuid,p_execution uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare
  e public.automation_executions%rowtype;
  w public.automation_workflows%rowtype;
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
  if w.trigger_event <> e.trigger_event then return 'rule_changed'; end if;
  if exists(
    select 1 from jsonb_array_elements(w.actions) as a
    where (a->>'type') is null
      or a->>'type' not in ('assign_owner','create_task','notify','update_field','add_tag')
  ) then return 'external_or_unknown'; end if;
  if e.finished_at is null or e.result <> '[]'::jsonb then return 'unknown_effects'; end if;
  return 'missing_snapshot';
end;
$$;
revoke all on function public.preview_workspace_automation_retry(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.preview_workspace_automation_retry(uuid,uuid) to authenticated;
