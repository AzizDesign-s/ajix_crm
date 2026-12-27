-- Restricted-seat lifecycle is reviewable but has no default-on or public enable path.
create table private.restricted_license_runtime (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false
);
insert into private.restricted_license_runtime values(true,false);
alter table private.restricted_license_runtime enable row level security;

create table private.restricted_member_licenses (
  membership_id uuid primary key references public.organization_memberships(id) on delete cascade,
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  package_version_id uuid not null references public.package_versions(id),
  license_key text not null check(license_key in ('lite','billing')),
  approved_at timestamptz not null,
  assigned_by uuid not null,
  assigned_at timestamptz not null default statement_timestamp()
);
alter table private.restricted_member_licenses enable row level security;

-- A private, transaction-bound mutation ticket is consumed by the membership trigger.
-- Unlike request GUCs, ordinary clients cannot spoof it. No row is retained after conversion.
create table private.restricted_membership_change_tickets (
  membership_id uuid primary key,
  tx xid8 not null,
  prior_license text not null,
  next_license text not null,
  next_status public.membership_status not null
);
alter table private.restricted_membership_change_tickets enable row level security;
revoke all on private.restricted_license_runtime,private.restricted_member_licenses,
  private.restricted_membership_change_tickets from public,anon,authenticated,service_role;

create function private.guard_restricted_membership_change() returns trigger
language plpgsql volatile security definer set search_path='' as $$
begin
  if tg_op='INSERT' and new.license_key='full' then return new; end if;
  if tg_op='DELETE' and (old.license_key='full'
    or not exists (select 1 from public.organizations where id=old.organization_id)) then return old; end if;
  if tg_op='UPDATE' then
    if old.license_key='full' and new.license_key='full' then return new; end if;
    if new.id=old.id and new.organization_id=old.organization_id and new.user_id=old.user_id and new.role_id=old.role_id then
      delete from private.restricted_membership_change_tickets t
        where t.membership_id=old.id and t.tx=pg_current_xact_id() and t.prior_license=old.license_key
          and t.next_license=new.license_key and t.next_status=new.status;
      if found then return new; end if;
    end if;
  end if;
  raise exception 'organization_memberships_supported_license: use the restricted membership lifecycle'
    using errcode='23514',constraint='organization_memberships_supported_license';
end;
$$;
create trigger guard_restricted_membership_change
before insert or update or delete on public.organization_memberships
for each row execute function private.guard_restricted_membership_change();
alter table public.organization_memberships drop constraint organization_memberships_supported_license;

create function private.restricted_assignment_current(p_membership uuid,p_subscription uuid,p_license text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from private.restricted_member_licenses g
    join public.organization_memberships m on m.id=g.membership_id
    join public.organizations o on o.id=m.organization_id and o.status='active'
    join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    join public.subscriptions s on s.id=g.subscription_id and s.organization_id=m.organization_id
      and s.package_version_id=g.package_version_id and s.status in ('active','trialing','grace','suspended')
    join private.subscription_restricted_capacity_approvals a on a.subscription_id=s.id
      and a.package_version_id=s.package_version_id and a.license_key=g.license_key and a.approved_at=g.approved_at
      and a.is_current and a.contract=private.restricted_capacity_contract(s)
    join private.restricted_license_launch_review l on l.subscription_id=a.subscription_id
      and l.package_version_id=a.package_version_id and l.license_key=a.license_key
      and l.approved_at=a.approved_at and l.approved_quantity=a.quantity and l.contract=a.contract and l.armed
    where g.membership_id=p_membership and g.subscription_id=p_subscription and g.license_key=p_license
      and m.status='active' and m.license_key=p_license and not r.is_superuser and r.rank<100
      and m.user_id is distinct from o.owner_user_id
      and exists(select 1 from private.restricted_license_runtime c where c.singleton and c.enabled)
  )
$$;

