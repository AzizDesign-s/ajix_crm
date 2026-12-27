-- An opt-in personal schedule for one safe action: an own overdue-task in-app reminder.
create table private.workspace_overdue_notice_schedules (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  workflow_id uuid not null,
  revision integer not null,
  actor_id uuid not null references auth.users(id) on delete cascade,
  factor_id uuid not null,
  next_at timestamptz not null,
  expires_at timestamptz not null,
  foreign key(organization_id,workflow_id,revision)
    references private.workspace_workflow_schedule_drafts(organization_id,workflow_id,revision) on delete cascade
);
create index workspace_overdue_notice_schedules_due_idx on private.workspace_overdue_notice_schedules(next_at,organization_id);
create table private.workspace_overdue_notice_occurrences (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  occurrence_at timestamptz not null,
  actor_id uuid not null,
  workflow_id uuid not null,
  revision integer not null,
  primary key(organization_id,occurrence_at)
);
create table private.workspace_overdue_notice_effects (
  organization_id uuid not null,
  occurrence_at timestamptz not null,
  activity_id uuid not null,
  primary key(organization_id,occurrence_at,activity_id),
  foreign key(organization_id,occurrence_at)
    references private.workspace_overdue_notice_occurrences(organization_id,occurrence_at) on delete cascade
);
alter table private.workspace_overdue_notice_schedules enable row level security;
alter table private.workspace_overdue_notice_occurrences enable row level security;
alter table private.workspace_overdue_notice_effects enable row level security;
revoke all on private.workspace_overdue_notice_schedules,private.workspace_overdue_notice_occurrences,
  private.workspace_overdue_notice_effects from public,anon,authenticated,service_role;

-- No request identity is forged by the worker. These are independent checks on
-- the exact authorizing actor and factor stored by the authenticated activation.
create function private.workspace_overdue_notice_authorized(p_org uuid,p_actor uuid,p_factor uuid)
returns boolean language plpgsql volatile set search_path='' as $$
declare sub public.subscriptions%rowtype;
begin
  -- FOR UPDATE on the workspace fences new child configuration referencing this ID.
  perform 1 from public.organizations where id=p_org and status='active' for update nowait;
  if not found then return false; end if;
  perform 1 from public.organization_memberships m join public.organization_roles r
    on r.organization_id=m.organization_id and r.id=m.role_id where m.organization_id=p_org
      and m.user_id=p_actor and m.status='active' and m.license_key='full' and r.is_superuser
    for share of m,r nowait;
  if not found then return false; end if;
  perform 1 from auth.mfa_factors where id=p_factor and user_id=p_actor and status='verified' for share nowait;
  if not found then return false; end if;
  perform 1 from public.subscriptions where organization_id=p_org order by id for share nowait;
  select * into sub from public.subscriptions where organization_id=p_org
    order by (status in ('trialing','active','grace','suspended')) desc,created_at desc,id
    limit 1 for share nowait;
  if not found or (
    (sub.status='active' and (sub.billing_cycle='custom' or sub.current_period_end is null or sub.current_period_end>statement_timestamp()))
    or (sub.status='trialing' and (sub.trial_ends_at is null or sub.trial_ends_at>statement_timestamp()))
    or (sub.status='grace' and sub.grace_ends_at>statement_timestamp())
  ) is not true then return false; end if;
  perform 1 from public.modules where key in ('activities','automation') order by key for share nowait;
  perform 1 from public.organization_module_activations where organization_id=p_org and module_key in ('activities','automation')
    order by module_key for share nowait;
  perform 1 from public.organization_module_entitlements where organization_id=p_org and module_key in ('activities','automation')
    order by module_key for share nowait;
  return private.module_enabled(p_org,'activities') is true and private.module_enabled(p_org,'automation') is true;
end;
$$;
revoke all on function private.workspace_overdue_notice_authorized(uuid,uuid,uuid) from public,anon,authenticated,service_role;

