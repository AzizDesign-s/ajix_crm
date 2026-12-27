-- Commercial launch opt-in is a reversible preparation record only. Neither
-- the membership nor the invitation supported-license constraint is touched.
create table private.restricted_license_launch_review (
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  package_version_id uuid not null references public.package_versions(id),
  license_key text not null check (license_key in ('lite','billing')),
  approved_at timestamptz not null,
  approved_quantity integer not null check (approved_quantity>0),
  contract jsonb not null,
  armed boolean not null default false,
  reviewed_by uuid not null,
  reviewed_at timestamptz not null default statement_timestamp(),
  primary key(subscription_id,package_version_id,license_key)
);
alter table private.restricted_license_launch_review enable row level security;
revoke all on private.restricted_license_launch_review from public,anon,authenticated,service_role;

create function private.disarm_restricted_launch_on_approval_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='DELETE' or old.approved_at is distinct from new.approved_at
    or old.is_current is distinct from new.is_current or old.quantity is distinct from new.quantity
    or old.contract is distinct from new.contract then
    update private.restricted_license_launch_review l set armed=false
    where l.subscription_id=old.subscription_id and l.package_version_id=old.package_version_id
      and l.license_key=old.license_key and l.armed;
  end if;
  return null;
end;
$$;
create trigger disarm_restricted_launch_on_approval_change
after update or delete on private.subscription_restricted_capacity_approvals
for each row execute function private.disarm_restricted_launch_on_approval_change();

