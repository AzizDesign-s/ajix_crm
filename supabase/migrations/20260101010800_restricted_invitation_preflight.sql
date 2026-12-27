-- Metadata-only readiness review. This does not reserve a seat, write an invitation
-- or change the existing Full-only constraint / restricted membership lifecycle.
create function public.preview_restricted_invitation(
  p_org uuid, p_subscription uuid, p_role uuid, p_license text, p_allow_status_update boolean default false
) returns jsonb
language plpgsql stable security definer set search_path=''
as $$
declare
  s public.subscriptions%rowtype;
  r public.organization_roles%rowtype;
  capacity integer;
  used bigint;
begin
  perform private.require_restricted_capacity_review();
  if p_license is null or p_license not in ('lite','billing')
     or p_allow_status_update is null or (p_allow_status_update and p_license <> 'lite') then
    return jsonb_build_object('status','unsupported_class','reservation_enabled',false);
  end if;

  select s1.* into s from public.subscriptions s1
  join public.organizations o on o.id=s1.organization_id
  where s1.id=p_subscription and s1.organization_id=p_org and o.status='active'
    and (s1.status='active'
      or (s1.status='trialing' and (s1.trial_ends_at is null or s1.trial_ends_at>statement_timestamp()))
      or (s1.status='grace' and (s1.grace_ends_at is null or s1.grace_ends_at>statement_timestamp())));
  if not found then return jsonb_build_object('status','unavailable','reservation_enabled',false); end if;

  select * into r from public.organization_roles where id=p_role and organization_id=p_org;
  if not found or r.is_superuser or r.rank>=100 then
    return jsonb_build_object('status','invalid_role','reservation_enabled',false);
  end if;
  if not exists(select 1 from private.restricted_license_runtime where singleton and enabled) then
    return jsonb_build_object('status','launch_disabled','reservation_enabled',false);
  end if;

  select a.quantity into capacity
    from private.subscription_restricted_capacity_approvals a
    join private.subscription_restricted_capacity p using(subscription_id,package_version_id,license_key)
    join private.restricted_license_launch_review l using(subscription_id,package_version_id,license_key)
    where a.subscription_id=s.id and a.package_version_id=s.package_version_id and a.license_key=p_license
      and a.is_current and a.contract=private.restricted_capacity_contract(s) and a.quantity=p.quantity
      and l.armed and l.approved_at=a.approved_at and l.approved_quantity=a.quantity and l.contract=a.contract;
  if not found then return jsonb_build_object('status','not_approved','reservation_enabled',false); end if;

  if p_license='lite' and (
    private.module_enabled(p_org,'activities') is not true
    or not exists(select 1 from public.role_permissions where role_id=r.id and organization_id=p_org and permission_key='activities.read')
    or (p_allow_status_update and not exists(select 1 from public.role_permissions
      where role_id=r.id and organization_id=p_org and permission_key='activities.update'))
  ) then return jsonb_build_object('status','missing_permission','reservation_enabled',false); end if;

  select count(*) into used from public.organization_memberships
    where organization_id=p_org and status='active' and license_key=p_license;
  return jsonb_build_object(
    'status',case when used>=capacity then 'over_capacity' else 'requires_invitation_lifecycle' end,
    'reservation_enabled',false,
    'capacity',capacity,'active_members',used
  );
end;
$$;
revoke all on function public.preview_restricted_invitation(uuid,uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.preview_restricted_invitation(uuid,uuid,uuid,text,boolean) to authenticated;