-- The owner fence is written by both assignment and downgrade; stale
-- repeatable-read/serializable conversions cannot miss an intervening assignment.
create table private.restricted_owner_work_serial (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  generation bigint not null default 0,
  primary key(organization_id,owner_id)
);
alter table private.restricted_owner_work_serial enable row level security;
revoke all on private.restricted_owner_work_serial from public,anon,authenticated,service_role;

create function private.fence_restricted_owner_work(p_org uuid,p_owner uuid) returns void
language sql volatile security definer set search_path='' as $$
  insert into private.restricted_owner_work_serial as old(organization_id,owner_id)
    values(p_org,p_owner)
  on conflict(organization_id,owner_id) do update set generation=old.generation+1
$$;

create function private.restricted_record_needs_owner(p_table text,p_org uuid,p_row jsonb)
returns boolean language sql stable security definer set search_path='' as $$
  select (p_row->>'deleted_at') is null and case p_table
    when 'leads' then not exists(select 1 from public.lead_statuses s where s.organization_id=p_org
      and s.id=(p_row->>'status_id')::uuid and s.category in ('converted','unqualified'))
    when 'deals' then p_row->>'status'='open'
    when 'quotations' then p_row->>'internal_status'<>'rejected'
      and p_row->>'customer_status' in ('not_sent','sent')
    when 'products' then p_row->>'status'='active'
    when 'activities' then p_row->>'status' in ('open','in_progress')
    else true
  end
$$;

create function private.guard_restricted_operational_owner() returns trigger
language plpgsql volatile security definer set search_path='' as $$
declare v_license text; v_edit boolean; v_enabled boolean; v_row jsonb; v_old jsonb;
begin
  if new.owner_id is null then return new; end if;
  v_row:=to_jsonb(new);
  if not private.restricted_record_needs_owner(tg_table_name,new.organization_id,v_row) then return new; end if;
  if tg_op='UPDATE' then
    v_old:=to_jsonb(old);
    if new.owner_id is not distinct from old.owner_id and new.organization_id=old.organization_id
      and (v_row->>'type') is not distinct from (v_old->>'type')
      and private.restricted_record_needs_owner(tg_table_name,old.organization_id,v_old) then return new; end if;
  end if;
  select enabled into v_enabled from private.restricted_license_runtime where singleton for share;
  if not coalesce(v_enabled,false) and not exists(
    select 1 from public.organization_memberships m where m.organization_id=new.organization_id
       and m.user_id=new.owner_id and m.license_key in ('lite','billing')
  ) then return new; end if;
  perform private.fence_restricted_owner_work(new.organization_id,new.owner_id);
  select m.license_key,coalesce(g.can_update_status,false) and exists(
      select 1 from private.restricted_member_licenses r where r.membership_id=m.id
        and private.restricted_assignment_current(m.id,r.subscription_id,'lite')
        and private.module_enabled(m.organization_id,'activities')
        and (select count(*) from public.role_permissions rp where rp.role_id=m.role_id and rp.organization_id=m.organization_id
          and rp.permission_key in ('activities.read','activities.update'))=2)
    into v_license,v_edit
    from public.organization_memberships m
    left join private.workspace_lite_assignment_grants g on g.membership_id=m.id
    where m.organization_id=new.organization_id and m.user_id=new.owner_id and m.status='active';
  if v_license in ('lite','billing') and not (v_license='lite' and tg_table_name='activities' and v_row->>'type'='task' and v_edit)
    then raise exception 'Reassign operational work to an eligible owner' using errcode='23514'; end if;
  return new;