create function public.read_restricted_license_launch_review(p_org uuid,p_subscription uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.subscriptions%rowtype;
begin
  perform private.require_restricted_capacity_review();
  select * into s from public.subscriptions where id=p_subscription and organization_id=p_org and status in ('active','trialing','grace','suspended');
  if not found then return null; end if;
  return jsonb_build_object('package_version_id',s.package_version_id,'runtime_enabled',false,'entries',coalesce((
    select jsonb_agg(jsonb_build_object('license_key',a.license_key,'approved_quantity',a.quantity,
      'approved_at',a.approved_at,'opt_in_recorded',coalesce(l.armed,false),'reviewed_at',l.reviewed_at)
      order by a.license_key)
    from private.subscription_restricted_capacity_approvals a
    join private.subscription_restricted_capacity p using(subscription_id,package_version_id,license_key)
    left join private.restricted_license_launch_review l on l.subscription_id=a.subscription_id
      and l.package_version_id=a.package_version_id and l.license_key=a.license_key
      and l.approved_at=a.approved_at and l.approved_quantity=a.quantity and l.contract=a.contract
    where a.subscription_id=s.id and a.package_version_id=s.package_version_id and a.is_current
      and a.contract=private.restricted_capacity_contract(s) and a.quantity=p.quantity
  ),'[]'::jsonb));
end;
$$;

create function public.set_restricted_license_launch_review(
  p_org uuid,p_subscription uuid,p_version uuid,p_license text,p_expected_approval timestamptz,
  p_expected_armed boolean,p_armed boolean,p_confirm boolean
) returns text language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype; a private.subscription_restricted_capacity_approvals%rowtype; prior boolean;
begin
  perform private.require_restricted_capacity_review();
  if p_confirm is not true or p_armed is null or p_expected_armed is null or p_version is null
    or p_license is null or p_license not in ('lite','billing') or p_expected_approval is null
    then raise exception 'Invalid restricted license launch review' using errcode='22023'; end if;
  if not exists(select 1 from public.subscriptions where id=p_subscription and organization_id=p_org)
    then return 'unavailable'; end if;
  perform private.advance_organization_seat_generation(p_org);
  begin
    select * into s from public.subscriptions where id=p_subscription and organization_id=p_org for share nowait;
  exception when lock_not_available then return 'conflict';
  end;
  if not found then return 'unavailable'; end if;
  if s.package_version_id is distinct from p_version then return 'conflict'; end if;

  select l.armed into prior from private.restricted_license_launch_review l
    where l.subscription_id=s.id and l.package_version_id=p_version and l.license_key=p_license
      and l.approved_at=p_expected_approval;
  if coalesce(prior,false) is distinct from p_expected_armed then return 'conflict'; end if;

  if not p_armed then
    if coalesce(prior,false) is false then return 'unchanged'; end if;
    update private.restricted_license_launch_review l set armed=false,reviewed_by=(select auth.uid()),reviewed_at=statement_timestamp()
    where l.subscription_id=s.id and l.package_version_id=p_version and l.license_key=p_license and l.approved_at=p_expected_approval;
  else
    if s.status not in ('active','trialing','grace') or not exists(
      select 1 from public.organizations o where o.id=p_org and o.status='active'
    ) then return 'unavailable'; end if;
    select a1.* into a from private.subscription_restricted_capacity_approvals a1
    join private.subscription_restricted_capacity p using(subscription_id,package_version_id,license_key)
    where a1.subscription_id=s.id and a1.package_version_id=p_version and a1.license_key=p_license
      and a1.is_current and a1.contract=private.restricted_capacity_contract(s) and p.quantity=a1.quantity
      and a1.approved_at=p_expected_approval and a1.quantity>0;
    if not found then return 'not_approved'; end if;
    if coalesce(prior,false) then return 'unchanged'; end if;
    insert into private.restricted_license_launch_review(subscription_id,package_version_id,license_key,
      approved_at,approved_quantity,contract,armed,reviewed_by)
    values(s.id,p_version,p_license,a.approved_at,a.quantity,a.contract,true,(select auth.uid()))
    on conflict(subscription_id,package_version_id,license_key) do update set approved_at=excluded.approved_at,
      approved_quantity=excluded.approved_quantity,contract=excluded.contract,armed=true,reviewed_by=excluded.reviewed_by,
      reviewed_at=statement_timestamp();
  end if;
  perform private.log_audit('platform',p_org,'subscription.restricted_launch_review_changed','subscriptions',s.id,null,
    jsonb_build_object('license_key',p_license,'version',p_version,'opt_in_recorded',p_armed,'runtime_enabled',false));
  return case when p_armed then 'opt_in_recorded' else 'opt_in_revoked' end;
end;
$$;
revoke all on function private.disarm_restricted_launch_on_approval_change(),
  public.read_restricted_license_launch_review(uuid,uuid),
  public.set_restricted_license_launch_review(uuid,uuid,uuid,text,timestamptz,boolean,boolean,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.read_restricted_license_launch_review(uuid,uuid),
  public.set_restricted_license_launch_review(uuid,uuid,uuid,text,timestamptz,boolean,boolean,boolean)
  to authenticated;

-- Only an active Full administrator can satisfy the last-admin invariant.
create or replace function private.guard_last_organization_admin()
returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if old.status <> 'active' or old.license_key <> 'full'
    or not exists (
      select 1 from public.organization_roles r
      where r.organization_id = old.organization_id and r.id = old.role_id and r.is_superuser
    ) then return coalesce(new, old); end if;

  if tg_op = 'UPDATE' and new.organization_id = old.organization_id and new.status = 'active' and new.license_key = 'full'
    and exists (
      select 1 from public.organization_roles r
      where r.organization_id = new.organization_id and r.id = new.role_id and r.is_superuser
    ) then return new; end if;

  if private.workflow_allowed('purge')
    or not exists (select 1 from public.organizations o where o.id = old.organization_id)
  then return coalesce(new, old); end if;

  perform pg_advisory_xact_lock(hashtextextended(old.organization_id::text, 0));
  insert into private.organization_admin_serialization(organization_id) values (old.organization_id)
    on conflict (organization_id) do update set organization_id = excluded.organization_id;

  if not exists (
    select 1 from public.organization_memberships m
    join public.organization_roles r on r.id = m.role_id and r.organization_id = m.organization_id
    where m.organization_id = old.organization_id and m.status = 'active' and m.license_key = 'full' and r.is_superuser and m.id <> old.id
  ) then
    perform private.fail('The organization must keep at least one active administrator.');
  end if;
  return coalesce(new, old);
end;
$$;
revoke all on function private.guard_last_organization_admin() from public, anon, authenticated;
drop trigger organization_memberships_guard_active_admin on public.organization_memberships;
create trigger organization_memberships_guard_active_admin
before update of status, role_id, organization_id, license_key or delete on public.organization_memberships
for each row execute function private.guard_last_organization_admin();

