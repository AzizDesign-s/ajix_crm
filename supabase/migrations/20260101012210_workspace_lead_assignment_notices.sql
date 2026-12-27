-- Isolated opt-in event notification. This never uses generic action execution.
create table private.workspace_lead_notice_plans (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  id uuid unique not null default gen_random_uuid(),
  workflow_id uuid not null,
  actor_id uuid not null references auth.users(id) on delete cascade,
  factor_id uuid not null,
  conditions jsonb not null,
  actions jsonb not null,
  max_runs_per_hour int not null,
  expires_at timestamptz not null,
  unique (organization_id,id),
  foreign key(organization_id,workflow_id) references public.automation_workflows(organization_id,id) on delete cascade
);
create table private.workspace_lead_notice_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  plan_id uuid not null,
  lead_id uuid not null,
  occurred_at timestamptz not null default statement_timestamp(),
  finished_at timestamptz,
  outcome text check(outcome in ('notified','skipped')),
  foreign key(organization_id,plan_id) references private.workspace_lead_notice_plans(organization_id,id) on delete cascade,
  foreign key(organization_id,lead_id) references public.leads(organization_id,id) on delete cascade
);
create index workspace_lead_notice_events_pending_idx on private.workspace_lead_notice_events(occurred_at,id) where outcome is null;
create index workspace_lead_notice_events_lead_idx on private.workspace_lead_notice_events(organization_id,lead_id) where outcome is null;
create index workspace_lead_notice_events_budget_idx on private.workspace_lead_notice_events(plan_id,finished_at) where outcome='notified';
alter table private.workspace_lead_notice_plans enable row level security;
alter table private.workspace_lead_notice_events enable row level security;
revoke all on private.workspace_lead_notice_plans,private.workspace_lead_notice_events from public,anon,authenticated,service_role;

create function private.workspace_lead_notice_authorized(p_org uuid,p_actor uuid,p_factor uuid)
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
  perform 1 from public.modules where key in ('leads','automation') order by key for share nowait;
  perform 1 from public.organization_module_activations where organization_id=p_org and module_key in ('leads','automation')
    order by module_key for share nowait;
  perform 1 from public.organization_module_entitlements where organization_id=p_org and module_key in ('leads','automation')
    order by module_key for share nowait;
  return private.module_enabled(p_org,'leads') is true and private.module_enabled(p_org,'automation') is true;
end;
$$;
revoke all on function private.workspace_lead_notice_authorized(uuid,uuid,uuid) from public,anon,authenticated,service_role;

create function private.workspace_lead_notice_rule_supported(w public.automation_workflows)
returns boolean language sql immutable set search_path='' as $$
  select w.id is not null and w.is_active=false and w.trigger_event='lead.assigned'
    and jsonb_array_length(w.actions)=1 and w.actions->0->>'type'='notify'
    and not exists(select 1 from jsonb_array_elements(w.conditions) c
      where coalesce(c->>'field','') not in ('owner_id','priority','score'))
$$;
revoke all on function private.workspace_lead_notice_rule_supported(public.automation_workflows) from public,anon,authenticated,service_role;


create function private.workspace_lead_notice_nonoverlapping(p_org uuid)
returns boolean language plpgsql volatile set search_path='' as $$
begin
  perform 1 from public.automation_workflows w where w.organization_id=p_org and w.trigger_event='lead.assigned'
    order by w.id for share nowait;
  return not exists(select 1 from public.automation_workflows w
    where w.organization_id=p_org and w.trigger_event='lead.assigned' and w.is_active
      and exists(select 1 from jsonb_array_elements(w.actions) a where a->>'type'='notify'));
end;
$$;
revoke all on function private.workspace_lead_notice_nonoverlapping(uuid) from public,anon,authenticated,service_role;


