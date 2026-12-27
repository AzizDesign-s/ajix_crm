-- Restricted capacity inquiries are separate from Full requests and entitlements.
-- Nothing reads these rows for billing, approvals, launch, invitations or membership.
create table private.workspace_restricted_capacity_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  package_version_id uuid not null references public.package_versions(id),
  license_key text not null check(license_key in ('lite','billing')),
  requested_total integer not null check(requested_total between 1 and 100000),
  status text not null default 'pending' check(status in ('pending','cancelled','reviewed','declined')),
  requested_at timestamptz not null default statement_timestamp(),
  requested_by uuid not null,
  resolved_at timestamptz,
  resolved_by uuid,
  check(license_key<>'billing' or requested_total=1)
);
create unique index restricted_capacity_one_pending_per_plan
  on private.workspace_restricted_capacity_requests(subscription_id,package_version_id,license_key) where status='pending';
create index restricted_capacity_requests_org_history
  on private.workspace_restricted_capacity_requests(organization_id,requested_at desc,id);
alter table private.workspace_restricted_capacity_requests enable row level security;
revoke all on private.workspace_restricted_capacity_requests from public,anon,authenticated,service_role;

create function private.require_workspace_restricted_request(p_org uuid,p_write boolean)
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or not private.crm_allowed(p_org,'settings','settings.manage',p_write)
    or not exists(
      select 1 from public.organization_memberships m
      join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
        and m.license_key='full' and r.is_superuser
    ) then perform private.forbid(); end if;
end;
$$;

create function private.restricted_capacity_request_projection(p_org uuid,p_subscription uuid,p_version uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('subscription_id',p_subscription,'version',p_version,'rows',coalesce((
    select jsonb_agg(to_jsonb(q) order by (q.current_version and q.status='pending') desc,q.requested_at desc,q.id)
    from (
      select id,license_key,requested_total,status,requested_at,resolved_at,coalesce(package_version_id=p_version,false) current_version
      from private.workspace_restricted_capacity_requests
      where organization_id=p_org and subscription_id=p_subscription
      order by (coalesce(package_version_id=p_version,false) and status='pending') desc,requested_at desc,id limit 20
    ) q),'[]'::jsonb))
$$;

create function public.workspace_restricted_capacity_requests(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.subscriptions%rowtype;
begin
  perform private.require_workspace_restricted_request(p_org,false);
  select * into s from public.subscriptions where organization_id=p_org and status in ('trialing','active','grace','suspended');
  if not found then return null; end if;
  return private.restricted_capacity_request_projection(p_org,s.id,s.package_version_id);
end;
$$;

create function public.platform_restricted_capacity_requests(p_org uuid,p_subscription uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.subscriptions%rowtype;
begin
  if coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or not (private.has_platform_permission('organizations.read') and private.has_platform_permission('subscriptions.read'))
    then perform private.forbid(); end if;
  select * into s from public.subscriptions where id=p_subscription and organization_id=p_org;
  if not found then return null; end if;
  return private.restricted_capacity_request_projection(p_org,s.id,case when s.status in ('trialing','active','grace','suspended') then s.package_version_id end);
end;
$$;

create function public.request_workspace_restricted_capacity(p_org uuid,p_subscription uuid,p_version uuid,p_license text,p_total integer)
returns text language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype; v_request uuid;
begin
  perform private.require_workspace_restricted_request(p_org,true);
  if p_license is null or p_license not in ('lite','billing') or p_total is null or p_total not between 1 and 100000
    or (p_license='billing' and p_total<>1) or p_subscription is null or p_version is null
    then raise exception 'Invalid restricted capacity inquiry' using errcode='22023'; end if;
  perform private.advance_organization_seat_generation(p_org);
  begin
    select * into s from public.subscriptions where organization_id=p_org and id=p_subscription
      and status in ('trialing','active','grace') for share nowait;
  exception when lock_not_available then return 'conflict';
  end;
  if not found or s.package_version_id is distinct from p_version then return 'conflict'; end if;
  perform private.require_workspace_restricted_request(p_org,true);
  insert into private.workspace_restricted_capacity_requests(organization_id,subscription_id,package_version_id,license_key,requested_total,requested_by)
    values(p_org,s.id,p_version,p_license,p_total,(select auth.uid()))
    on conflict(subscription_id,package_version_id,license_key) where status='pending' do nothing returning id into v_request;
  if not found then return 'duplicate'; end if;
  perform private.log_audit('organization',p_org,'restricted_capacity.inquiry_requested','workspace_restricted_capacity_requests',v_request,null,
    jsonb_build_object('license_key',p_license,'requested_total',p_total,'version',p_version));
  return 'requested';
end;
$$;

create function public.cancel_workspace_restricted_capacity(p_org uuid,p_request uuid)
returns text language plpgsql security definer set search_path='' as $$
begin
  perform private.require_workspace_restricted_request(p_org,true);
  update private.workspace_restricted_capacity_requests set status='cancelled',resolved_at=statement_timestamp(),resolved_by=(select auth.uid())
    where id=p_request and organization_id=p_org and status='pending';
  if not found then return 'not_pending'; end if;
  perform private.log_audit('organization',p_org,'restricted_capacity.inquiry_cancelled','workspace_restricted_capacity_requests',p_request,null,null);
  return 'cancelled';
end;
$$;

create function public.review_workspace_restricted_capacity(p_org uuid,p_subscription uuid,p_request uuid,p_outcome text)
returns text language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype;
begin
  perform private.require_restricted_capacity_review();
  if p_outcome is null or p_outcome not in ('reviewed','declined') then
    raise exception 'Invalid inquiry review outcome' using errcode='22023'; end if;
  begin
    select * into s from public.subscriptions where id=p_subscription and organization_id=p_org
      and status in ('trialing','active','grace','suspended') for share nowait;
  exception when lock_not_available then return 'conflict';
  end;
  if not found then return 'not_pending'; end if;
  update private.workspace_restricted_capacity_requests set status=p_outcome,resolved_at=statement_timestamp(),resolved_by=(select auth.uid())
    where id=p_request and organization_id=p_org and subscription_id=s.id and package_version_id=s.package_version_id and status='pending';
  if not found then return 'not_pending'; end if;
  perform private.log_audit('platform',p_org,'restricted_capacity.inquiry_'||p_outcome,'workspace_restricted_capacity_requests',p_request,null,null);
  return p_outcome;
end;
$$;

revoke all on function private.require_workspace_restricted_request(uuid,boolean),private.restricted_capacity_request_projection(uuid,uuid,uuid),
  public.workspace_restricted_capacity_requests(uuid),public.platform_restricted_capacity_requests(uuid,uuid),
  public.request_workspace_restricted_capacity(uuid,uuid,uuid,text,integer),public.cancel_workspace_restricted_capacity(uuid,uuid),
  public.review_workspace_restricted_capacity(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_restricted_capacity_requests(uuid),public.platform_restricted_capacity_requests(uuid,uuid),
  public.request_workspace_restricted_capacity(uuid,uuid,uuid,text,integer),public.cancel_workspace_restricted_capacity(uuid,uuid),
  public.review_workspace_restricted_capacity(uuid,uuid,uuid,text) to authenticated;
