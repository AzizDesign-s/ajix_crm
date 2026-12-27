-- Approved capacity is a commercial review record, not an entitlement or assignment.
-- Both 10150 constraints remain validated. This release intentionally has no launch switch.
create table private.subscription_restricted_capacity_approvals (
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  package_version_id uuid not null references public.package_versions(id),
  license_key text not null check (license_key in ('lite','billing')),
  quantity integer not null check (quantity between 0 and 100000),
  contract jsonb not null,
  approved_by uuid not null,
  approved_at timestamptz not null default statement_timestamp(),
  is_current boolean not null default true,
  primary key(subscription_id,package_version_id,license_key),
  check (license_key <> 'billing' or quantity <= 1)
);
alter table private.subscription_restricted_capacity_approvals enable row level security;
revoke all on private.subscription_restricted_capacity_approvals from public,anon,authenticated,service_role;

create function private.require_restricted_capacity_review() returns void
language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_manage_full_capacity();
  if not private.has_platform_permission('organizations.manage') then perform private.forbid(); end if;
end;
$$;

create function private.restricted_capacity_contract(s public.subscriptions) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('version',s.package_version_id,'currency',s.currency,'billing_cycle',s.billing_cycle,
    'price',s.price,'period_start',s.current_period_start,'period_end',s.current_period_end,
    'user_limit',s.user_limit,'storage_limit_mb',s.storage_limit_mb,'trial_ends_at',s.trial_ends_at,
    'organization_id',s.organization_id)
$$;

create function private.retire_restricted_capacity_review() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='subscriptions' then
    if private.restricted_capacity_contract(old) is distinct from private.restricted_capacity_contract(new)
       or (old.status in ('active','trialing','grace','suspended') and new.status not in ('active','trialing','grace','suspended'))
    then
      update private.subscription_restricted_capacity_approvals set is_current=false
        where subscription_id=new.id and is_current;
    end if;
  else
    if tg_op='DELETE' or old.quantity is distinct from new.quantity then
      update private.subscription_restricted_capacity_approvals set is_current=false
      where subscription_id=old.subscription_id and package_version_id=old.package_version_id
        and license_key=old.license_key and is_current;
    end if;
  end if;
  return null;
end;
$$;
create trigger retire_restricted_capacity_review_on_contract after update on public.subscriptions
  for each row execute function private.retire_restricted_capacity_review();
create trigger retire_restricted_capacity_review_on_preparation after update or delete on private.subscription_restricted_capacity
  for each row execute function private.retire_restricted_capacity_review();