create function public.workspace_lead_notice_plan(p_org uuid,p_workflow uuid,p_enable boolean default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  actor uuid := (select auth.uid()); verified uuid;
  plan private.workspace_lead_notice_plans%rowtype;
  w public.automation_workflows%rowtype;
begin
  if actor is null or coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or not private.has_full_workspace_membership(p_org)
    or private.crm_allowed(p_org,'automation','automation.manage',true) is not true then perform private.forbid(); end if;
  select * into plan from private.workspace_lead_notice_plans where organization_id=p_org for update nowait;
  if p_enable is false then
    if not found or plan.actor_id<>actor or plan.workflow_id<>p_workflow then perform private.forbid(); end if;
    delete from private.workspace_lead_notice_plans where organization_id=p_org;
    perform private.log_audit('organization',p_org,'workspace.lead_notice_plan.disabled','automation_workflow',p_workflow,
      'Personal lead assignment notices disabled','{}'::jsonb);
    return jsonb_build_object('status','off');
  end if;
  if plan.organization_id is not null and plan.expires_at<=statement_timestamp() then
    if p_enable is true then delete from private.workspace_lead_notice_plans where organization_id=p_org and id=plan.id; end if;
    plan:=null;
  end if;
  if plan.organization_id is not null then
    if plan.actor_id<>actor or plan.workflow_id<>p_workflow then return jsonb_build_object('status','occupied'); end if;
    return jsonb_build_object('status','enabled','expires_at',plan.expires_at);
  end if;
  select id into verified from auth.mfa_factors where user_id=actor and status='verified' order by id limit 1;
  if verified is null or private.workspace_lead_notice_authorized(p_org,actor,verified) is not true
    then return jsonb_build_object('status','unsupported'); end if;
  select * into w from public.automation_workflows where organization_id=p_org and id=p_workflow for share nowait;
  if private.workspace_lead_notice_rule_supported(w) is not true or private.workspace_lead_notice_nonoverlapping(p_org) is not true then return jsonb_build_object('status','unsupported'); end if;
  if p_enable is null then return jsonb_build_object('status','off'); end if;
  insert into private.workspace_lead_notice_plans(organization_id,workflow_id,actor_id,factor_id,conditions,actions,max_runs_per_hour,expires_at)
  values(p_org,w.id,actor,verified,w.conditions,w.actions,w.max_runs_per_hour,statement_timestamp()+interval '30 days')
    on conflict(organization_id) do nothing returning * into plan;
  if not found then return jsonb_build_object('status','occupied'); end if;
  perform private.log_audit('organization',p_org,'workspace.lead_notice_plan.enabled','automation_workflow',p_workflow,
    'Personal lead assignment notices enabled','{}'::jsonb);
  return jsonb_build_object('status','enabled','expires_at',plan.expires_at);
exception when lock_not_available or deadlock_detected then return jsonb_build_object('status','busy');
end;
$$;
revoke all on function public.workspace_lead_notice_plan(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.workspace_lead_notice_plan(uuid,uuid,boolean) to authenticated;

create function private.capture_workspace_lead_notice_event()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.owner_id is not distinct from old.owner_id then return null; end if;
  -- Invalidate any intermediate assignment, even if ownership later returns.
  update private.workspace_lead_notice_events set outcome='skipped',finished_at=statement_timestamp()
    where organization_id=new.organization_id and lead_id=new.id and outcome is null;
  if new.owner_id is null or new.deleted_at is not null or new.archived_at is not null or new.converted_at is not null then return null; end if;
  begin
  insert into private.workspace_lead_notice_events(organization_id,plan_id,lead_id)
  select p.organization_id,p.id,new.id from private.workspace_lead_notice_plans p
    where p.organization_id=new.organization_id and p.actor_id=new.owner_id and p.expires_at>statement_timestamp();
  exception when foreign_key_violation then
  -- A concurrent explicit disable may delete the plan. Do not block reassignment.
    null;
  end;
  return null;
end;
$$;
revoke all on function private.capture_workspace_lead_notice_event() from public,anon,authenticated,service_role;
create trigger workspace_lead_notice_on_owner_change after update of owner_id on public.leads
for each row execute function private.capture_workspace_lead_notice_event();

create function public.run_workspace_lead_notice_events()
returns integer language plpgsql volatile security definer set search_path='' as $$
declare
  e private.workspace_lead_notice_events%rowtype; p private.workspace_lead_notice_plans%rowtype;
  w public.automation_workflows%rowtype; l public.leads%rowtype;
  v_now timestamptz := statement_timestamp(); delivered int:=0;
begin
  if current_setting('transaction_isolation')<>'read committed' then return 0; end if;
  for e in select * from private.workspace_lead_notice_events where outcome is null
    order by occurred_at,id limit 50 for update skip locked
  loop
    begin
      select * into p from private.workspace_lead_notice_plans where organization_id=e.organization_id and id=e.plan_id for update nowait;
      if not found then continue; end if;
      if p.expires_at<=v_now or private.workspace_lead_notice_authorized(p.organization_id,p.actor_id,p.factor_id) is not true then
        delete from private.workspace_lead_notice_plans where organization_id=p.organization_id and id=p.id;
        continue;
      end if;
      select * into w from public.automation_workflows where organization_id=p.organization_id and id=p.workflow_id for share nowait;
      if private.workspace_lead_notice_rule_supported(w) is not true or private.workspace_lead_notice_nonoverlapping(p.organization_id) is not true
        or (p.conditions,p.actions,p.max_runs_per_hour) is distinct from (w.conditions,w.actions,w.max_runs_per_hour) then
        delete from private.workspace_lead_notice_plans where organization_id=p.organization_id and id=p.id;
        continue;
      end if;
      select * into l from public.leads where organization_id=e.organization_id and id=e.lead_id for share nowait;
      if not found or l.owner_id is distinct from p.actor_id or l.deleted_at is not null or l.archived_at is not null or l.converted_at is not null
        or e.occurred_at<v_now-interval '30 minutes'
        or exists(select 1 from jsonb_array_elements(p.conditions) c where private.automation_condition_matches(
          jsonb_build_object('owner_id',l.owner_id,'priority',l.priority,'score',l.score),c) is not true)
        or (select count(*) from private.workspace_lead_notice_events n where n.plan_id=p.id and n.outcome='notified'
            and n.finished_at>v_now-interval '1 hour')>=least(p.max_runs_per_hour,20) then
        update private.workspace_lead_notice_events set outcome='skipped',finished_at=v_now where id=e.id and outcome is null;
        continue;
      end if;
      -- Event claim and effect commit together. Locked/replayed rows do not emit twice.
      update private.workspace_lead_notice_events set outcome='notified',finished_at=v_now where id=e.id and outcome is null;
      if not found then continue; end if;
      insert into public.notifications(organization_id,user_id,type,title,link,data)
      values(p.organization_id,p.actor_id,'automation.personal_lead_assignment',
        case when (select locale from public.profiles where id=p.actor_id)='ar' then 'تم إسناد عميل محتمل إليك' else 'A lead was assigned to you' end,
        '/app/leads/'||l.id,jsonb_build_object('event_id',e.id));
      delivered:=delivered+1;
    exception when lock_not_available or deadlock_detected then
      null;
    end;
  end loop;
  return delivered;
end;
$$;
revoke all on function public.run_workspace_lead_notice_events() from public,anon,authenticated,service_role;
grant execute on function public.run_workspace_lead_notice_events() to service_role;