-- Read-only sampling for saved overdue-task schedules; never activates or queues work.
create function public.preview_workspace_schedule_targets(p_org uuid,p_workflow uuid,p_revision integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid := (select auth.uid());
  member_role uuid;
  w public.automation_workflows%rowtype;
  d private.workspace_workflow_schedule_drafts%rowtype;
  targets jsonb;
begin
  select role_id into member_role from public.organization_memberships
    where organization_id=p_org and user_id=actor and status='active' and license_key='full';
  if actor is null or member_role is null or coalesce((select auth.jwt())->>'aal','') <> 'aal2'
    or private.crm_allowed(p_org,'automation','automation.manage',true) is not true
    or private.crm_can(p_org,'activities','activities.read',actor,false) is not true then
    perform private.forbid();
  end if;
  select * into w from public.automation_workflows where organization_id=p_org and id=p_workflow;
  if not found then perform private.forbid(); end if;
  select * into d from private.workspace_workflow_schedule_drafts where organization_id=p_org
    and workflow_id=p_workflow order by revision desc limit 1;
  if d.revision is null or d.revision is distinct from p_revision
    or d.timezone is distinct from (select timezone from public.organizations where id=p_org)
    or d.trigger_event is distinct from w.trigger_event or d.conditions is distinct from w.conditions
    or d.actions is distinct from w.actions or d.max_runs_per_hour is distinct from w.max_runs_per_hour then
    return jsonb_build_object('status','changed');
  end if;
  -- Lifecycle event snapshots are not inferred from today's record state.
  -- Only the existing task trigger has a meaningful state-based candidate contract.
  if d.trigger_event <> 'task.overdue' or jsonb_array_length(d.actions)=0
    or exists (select 1 from jsonb_array_elements(d.actions) a
      where coalesce(a->>'type','') not in ('assign_owner','create_task','notify','update_field','add_tag'))
    or exists (select 1 from jsonb_array_elements(d.conditions) c
      where coalesce(c->>'field','') not in ('owner_id','priority','type'))
    or exists(select 1 from public.field_permissions
      where organization_id=p_org and role_id=member_role and entity='activity' and access='hidden'
        and field in ('subject','due_at','type','status','owner_id','priority')) then
    return jsonb_build_object('status','unsupported');
  end if;
  with sample as materialized (
    select a.id,a.subject,a.due_at,a.owner_id,a.priority,a.type
    from public.activities a
    where a.organization_id=p_org and a.owner_id=actor and a.deleted_at is null and a.type='task'
      and a.status in ('open','in_progress') and a.due_at<statement_timestamp()
      and private.crm_can(p_org,'activities','activities.read',a.owner_id,false) is true
    order by a.due_at,a.id limit 200
  ), matches as (
    select s.id,s.subject,s.due_at from sample s
    where not exists(select 1 from jsonb_array_elements(d.conditions) c
      where private.automation_condition_matches(
        jsonb_build_object('owner_id',s.owner_id,'priority',s.priority,'type',s.type),c) is not true)
    order by s.due_at,s.id limit 20
  )
  select coalesce(jsonb_agg(to_jsonb(matches) order by matches.due_at,matches.id),'[]'::jsonb)
    into targets from matches;
  return jsonb_build_object('status','preview','targets',targets);
end;
$$;
revoke all on function public.preview_workspace_schedule_targets(uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.preview_workspace_schedule_targets(uuid,uuid,integer) to authenticated;