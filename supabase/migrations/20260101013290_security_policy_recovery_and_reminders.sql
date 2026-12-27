-- Batch 11 (local first; hosted application needs separate approval):
-- two-factor policy with history, two-factor recovery, new subtasks and personal task reminders.

-- ---------------------------------------------------------------------------
-- 1. Two-factor policy
-- ---------------------------------------------------------------------------
create table private.workspace_security_policies (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  two_factor text not null default 'optional' check (two_factor in ('optional','administrators','everyone')),
  enforced_from timestamptz,
  updated_at timestamptz not null default now(),
  check ((two_factor='optional') = (enforced_from is null))
);
create table private.workspace_security_policy_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  two_factor text not null check (two_factor in ('optional','administrators','everyone')),
  enforced_from timestamptz,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default clock_timestamp(),
  unique (organization_id,id)
);
create index workspace_security_policy_history_recent on private.workspace_security_policy_history(organization_id,changed_at desc);
alter table private.workspace_security_policies enable row level security;
alter table private.workspace_security_policy_history enable row level security;
revoke all on private.workspace_security_policies,private.workspace_security_policy_history from public,anon,authenticated,service_role;

-- True when this session must be verified with a second factor before it may use the workspace.
create function private.two_factor_blocked(p_org uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select (select auth.uid()) is not null and coalesce((select auth.jwt())->>'aal','aal1')<>'aal2'
    and exists(select 1 from private.workspace_security_policies p
      join public.organization_memberships m on m.organization_id=p.organization_id and m.user_id=(select auth.uid())
        and m.status='active' and m.license_key='full'
      join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
      where p.organization_id=p_org and p.enforced_from<=now()
        and (p.two_factor='everyone' or (p.two_factor='administrators' and r.is_superuser)));
$$;

-- The three shared access gates. Bodies are unchanged apart from the policy check.
create or replace function private.org_access_level(p_org uuid) returns text
language plpgsql stable security definer set search_path='' as $$
declare
  v_org_status public.org_status;
  v_sub public.subscriptions%rowtype;
begin
  if not exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active' and m.license_key = 'full'
  ) then
    return 'none';
  end if;
  if private.two_factor_blocked(p_org) then
    return 'none';
  end if;

  select o.status into v_org_status from public.organizations o where o.id = p_org;
  if v_org_status is null or v_org_status in ('suspended', 'archived') then
    return 'none';
  end if;

  select s.* into v_sub
  from public.subscriptions s
  where s.organization_id = p_org
  order by (s.status in ('trialing', 'active', 'grace', 'suspended')) desc, s.created_at desc
  limit 1;

  if not found then
    return 'none';
  end if;

  if v_org_status = 'offboarding' then
    return 'read';
  end if;

  if v_sub.status = 'active' then
    return 'write';
  elsif v_sub.status = 'trialing' then
    return case when v_sub.trial_ends_at is null or v_sub.trial_ends_at > now() then 'write' else 'read' end;
  elsif v_sub.status = 'grace' then
    return case when v_sub.grace_ends_at is null or v_sub.grace_ends_at > now() then 'write' else 'read' end;
  elsif v_sub.status = 'expired' then
    return 'read';
  end if;
  return 'none';
end;
$$;

create or replace function private.permission_scope(p_org uuid, p_permission text) returns public.record_scope
language sql stable security definer set search_path='' as $$
  select private.workspace_license_scope_ceiling(
    m.license_key,
    p_permission,
    case when m.license_key = 'full' and r.is_superuser then 'all'::public.record_scope else (
      select rp.scope from public.role_permissions rp
      where rp.role_id = m.role_id and rp.permission_key = p_permission
    ) end
  )
  from public.organization_memberships m
  join public.organization_roles r on r.id = m.role_id and r.organization_id = m.organization_id
  where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active'
    and not private.two_factor_blocked(p_org);
$$;

create or replace function private.has_full_workspace_membership(p_org uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.license_key = 'full'
  ) and not private.two_factor_blocked(p_org);
$$;

-- Lets the app send the person to verification instead of a "workspace suspended" page.
create function public.my_two_factor_blocks() returns uuid[]
language sql stable security definer set search_path='' as $$
  select coalesce(array_agg(m.organization_id order by m.organization_id),'{}'::uuid[])
  from public.organization_memberships m
  where m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
    and private.two_factor_blocked(m.organization_id);
$$;