end;
$$;
create trigger restricted_lead_owner before insert or update of owner_id,organization_id,status_id,deleted_at on public.leads for each row execute function private.guard_restricted_operational_owner();
create trigger restricted_deal_owner before insert or update of owner_id,organization_id,status,deleted_at on public.deals for each row execute function private.guard_restricted_operational_owner();
create trigger restricted_quote_owner before insert or update of owner_id,organization_id,internal_status,customer_status,deleted_at on public.quotations for each row execute function private.guard_restricted_operational_owner();
create trigger restricted_contact_owner before insert or update of owner_id,organization_id,deleted_at on public.contacts for each row execute function private.guard_restricted_operational_owner();
create trigger restricted_company_owner before insert or update of owner_id,organization_id,deleted_at on public.companies for each row execute function private.guard_restricted_operational_owner();
create trigger restricted_product_owner before insert or update of owner_id,organization_id,status,deleted_at on public.products for each row execute function private.guard_restricted_operational_owner();
create trigger restricted_task_owner before insert or update of owner_id,organization_id,type,status,deleted_at on public.activities for each row execute function private.guard_restricted_operational_owner();
revoke all on function private.fence_restricted_owner_work(uuid,uuid),private.restricted_record_needs_owner(text,uuid,jsonb),
  private.guard_restricted_operational_owner() from public,anon,authenticated,service_role;

create function public.change_restricted_workspace_license(
  p_org uuid,p_subscription uuid,p_membership uuid,p_expected_license text,p_next text,
  p_approval timestamptz,p_allow_status_update boolean,p_confirm boolean
) returns text language plpgsql security definer set search_path='' as $$
declare
  s public.subscriptions%rowtype;
  m public.organization_memberships%rowtype;
  o public.organizations%rowtype;
  r public.organization_roles%rowtype;
  a private.subscription_restricted_capacity_approvals%rowtype;
  v_license text;
  v_status public.membership_status := 'active';
  v_email text;