create function private.workspace_current_overdue_notice_draft(p_org uuid,p_workflow uuid,p_revision integer)
returns private.workspace_workflow_schedule_drafts
language plpgsql volatile set search_path='' as $$
declare d private.workspace_workflow_schedule_drafts%rowtype; w public.automation_workflows%rowtype;
begin
  select * into w from public.automation_workflows where organization_id=p_org and id=p_workflow for share nowait;
  if not found or w.is_active or w.trigger_event<>'task.overdue' then return null; end if;
  select * into d from private.workspace_workflow_schedule_drafts
    where organization_id=p_org and workflow_id=p_workflow order by revision desc limit 1;
  if d.revision is distinct from p_revision or d.revision is null
    or d.timezone is distinct from (select timezone from public.organizations where id=p_org)
    or (d.trigger_event,d.conditions,d.actions,d.max_runs_per_hour)
       is distinct from (w.trigger_event,w.conditions,w.actions,w.max_runs_per_hour)
    or jsonb_array_length(d.actions)<>1 or (d.actions->0->>'type') is distinct from 'notify'
    or exists(select 1 from jsonb_array_elements(d.conditions) c
      where coalesce(c->>'field','') not in ('owner_id','priority','type')) then return null; end if;
  return d;
end;
$$;
revoke all on function private.workspace_current_overdue_notice_draft(uuid,uuid,integer) from public,anon,authenticated,service_role;