create function public.workspace_security_policy(p_org uuid,p_operation text,p_two_factor text default null,p_days integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); super boolean; manager boolean; current private.workspace_security_policies%rowtype; from_at timestamptz;
begin
 if actor is null or private.org_can_read(p_org) is not true then perform private.forbid(); end if;
 select r.is_superuser into super from public.organization_memberships m
  join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
  where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full';
 if not found then perform private.forbid(); end if;
 manager:=super and private.crm_allowed(p_org,'settings','settings.manage',true);
 if p_operation='save' then
  -- Requiring a verified session here also stops an administrator from locking themselves out.
  if manager is not true or coalesce((select auth.jwt())->>'aal','')<>'aal2' then perform private.forbid(); end if;
  if coalesce(p_two_factor,'') not in ('optional','administrators','everyone')
   or (p_two_factor<>'optional' and coalesce(p_days,-1) not in (0,7,14,30)) or (p_two_factor='optional' and p_days is not null)
   then raise exception 'Invalid security policy.' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('security_policy:'||p_org::text,0));
  select * into current from private.workspace_security_policies p where p.organization_id=p_org;
  if p_two_factor<>'optional' then from_at:=now()+make_interval(days=>p_days); end if;
  if coalesce(current.two_factor,'optional')='optional' and p_two_factor='optional' then return '{"status":"unchanged"}'::jsonb; end if;
  insert into private.workspace_security_policies(organization_id,two_factor,enforced_from) values(p_org,p_two_factor,from_at)
   on conflict(organization_id) do update set two_factor=excluded.two_factor,enforced_from=excluded.enforced_from,updated_at=now();
  insert into private.workspace_security_policy_history(organization_id,two_factor,enforced_from,changed_by) values(p_org,p_two_factor,from_at,actor);
  perform private.log_audit('organization',p_org,'security.policy_changed','organizations',p_org,null,jsonb_build_object(
   'before',jsonb_build_object('two_factor',coalesce(current.two_factor,'optional'),'enforced_from',current.enforced_from),
   'after',jsonb_build_object('two_factor',p_two_factor,'enforced_from',from_at)));
  if p_two_factor<>'optional' then
   insert into public.notifications(organization_id,user_id,type,title,link)
   select p_org,m.user_id,'security.two_factor_required',
    case when f.locale='ar' then 'يلزم تفعيل المصادقة الثنائية لحسابك' else 'Two-factor authentication is required for your account' end,'/app/security'
   from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
    left join public.profiles f on f.id=m.user_id
   where m.organization_id=p_org and m.status='active' and m.license_key='full' and m.user_id<>actor
    and (p_two_factor='everyone' or r.is_superuser)
    and not exists(select 1 from auth.mfa_factors x where x.user_id=m.user_id and x.status='verified');
  end if;
  return '{"status":"saved"}'::jsonb;
 elsif p_operation='read' then
  select * into current from private.workspace_security_policies p where p.organization_id=p_org;
  return jsonb_build_object('two_factor',coalesce(current.two_factor,'optional'),'enforced_from',current.enforced_from,
   'applies',coalesce(current.two_factor='everyone' or (current.two_factor='administrators' and super),false),
   'enrolled',exists(select 1 from auth.mfa_factors x where x.user_id=actor and x.status='verified'),
   'manage',coalesce(manager,false),
   'waiting',case when manager then (select jsonb_build_object(
      'administrators',count(*) filter(where r.is_superuser),'everyone',count(*))
     from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
     where m.organization_id=p_org and m.status='active' and m.license_key='full'
      and not exists(select 1 from auth.mfa_factors x where x.user_id=m.user_id and x.status='verified')) end,
   'history',case when manager then (select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'two_factor',h.two_factor,
      'enforced_from',h.enforced_from,'changed_by',h.changed_by,'changed_at',h.changed_at) order by h.changed_at desc),'[]'::jsonb)
     from (select * from private.workspace_security_policy_history x where x.organization_id=p_org order by x.changed_at desc limit 20) h) end);
 end if;
 raise exception 'Invalid operation' using errcode='22023';
end; $$;