begin
  perform private.require_restricted_capacity_review();
  if p_confirm is not true or p_expected_license is null or p_expected_license not in ('full','lite','billing')
    or p_next is null or p_next not in ('full','lite','billing','revoke')
    or p_expected_license=p_next or p_allow_status_update is null
    or (p_allow_status_update and p_next<>'lite')
    or (p_expected_license<>'full' and p_next in ('lite','billing'))
    or (p_expected_license='full' and p_next='revoke')
    then raise exception 'Invalid restricted membership transition' using errcode='22023'; end if;
  if not exists(select 1 from public.subscriptions where id=p_subscription and organization_id=p_org)
    then return 'unavailable'; end if;
  perform private.advance_organization_seat_generation(p_org);
  begin
    select * into o from public.organizations where id=p_org for share nowait;
    if not found then return 'unavailable'; end if;
    select * into s from public.subscriptions where id=p_subscription and organization_id=p_org for share nowait;
    if not found then return 'unavailable'; end if;
    select * into m from public.organization_memberships where id=p_membership and organization_id=p_org for update nowait;
    if not found then return 'unavailable'; end if;
    select * into r from public.organization_roles where id=m.role_id and organization_id=p_org for share nowait;
    if not found then return 'unavailable'; end if;
  exception when lock_not_available then return 'conflict';
  end;
  if m.status<>'active' or m.license_key<>p_expected_license then return 'conflict'; end if;
  if m.user_id=(select auth.uid()) or m.user_id=o.owner_user_id or r.is_superuser or r.rank>=100
    then return 'protected_member'; end if;

  if p_next in ('lite','billing') then
    -- Hold the switch lock through the transaction, including feature-grant creation.
    perform 1 from private.restricted_license_runtime where singleton and enabled for share;
    if not found then return 'launch_disabled'; end if;
    if o.status<>'active' or (s.status='active'
      or (s.status='trialing' and (s.trial_ends_at is null or s.trial_ends_at>statement_timestamp()))
      or (s.status='grace' and (s.grace_ends_at is null or s.grace_ends_at>statement_timestamp()))) is not true
      then return 'unavailable'; end if;
    select a1.* into a from private.subscription_restricted_capacity_approvals a1
      join private.subscription_restricted_capacity p using(subscription_id,package_version_id,license_key)
      join private.restricted_license_launch_review l using(subscription_id,package_version_id,license_key)
      where a1.subscription_id=s.id and a1.package_version_id=s.package_version_id and a1.license_key=p_next
        and a1.approved_at=p_approval and a1.is_current and a1.contract=private.restricted_capacity_contract(s)
        and a1.quantity=p.quantity and l.armed and l.approved_at=a1.approved_at
        and l.approved_quantity=a1.quantity and l.contract=a1.contract;
    if not found then return 'not_approved'; end if;
    if (select count(*) from public.organization_memberships
        where organization_id=p_org and status='active' and license_key=p_next)>=a.quantity then return 'over_capacity'; end if;
    if p_next='lite' and (not private.module_enabled(p_org,'activities')
      or not exists(select 1 from public.role_permissions where role_id=r.id and organization_id=p_org and permission_key='activities.read')
      or (p_allow_status_update and not exists(select 1 from public.role_permissions
            where role_id=r.id and organization_id=p_org and permission_key='activities.update')))
    then return 'missing_permission'; end if;
    v_license:=p_next;
  else
    -- Return/revoke is allowed even after a commercial opt-in goes stale or runtime is disabled.
    -- Reactivation as Full never bypasses its own cap; deactivation always remains possible.
    if p_next='full' then
      if o.status<>'active' or s.status not in ('active','trialing','grace')
        then return 'unavailable'; end if;
      select lower(email) into v_email from auth.users where id=m.user_id;
      perform private.assert_organization_seat_capacity(p_org,null,v_email);
    else
      v_status:='deactivated';
    end if;
    v_license:='full';
  end if;

  if p_next in ('lite','billing','revoke') then
    perform private.fence_restricted_owner_work(p_org,m.user_id);
    if exists(select 1 from public.leads t join public.lead_statuses ls on ls.organization_id=t.organization_id and ls.id=t.status_id
        where t.organization_id=p_org and t.owner_id=m.user_id and t.deleted_at is null and ls.category not in ('converted','unqualified'))
      or exists(select 1 from public.deals t where t.organization_id=p_org and t.owner_id=m.user_id and t.deleted_at is null and t.status='open')
      or exists(select 1 from public.quotations t where t.organization_id=p_org and t.owner_id=m.user_id and t.deleted_at is null
        and t.internal_status<>'rejected' and t.customer_status in ('not_sent','sent'))
      or exists(select 1 from public.contacts t where t.organization_id=p_org and t.owner_id=m.user_id and t.deleted_at is null)
      or exists(select 1 from public.companies t where t.organization_id=p_org and t.owner_id=m.user_id and t.deleted_at is null)
      or exists(select 1 from public.products t where t.organization_id=p_org and t.owner_id=m.user_id and t.deleted_at is null and t.status='active')
      or exists(select 1 from public.activities t where t.organization_id=p_org and t.owner_id=m.user_id and t.deleted_at is null
        and t.status in ('open','in_progress') and not (p_next='lite' and p_allow_status_update and t.type='task'))
    then return 'work_reassignment_required'; end if;
  end if;

  insert into private.restricted_membership_change_tickets(membership_id,tx,prior_license,next_license,next_status)
    values(m.id,pg_current_xact_id(),m.license_key,v_license,v_status);
  update public.organization_memberships set license_key=v_license,status=v_status,
    deactivated_at=case when v_status='deactivated' then statement_timestamp() else null end where id=m.id and organization_id=p_org;
  delete from private.restricted_membership_change_tickets where membership_id=m.id;
  delete from private.workspace_lite_assignment_grants where membership_id=m.id;
  delete from private.workspace_billing_reader_grants where membership_id=m.id;
  delete from private.restricted_member_licenses where membership_id=m.id;
  if v_license<>'full' then
    insert into private.restricted_member_licenses(membership_id,subscription_id,package_version_id,license_key,approved_at,assigned_by)
      values(m.id,s.id,s.package_version_id,v_license,a.approved_at,(select auth.uid()));
    if v_license='lite' then
      insert into private.workspace_lite_assignment_grants(membership_id,can_update_status,granted_by)
        values(m.id,p_allow_status_update,(select auth.uid()));
    else
      insert into private.workspace_billing_reader_grants(membership_id,granted_by) values(m.id,(select auth.uid()));
    end if;
  end if;
  perform private.log_audit('platform',p_org,'subscription.restricted_member_license_changed','organization_memberships',m.id,null,
    jsonb_build_object('prior',m.license_key,'next',v_license,'status',v_status,'subscription_id',s.id,'version',s.package_version_id));
  return case when p_next='revoke' then 'revoked' else 'changed' end;