create function public.workspace_overdue_notice_schedule(p_org uuid,p_workflow uuid,p_revision integer,p_enable boolean default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  actor uuid := (select auth.uid()); verified uuid;
  plan private.workspace_overdue_notice_schedules%rowtype; d private.workspace_workflow_schedule_drafts%rowtype;
  next_due timestamptz;
begin
  if actor is null or coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or not private.has_full_workspace_membership(p_org)
    or private.crm_allowed(p_org,'automation','automation.manage',true) is not true then perform private.forbid(); end if;
  select * into plan from private.workspace_overdue_notice_schedules where organization_id=p_org for update;
  if p_enable is false then
    if not found or plan.actor_id<>actor or plan.workflow_id<>p_workflow then perform private.forbid(); end if;
    delete from private.workspace_overdue_notice_schedules where organization_id=p_org;
    perform private.log_audit('organization',p_org,'workspace.overdue_notice_schedule.disabled','automation_workflow',p_workflow,
      'Personal overdue-task schedule disabled',jsonb_build_object('revision',plan.revision));
    return jsonb_build_object('status','off');
  end if;
  if plan.organization_id is not null then
    if plan.actor_id<>actor or plan.workflow_id<>p_workflow then return jsonb_build_object('status','occupied'); end if;
    return jsonb_build_object('status','active','next_at',plan.next_at,'expires_at',plan.expires_at);
  end if;
  select id into verified from auth.mfa_factors where user_id=actor and status='verified' order by id limit 1;
  if verified is null or private.workspace_overdue_notice_authorized(p_org,actor,verified) is not true
    then return jsonb_build_object('status','unsupported'); end if;
  d := private.workspace_current_overdue_notice_draft(p_org,p_workflow,p_revision);
  if d.revision is null then return jsonb_build_object('status','unsupported'); end if;
  if p_enable is null then return jsonb_build_object('status','off'); end if;
  next_due := private.workspace_next_schedule_time(d.timezone,d.cadence,d.weekday,d.wall_time,statement_timestamp());
  if next_due is null then return jsonb_build_object('status','unsupported'); end if;
  insert into private.workspace_overdue_notice_schedules values(p_org,p_workflow,p_revision,actor,verified,next_due,statement_timestamp()+interval '30 days')
    on conflict(organization_id) do nothing returning * into plan;
  if not found then return jsonb_build_object('status','occupied'); end if;
  perform private.log_audit('organization',p_org,'workspace.overdue_notice_schedule.enabled','automation_workflow',p_workflow,
    'Personal overdue-task schedule enabled',jsonb_build_object('revision',p_revision));
  return jsonb_build_object('status','active','next_at',plan.next_at,'expires_at',plan.expires_at);
exception when lock_not_available or deadlock_detected then
  return jsonb_build_object('status','busy');
end;
$$;
revoke all on function public.workspace_overdue_notice_schedule(uuid,uuid,integer,boolean) from public,anon,authenticated,service_role;
grant execute on function public.workspace_overdue_notice_schedule(uuid,uuid,integer,boolean) to authenticated;

create function public.run_workspace_overdue_notice_schedules()
returns integer language plpgsql volatile security definer set search_path='' as $$
declare
  plan private.workspace_overdue_notice_schedules%rowtype;
  d private.workspace_workflow_schedule_drafts%rowtype;
  deliveries integer := 0; inserted integer; next_due timestamptz; v_now timestamptz := statement_timestamp();
begin
  if current_setting('transaction_isolation')<>'read committed' then return 0; end if;
  for plan in select * from private.workspace_overdue_notice_schedules
    where next_at<=v_now or expires_at<=v_now order by next_at,organization_id limit 10 for update skip locked
  loop
    begin
      if plan.expires_at<=v_now
        or private.workspace_overdue_notice_authorized(plan.organization_id,plan.actor_id,plan.factor_id) is not true then
        delete from private.workspace_overdue_notice_schedules where organization_id=plan.organization_id;
        continue;
      end if;
      d := private.workspace_current_overdue_notice_draft(plan.organization_id,plan.workflow_id,plan.revision);
      if d.revision is null then
        delete from private.workspace_overdue_notice_schedules where organization_id=plan.organization_id;
        continue;
      end if;
      next_due := private.workspace_next_schedule_time(d.timezone,d.cadence,d.weekday,d.wall_time,v_now);
      if next_due is null then
        delete from private.workspace_overdue_notice_schedules where organization_id=plan.organization_id;
        continue;
      end if;
      update private.workspace_overdue_notice_schedules set next_at=next_due
        where organization_id=plan.organization_id;
      if plan.next_at<v_now-interval '30 minutes' then continue; end if;
      insert into private.workspace_overdue_notice_occurrences values(
        plan.organization_id,plan.next_at,plan.actor_id,plan.workflow_id,plan.revision)
        on conflict do nothing;
      if not found then continue; end if;
      with sample as materialized (
        select a.id,a.due_at,a.owner_id,a.priority,a.type from public.activities a
        where a.organization_id=plan.organization_id and a.owner_id=plan.actor_id
          and a.deleted_at is null and a.type='task' and a.status in ('open','in_progress') and a.due_at<v_now
        order by a.due_at,a.id limit 200 for update skip locked
      ), eligible as (
        select s.id from sample s where not exists(select 1 from jsonb_array_elements(d.conditions) c
          where private.automation_condition_matches(jsonb_build_object('owner_id',s.owner_id,'priority',s.priority,'type',s.type),c) is not true)
        order by s.due_at,s.id limit least(20,d.max_runs_per_hour)
      ), claimed as (
        insert into private.workspace_overdue_notice_effects(organization_id,occurrence_at,activity_id)
        select plan.organization_id,plan.next_at,id from eligible on conflict do nothing returning activity_id
      )
      insert into public.notifications(organization_id,user_id,type,title,link,data)
      select plan.organization_id,plan.actor_id,'automation.scheduled_overdue_task',
        case when p.locale='ar' then 'مهمة متأخرة في تذكيرك المجدول' else 'Overdue task in your scheduled reminder' end,
        '/app/activities/'||claimed.activity_id,
        jsonb_build_object('activity_id',claimed.activity_id,'occurrence_at',plan.next_at)
      from claimed left join public.profiles p on p.id=plan.actor_id;
      get diagnostics inserted=row_count;
      deliveries:=deliveries+inserted;
    exception when lock_not_available or deadlock_detected then
      -- Recheck at the next tick; no occurrence or notice was consumed.
      null;
    end;
  end loop;
  return deliveries;
end;
$$;
revoke all on function public.run_workspace_overdue_notice_schedules() from public,anon,authenticated,service_role;
grant execute on function public.run_workspace_overdue_notice_schedules() to service_role;