-- ---------------------------------------------------------------------------
-- 2. Two-factor recovery
-- ---------------------------------------------------------------------------
-- A signed-in person who cannot pass the second step asks the other administrators for help.
create function public.request_two_factor_help() returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); org uuid; member uuid; who text; sent integer;
begin
 if actor is null then perform private.forbid(); end if;
 if not exists(select 1 from auth.mfa_factors f where f.user_id=actor and f.status='verified')
  or coalesce((select auth.jwt())->>'aal','')='aal2' then return '{"status":"not_needed"}'::jsonb; end if;
 perform pg_advisory_xact_lock(hashtextextended('two_factor_help:'||actor::text,0));
 select m.organization_id,m.id into org,member from public.organization_memberships m
  join public.organizations o on o.id=m.organization_id and o.status='active'
  where m.user_id=actor and m.status='active' and m.license_key='full' order by m.organization_id limit 1;
 -- An administrator may only reset an account that belongs to their workspace alone.
 if org is null or private.account_used_elsewhere(org,actor) then return '{"status":"support"}'::jsonb; end if;
 if exists(select 1 from public.notifications n where n.organization_id=org and n.type='security.two_factor_help'
  and n.data->>'member'=member::text and n.created_at>now()-interval '24 hours') then return '{"status":"already"}'::jsonb; end if;
 select coalesce(nullif(btrim(p.full_name),''),u.email) into who from auth.users u left join public.profiles p on p.id=u.id where u.id=actor;
 insert into public.notifications(organization_id,user_id,type,title,link,data)
 select org,m.user_id,'security.two_factor_help',
  case when p.locale='ar' then 'طلب مساعدة في المصادقة الثنائية: ' else 'Two-factor help requested: ' end||left(coalesce(who,''),120),
  '/app/team/'||member,jsonb_build_object('member',member)
 from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id and r.is_superuser
  left join public.profiles p on p.id=m.user_id
 where m.organization_id=org and m.status='active' and m.license_key='full' and m.user_id<>actor;
 get diagnostics sent=row_count;
 if sent=0 then return '{"status":"support"}'::jsonb; end if;
 perform private.log_audit('organization',org,'employee.two_factor_help_requested','organization_memberships',member,null,null);
 return '{"status":"sent"}'::jsonb;
end; $$;