end;
$$;
revoke all on function private.guard_restricted_membership_change(),
  private.restricted_assignment_current(uuid,uuid,text),
  public.change_restricted_workspace_license(uuid,uuid,uuid,text,text,timestamptz,boolean,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.change_restricted_workspace_license(uuid,uuid,uuid,text,text,timestamptz,boolean,boolean) to authenticated;

create or replace function private.require_workspace_lite_tasks(p_org uuid,p_write boolean) returns void
language plpgsql stable security definer set search_path='' as $$
begin
  if coalesce((select auth.jwt())->>'aal','') <> 'aal2'
    or private.permission_scope(p_org,'activities.read') is distinct from 'own'::public.record_scope
    or not private.module_enabled(p_org,'activities')
    or not exists (
      select 1 from public.organization_memberships m
      join private.workspace_lite_assignment_grants g on g.membership_id=m.id
      join public.organizations o on o.id=m.organization_id
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
        and m.license_key='lite' and o.status='active' and (not p_write or g.can_update_status)
        and exists(select 1 from public.subscriptions s where s.organization_id=p_org and private.restricted_assignment_current(m.id,s.id,'lite'))
    )
    or not exists (
      select 1 from public.subscriptions s where s.organization_id=p_org
      and s.status in ('active','trialing','grace') and (
        not p_write or s.status='active'
        or (s.status='trialing' and (s.trial_ends_at is null or s.trial_ends_at>statement_timestamp()))
        or (s.status='grace' and (s.grace_ends_at is null or s.grace_ends_at>statement_timestamp()))
      )
    )
    or (p_write and private.permission_scope(p_org,'activities.update') is distinct from 'own'::public.record_scope)
  then perform private.forbid(); end if;
end;
$$;

create or replace function public.workspace_billing_only_summary(p_org uuid,p_subscription uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare sub public.subscriptions%rowtype; plan_name text; plan_version int; invoices jsonb;
begin
 if coalesce((select auth.jwt())->>'aal','')<>'aal2' or not exists(
   select 1 from public.organization_memberships m
   join private.workspace_billing_reader_grants g on g.membership_id=m.id
   join public.organizations o on o.id=m.organization_id
   where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
     and m.license_key='billing' and o.status='active' and private.restricted_assignment_current(m.id,p_subscription,'billing')
 ) then perform private.forbid(); end if;

 select * into sub from public.subscriptions s where s.id=p_subscription and s.organization_id=p_org
   and s.status in ('trialing','active','grace','suspended');
 if not found then return null; end if;

 select p.name,v.version into plan_name,plan_version from public.package_versions v
   join public.packages p on p.id=v.package_id where v.id=sub.package_version_id;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.issued_at desc,x.invoice_number),'[]'::jsonb) into invoices
 from (
   select i.invoice_number,i.status,i.issued_at,i.due_date,i.currency,i.total,i.balance_due
   from public.billing_invoices i
   where i.organization_id=p_org and i.subscription_id=sub.id
     and i.issued_at is not null and i.status in ('issued','partially_paid','paid','overdue','void')
   order by i.issued_at desc,i.invoice_number
   limit 25
 ) x;
 return jsonb_build_object(
   'subscription_id',sub.id,'status',sub.status,'billing_cycle',sub.billing_cycle,'currency',sub.currency,
   'plan_name',plan_name,'plan_version',plan_version,'current_period_end',sub.current_period_end,'trial_ends_at',sub.trial_ends_at,
   'legacy_full_seat_limit',sub.user_limit,'effective_full_seat_limit',private.workspace_effective_full_limit(p_org),
   'active_full_seats',(select count(*) from public.organization_memberships m
      where m.organization_id=p_org and m.status='active' and m.license_key='full'),
   'invoices',invoices
 );