create function public.review_restricted_license_capacity(p_org uuid,p_subscription uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare s public.subscriptions%rowtype;
begin
  perform private.require_restricted_capacity_review();
  select * into s from public.subscriptions where id=p_subscription and organization_id=p_org
    and status in ('active','trialing','grace','suspended');
  if not found then return null; end if;
  return jsonb_build_object('contract',private.restricted_capacity_contract(s),'launch_enabled',false,
    'terms',coalesce((
      select jsonb_agg(jsonb_build_object('license_key',t.license_key,'prepared_quantity',p.quantity,
        'approved_quantity',a.quantity,'monthly_price_minor',t.monthly_price_minor,
        'annual_price_minor',t.annual_price_minor,'approved_at',a.approved_at) order by t.license_key)
      from private.package_version_license_terms t
      join public.package_versions v on v.id=t.package_version_id and v.is_published and v.currency=s.currency
      left join private.subscription_restricted_capacity p on p.subscription_id=s.id and p.package_version_id=t.package_version_id and p.license_key=t.license_key
      left join private.subscription_restricted_capacity_approvals a on a.subscription_id=s.id and a.package_version_id=t.package_version_id
        and a.license_key=t.license_key and a.is_current and a.quantity=p.quantity and a.contract=private.restricted_capacity_contract(s)
      where t.package_version_id=s.package_version_id and t.license_key in ('lite','billing')
    ),'[]'::jsonb));
end;
$$;

create function public.approve_restricted_license_capacity(
  p_org uuid,p_subscription uuid,p_license text,p_version uuid,p_prepared integer,
  p_expected_approved integer,p_contract jsonb,p_confirm boolean
) returns text language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype; c public.package_versions%rowtype; v_prepared integer; v_approved integer;
begin
  perform private.require_restricted_capacity_review();
  if p_confirm is not true or p_license is null or p_license not in ('lite','billing') or p_version is null
    or p_prepared is null or p_prepared<0 or p_prepared>100000 or (p_license='billing' and p_prepared>1)
    or p_expected_approved<0 or jsonb_typeof(p_contract) is distinct from 'object'
    then raise exception 'Invalid restricted seat approval' using errcode='22023'; end if;
  if not exists(select 1 from public.subscriptions where id=p_subscription and organization_id=p_org)
    then return 'unavailable'; end if;
  perform private.advance_organization_seat_generation(p_org);
  begin
    select * into s from public.subscriptions where id=p_subscription and organization_id=p_org
      and status in ('active','trialing','grace','suspended') for share nowait;
  exception when lock_not_available then return 'conflict';
  end;
  if not found then return 'unavailable'; end if;
  if s.package_version_id is distinct from p_version or private.restricted_capacity_contract(s) is distinct from p_contract
    then return 'conflict'; end if;
  select * into c from public.package_versions where id=p_version and is_published and currency=s.currency;
  if not found or not exists(select 1 from private.package_version_license_terms where package_version_id=p_version and license_key=p_license)
    then return 'no_terms'; end if;
  select quantity into v_prepared from private.subscription_restricted_capacity
    where subscription_id=s.id and package_version_id=p_version and license_key=p_license;
  if v_prepared is distinct from p_prepared then return 'conflict'; end if;
  if (select count(*) from public.organization_memberships
      where organization_id=p_org and status='active' and license_key=p_license)>p_prepared then return 'over_capacity'; end if;
  select quantity into v_approved from private.subscription_restricted_capacity_approvals
    where subscription_id=s.id and package_version_id=p_version and license_key=p_license and is_current and contract=p_contract;
  if v_approved is distinct from p_expected_approved then return 'conflict'; end if;
  if v_approved=p_prepared then return 'unchanged'; end if;
  insert into private.subscription_restricted_capacity_approvals(subscription_id,package_version_id,license_key,quantity,contract,approved_by)
    values(s.id,p_version,p_license,p_prepared,p_contract,(select auth.uid()))
    on conflict(subscription_id,package_version_id,license_key) do update set quantity=excluded.quantity,
      contract=excluded.contract,approved_by=excluded.approved_by,approved_at=statement_timestamp(),is_current=true;
  perform private.log_audit('platform',p_org,'subscription.restricted_capacity_approved','subscriptions',s.id,null,
    jsonb_build_object('license_key',p_license,'quantity',p_prepared,'version',p_version,'launch_enabled',false));
  return 'approved';
end;
$$;

-- Eligibility is informational and never reserves a seat, demotes a member or writes feature grants.
create function public.review_restricted_member_assignment(
  p_org uuid,p_subscription uuid,p_membership uuid,p_license text
) returns text language plpgsql stable security definer set search_path='' as $$
declare s public.subscriptions%rowtype; v_approved integer; m record;
begin
  perform private.require_restricted_capacity_review();
  if p_license is null or p_license not in ('lite','billing') then return 'unsupported'; end if;
  select * into s from public.subscriptions where id=p_subscription and organization_id=p_org
    and status in ('active','trialing','grace','suspended');
  if not found then return 'unavailable'; end if;
  select mm.status,mm.license_key,mm.user_id,r.is_superuser,r.rank,o.owner_user_id,o.status as org_status
    into m from public.organization_memberships mm
    join public.organization_roles r on r.id=mm.role_id and r.organization_id=mm.organization_id
    join public.organizations o on o.id=mm.organization_id
    where mm.id=p_membership and mm.organization_id=p_org;
  if not found or m.org_status<>'active' or m.status<>'active' or m.license_key<>'full' then return 'unavailable'; end if;
  if m.is_superuser or m.rank>=100 or m.user_id=m.owner_user_id then return 'protected_member'; end if;
  select a.quantity into v_approved from private.subscription_restricted_capacity_approvals a
    join private.subscription_restricted_capacity p using(subscription_id,package_version_id,license_key)
    where a.subscription_id=s.id and a.package_version_id=s.package_version_id and a.license_key=p_license
      and a.is_current and a.contract=private.restricted_capacity_contract(s) and a.quantity=p.quantity;
  if not found then return 'not_approved'; end if;
  if (select count(*) from public.organization_memberships
      where organization_id=p_org and status='active' and license_key=p_license)>=v_approved then return 'over_capacity'; end if;
  return 'launch_disabled';
end;
$$;

revoke all on function private.require_restricted_capacity_review(),private.restricted_capacity_contract(public.subscriptions),
  private.retire_restricted_capacity_review(),public.review_restricted_license_capacity(uuid,uuid),
  public.approve_restricted_license_capacity(uuid,uuid,text,uuid,integer,integer,jsonb,boolean),
  public.review_restricted_member_assignment(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.review_restricted_license_capacity(uuid,uuid),
  public.approve_restricted_license_capacity(uuid,uuid,text,uuid,integer,integer,jsonb,boolean),
  public.review_restricted_member_assignment(uuid,uuid,uuid,text) to authenticated;

-- Canonical Full summary and capacity counts remain Full-only.
create or replace function private.assert_organization_seat_capacity(p_org uuid,p_skip uuid,p_email text)
returns void language plpgsql security definer set search_path='' as $$
declare cap int; used bigint;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 cap := private.workspace_effective_full_limit(p_org);
 if cap is null then return; end if;
 select (select count(*) from public.organization_memberships where organization_id=p_org and status='active' and license_key='full') +
 (select count(distinct lower(i.email::text)) from public.invitations i
  where i.organization_id=p_org and i.kind='organization' and i.status='pending' and i.license_key='full' and i.expires_at>clock_timestamp()
    and i.id is distinct from p_skip and lower(i.email::text) is distinct from p_email
    and not exists (select 1 from public.organization_memberships m join auth.users u on m.user_id=u.id
      where m.organization_id=p_org and m.status='active' and m.license_key='full' and lower(u.email)=lower(i.email::text))) into used;
 if used>=cap then raise exception 'Seat limit reached (% of % users including reserved seats).',used,cap using errcode='P0001'; end if;
end;
$$;

create or replace function private.workspace_seat_summary(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  active_seats bigint;
  reserved_seats bigint;
  seat_limit int;
  plan_exists boolean;
begin
  if not exists(select 1 from public.organizations where id=p_org) then return null; end if;
  select exists(select 1 from public.subscriptions where organization_id=p_org and status in ('trialing','active','grace','suspended')) into plan_exists;
  seat_limit := private.workspace_effective_full_limit(p_org);
  select count(*) into active_seats from public.organization_memberships
    where organization_id=p_org and status='active' and license_key='full';
  select count(distinct lower(i.email::text)) into reserved_seats from public.invitations i
    where i.organization_id=p_org and i.kind='organization' and i.status='pending' and i.license_key='full'
      and i.expires_at > statement_timestamp()
      and not exists(select 1 from public.organization_memberships m join auth.users u on u.id=m.user_id
        where m.organization_id=p_org and m.status='active' and m.license_key='full' and lower(u.email)=lower(i.email::text));
  return jsonb_build_object(
    'active',active_seats,'reserved',reserved_seats,'limit',seat_limit,'has_subscription',plan_exists,
    'available',case when seat_limit is not null then greatest(0,seat_limit-active_seats-reserved_seats) end,
    'over_limit',case when seat_limit is not null then greatest(0,active_seats+reserved_seats-seat_limit) end);
end;
$$;