create function public.workspace_reset_employee_two_factor(p_org uuid,p_member uuid,p_identity text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare target uuid:=private.workspace_account_support_target(p_org,p_member); removed integer; ended integer;
begin
 if coalesce(p_identity,'') not in ('in_person','video_call','known_phone') then
  raise exception 'Confirm how you checked this person''s identity.' using errcode='22023'; end if;
 if private.account_used_elsewhere(p_org,target) then return '{"status":"shared"}'::jsonb; end if;
 delete from auth.mfa_factors f where f.user_id=target;
 get diagnostics removed=row_count;
 if removed=0 then return '{"status":"none"}'::jsonb; end if;
 delete from auth.sessions s where s.user_id=target;
 get diagnostics ended=row_count;
 perform private.log_audit('organization',p_org,'employee.two_factor_reset','organization_memberships',p_member,null,
  jsonb_build_object('identity_check',p_identity,'sessions_ended',ended));
 insert into public.notifications(organization_id,user_id,type,title,link)
 select p_org,target,'security.two_factor_reset',
  case when (select p.locale from public.profiles p where p.id=target)='ar' then 'أعاد مسؤول تعيين المصادقة الثنائية لحسابك'
   else 'An administrator reset your two-factor authentication' end,'/app/security';
 return '{"status":"reset"}'::jsonb;
end; $$;

-- ---------------------------------------------------------------------------
-- 3. Create a subtask, and personal task reminders
-- ---------------------------------------------------------------------------
create function public.workspace_create_subtask(p_org uuid,p_parent uuid,p_subject text,p_due timestamptz default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); parent public.activities%rowtype; child uuid; result jsonb;
begin
 if actor is null or private.crm_can(p_org,'activities','activities.create',actor,true) is not true
  or private.crm_can(p_org,'activities','activities.update',actor,true) is not true then perform private.forbid(); end if;
 select * into parent from public.activities a where a.organization_id=p_org and a.id=p_parent and a.type='task' and a.deleted_at is null
  and a.status in ('open','in_progress') and private.crm_can(p_org,'activities','activities.update',a.owner_id,true) for update;
 if not found then perform private.forbid(); end if;
 if char_length(btrim(coalesce(p_subject,''))) not between 2 and 300 then raise exception 'Enter a subtask title.' using errcode='22023'; end if;
 insert into public.activities(organization_id,type,subject,priority,due_at,lead_id,contact_id,company_id,deal_id,quotation_id,owner_id)
 values(p_org,'task',btrim(p_subject),parent.priority,p_due,parent.lead_id,parent.contact_id,parent.company_id,parent.deal_id,parent.quotation_id,actor)
 returning id into child;
 result:=public.workspace_task_subtasks(p_org,p_parent,'link',child);
 -- Raising removes the new task again, so a refused link never leaves a stray task.
 if result->>'status' is distinct from 'saved' then raise exception 'This task cannot take another subtask.' using errcode='23514'; end if;
 return jsonb_build_object('status','saved','id',child);
end; $$;

create table private.workspace_task_reminders (
  organization_id uuid not null,
  activity_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  remind_at timestamptz not null,
  sent_at timestamptz,
  primary key (organization_id,activity_id,user_id),
  foreign key (organization_id,activity_id) references public.activities(organization_id,id) on delete cascade
);
create index workspace_task_reminders_due on private.workspace_task_reminders(remind_at) where sent_at is null;
alter table private.workspace_task_reminders enable row level security;
revoke all on private.workspace_task_reminders from public,anon,authenticated,service_role;

create function public.workspace_task_reminder(p_org uuid,p_task uuid,p_operation text,p_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); task_status text; saved private.workspace_task_reminders%rowtype;
begin
 if actor is null or private.has_full_workspace_membership(p_org) is not true then perform private.forbid(); end if;
 select a.status into task_status from public.activities a where a.organization_id=p_org and a.id=p_task and a.type='task'
  and a.deleted_at is null and private.crm_can(p_org,'activities','activities.read',a.owner_id,false);
 if not found then perform private.forbid(); end if;
 if p_operation='save' then
  if task_status not in ('open','in_progress') or p_at is null or p_at<=now() or p_at>now()+interval '1 year' then
   raise exception 'Choose a future time within one year for an open task.' using errcode='22023'; end if;
  insert into private.workspace_task_reminders as r(organization_id,activity_id,user_id,remind_at) values(p_org,p_task,actor,p_at)
   on conflict(organization_id,activity_id,user_id) do update set remind_at=excluded.remind_at,sent_at=null;
 elsif p_operation='clear' then
  delete from private.workspace_task_reminders r where r.organization_id=p_org and r.activity_id=p_task and r.user_id=actor;
 elsif p_operation is distinct from 'read' then raise exception 'Invalid operation' using errcode='22023';
 end if;
 select * into saved from private.workspace_task_reminders r where r.organization_id=p_org and r.activity_id=p_task and r.user_id=actor;
 return jsonb_build_object('at',saved.remind_at,'sent',saved.sent_at is not null,'open',task_status in ('open','in_progress'));
end; $$;

create function public.emit_workspace_task_reminders(p_limit integer default 100) returns integer
language plpgsql security definer set search_path='' as $$
declare x record; sent integer:=0;
begin
 for x in select r.organization_id,r.activity_id,r.user_id from private.workspace_task_reminders r
  where r.sent_at is null and r.remind_at<=now() order by r.remind_at limit greatest(1,least(500,coalesce(p_limit,100))) for update skip locked
 loop
  -- Handled once, even when the person can no longer open the task or it is finished.
  update private.workspace_task_reminders r set sent_at=now()
   where (r.organization_id,r.activity_id,r.user_id)=(x.organization_id,x.activity_id,x.user_id);
  continue when not exists(select 1 from public.activities a join public.organizations o on o.id=a.organization_id and o.status='active'
   where a.organization_id=x.organization_id and a.id=x.activity_id and a.deleted_at is null and a.status in ('open','in_progress'));
  continue when private.member_can_open_record(x.organization_id,x.user_id,'activity',x.activity_id) is not true;
  insert into public.notifications(organization_id,user_id,type,title,link)
  select x.organization_id,x.user_id,'task.reminder',case when (select p.locale from public.profiles p where p.id=x.user_id)='ar'
   then 'تذكير بمهمة' else 'Task reminder' end,'/app/activities/'||x.activity_id;
  sent:=sent+1;
 end loop;
 return sent;
end; $$;

-- ---------------------------------------------------------------------------
-- 4. Function grants
-- ---------------------------------------------------------------------------
revoke all on function private.two_factor_blocked(uuid),public.my_two_factor_blocks(),public.workspace_security_policy(uuid,text,text,integer),
 public.request_two_factor_help(),public.workspace_reset_employee_two_factor(uuid,uuid,text),
 public.workspace_create_subtask(uuid,uuid,text,timestamptz),public.workspace_task_reminder(uuid,uuid,text,timestamptz),
 public.emit_workspace_task_reminders(integer) from public,anon,authenticated,service_role;
grant execute on function public.my_two_factor_blocks(),public.workspace_security_policy(uuid,text,text,integer),
 public.request_two_factor_help(),public.workspace_reset_employee_two_factor(uuid,uuid,text),
 public.workspace_create_subtask(uuid,uuid,text,timestamptz),public.workspace_task_reminder(uuid,uuid,text,timestamptz) to authenticated;
grant execute on function public.emit_workspace_task_reminders(integer) to service_role;