end;
$$;

create or replace function public.discover_restricted_workspaces() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if coalesce((select auth.jwt())->>'aal','')<>'aal2' or (select auth.uid()) is null
    then perform private.forbid(); end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(w) order by lower(w.name),w.organization_id),'[]'::jsonb) from (
      select o.id as organization_id,o.name,m.license_key,s.id as subscription_id,
        (m.license_key='lite' and coalesce(l.can_update_status,false)
          and private.permission_scope(o.id,'activities.update')='own'::public.record_scope
          and (s.status='active'
           or (s.status='trialing' and (s.trial_ends_at is null or s.trial_ends_at>statement_timestamp()))
           or (s.status='grace' and (s.grace_ends_at is null or s.grace_ends_at>statement_timestamp())))
        ) is true as can_update_tasks
      from public.organization_memberships m
      join public.organizations o on o.id=m.organization_id and o.status='active'
      join public.subscriptions s on s.organization_id=o.id and s.status in ('active','trialing','grace','suspended')
      left join private.workspace_billing_reader_grants b on b.membership_id=m.id
      left join private.workspace_lite_assignment_grants l on l.membership_id=m.id
      where m.user_id=(select auth.uid()) and m.status='active'
        and private.restricted_assignment_current(m.id,s.id,m.license_key)
        and ((m.license_key='billing' and b.membership_id is not null)
          or (m.license_key='lite' and l.membership_id is not null and s.status <> 'suspended'
             and private.module_enabled(o.id,'activities')
             and private.permission_scope(o.id,'activities.read')='own'::public.record_scope))
      order by lower(o.name),o.id limit 30
    ) w
  );
end;
$$;

-- Serialize the Lite write with the private runtime shutdown.
create or replace function public.set_workspace_lite_task_status(
  p_org uuid,p_task uuid,p_expected text,p_status text
) returns text language plpgsql security definer set search_path='' as $$
begin
  if p_expected is null or p_expected not in ('open','in_progress')
    or p_status is null or p_status not in ('in_progress','completed')
    or p_expected=p_status then raise exception 'Unsupported task status transition.' using errcode='22023'; end if;
  perform private.require_workspace_lite_tasks(p_org,true);
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
  -- Keep membership and the explicit grant stable across the write, without waiting
  -- behind a competing change that may already hold a row and need the same org lock.
  begin
    perform 1 from private.restricted_license_runtime where singleton and enabled for share nowait;
    if not found then perform private.forbid(); end if;
    perform 1 from public.organization_memberships m
      join private.workspace_lite_assignment_grants g on g.membership_id=m.id
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
        and m.license_key='lite' and g.can_update_status for share of m,g nowait;
    if not found then perform private.forbid(); end if;
    perform 1 from public.organizations o where o.id=p_org and o.status='active' for share nowait;
    if not found then perform private.forbid(); end if;
    perform 1 from public.subscriptions s where s.organization_id=p_org and s.status in('active','trialing','grace')
      for share nowait;
    if not found then perform private.forbid(); end if;
  exception when lock_not_available then return 'conflict';
  end;
  perform private.require_workspace_lite_tasks(p_org,true);

  update public.activities a set status=p_status,
    completed_at=case when p_status='completed' then statement_timestamp() end,
    completed_by=case when p_status='completed' then (select auth.uid()) end
  where a.id=p_task and a.organization_id=p_org and a.owner_id=(select auth.uid())
    and a.type='task' and a.deleted_at is null and a.status=p_expected;
  if not found then return 'conflict'; end if;
  perform private.log_audit('organization',p_org,'lite_task.status_changed','activities',p_task,null,
    jsonb_build_object('from',p_expected,'to',p_status));
  return 'updated';
end;
$$;

