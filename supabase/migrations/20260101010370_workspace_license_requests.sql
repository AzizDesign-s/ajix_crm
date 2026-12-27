-- Contract requests are manual review records only; no charge or seat mutation occurs here.
create table private.workspace_license_change_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  request_kind text not null check(request_kind in ('increase','reduce_at_renewal')),
  quantity int not null check(quantity between 1 and 100000),
  renewal_at timestamptz,
  status text not null default 'pending' check(status in ('pending','cancelled','reviewed','declined')),
  requested_by uuid not null,
  requested_at timestamptz not null default statement_timestamp(),
  resolved_by uuid,
  resolved_at timestamptz
);
create unique index workspace_one_pending_license_request on private.workspace_license_change_requests(organization_id)
where status='pending';
create index workspace_license_requests_recent on private.workspace_license_change_requests(organization_id,requested_at desc,id);
alter table private.workspace_license_change_requests enable row level security;
revoke all on private.workspace_license_change_requests from public,anon,authenticated,service_role;

create function private.workspace_license_change_requests_projection(p_org uuid,p_sub uuid default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by (r.status='pending') desc,r.requested_at desc,r.id),'[]'::jsonb)
  from (select id,request_kind,quantity,renewal_at,status,requested_at,resolved_at
        from private.workspace_license_change_requests
        where organization_id=p_org and (p_sub is null or subscription_id=p_sub)
        order by (status='pending') desc, requested_at desc,id limit 20) r
$$;
revoke all on function private.workspace_license_change_requests_projection(uuid,uuid) from public,anon,authenticated,service_role;

create function public.organization_license_change_requests(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not private.crm_allowed(p_org,'settings','settings.manage',false) then perform private.forbid(); end if;
 return private.workspace_license_change_requests_projection(p_org);
end;
$$;

create function public.platform_subscription_license_change_requests(p_subscription uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare org uuid;
begin
 if not (private.has_platform_permission('organizations.read') and private.has_platform_permission('subscriptions.read'))
 then perform private.forbid(); end if;
 select organization_id into org from public.subscriptions where id=p_subscription;
 if not found then return null; end if;
 return private.workspace_license_change_requests_projection(org,p_subscription);
end;
$$;

create function public.request_organization_license_change(p_org uuid,p_kind text,p_quantity int) returns text
language plpgsql security definer set search_path='' as $$
declare sub public.subscriptions%rowtype; request_id uuid;
begin
 if not private.crm_allowed(p_org,'settings','settings.manage',true) or (select auth.uid()) is null then perform private.forbid(); end if;
 if p_kind is null or p_kind not in ('increase','reduce_at_renewal') or p_quantity is null or p_quantity not between 1 and 100000
 then raise exception 'Invalid Full seat request.' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 begin
   select * into sub from public.subscriptions where organization_id=p_org and status in ('trialing','active','grace') for share nowait;
 exception when lock_not_available then return 'unavailable';
 end;
 if not found or (p_kind='reduce_at_renewal' and (sub.current_period_end is null or sub.current_period_end<=statement_timestamp()))
 then return 'unavailable'; end if;

 insert into private.workspace_license_change_requests(organization_id,subscription_id,request_kind,quantity,renewal_at,requested_by)
 values(p_org,sub.id,p_kind,p_quantity,case when p_kind='reduce_at_renewal' then sub.current_period_end end,(select auth.uid()))
 on conflict (organization_id) where status='pending' do nothing returning id into request_id;
 if not found then return 'duplicate'; end if;
 perform private.log_audit('organization',p_org,'license_change.requested','workspace_license_change_requests',request_id,null,
   jsonb_build_object('request_kind',p_kind,'quantity',p_quantity));
 return 'requested';
end;
$$;

create function public.cancel_organization_license_change(p_org uuid,p_request uuid) returns text
language plpgsql security definer set search_path='' as $$
begin
 if not private.crm_allowed(p_org,'settings','settings.manage',true) or (select auth.uid()) is null then perform private.forbid(); end if;
 update private.workspace_license_change_requests
 set status='cancelled',resolved_at=statement_timestamp(),resolved_by=(select auth.uid())
 where id=p_request and organization_id=p_org and status='pending';
 if not found then return 'not_pending'; end if;
 perform private.log_audit('organization',p_org,'license_change.cancelled','workspace_license_change_requests',p_request,null,null);
 return 'cancelled';
end;
$$;

create function public.review_platform_license_change(p_subscription uuid,p_request uuid,p_outcome text) returns text
language plpgsql security definer set search_path='' as $$
declare org uuid;
begin
 if not (private.has_platform_permission('organizations.read') and private.has_platform_permission('subscriptions.read')
 and private.has_platform_permission('subscriptions.manage')) or coalesce((select auth.jwt())->>'aal','')<>'aal2'
 or (select auth.uid()) is null then perform private.forbid(); end if;
 if p_outcome is null or p_outcome not in ('reviewed','declined') then raise exception 'Invalid review outcome.' using errcode='22023'; end if;
 update private.workspace_license_change_requests
 set status=p_outcome,resolved_at=statement_timestamp(),resolved_by=(select auth.uid())
 where id=p_request and subscription_id=p_subscription and status='pending'
 returning organization_id into org;
 if not found then return 'not_pending'; end if;
 perform private.log_audit('platform',org,'license_change.'||p_outcome,'workspace_license_change_requests',p_request,null,null);
 return p_outcome;
end;
$$;
revoke all on function public.organization_license_change_requests(uuid),public.platform_subscription_license_change_requests(uuid),
 public.request_organization_license_change(uuid,text,int), public.cancel_organization_license_change(uuid,uuid),
 public.review_platform_license_change(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.organization_license_change_requests(uuid),public.platform_subscription_license_change_requests(uuid),
 public.request_organization_license_change(uuid,text,int), public.cancel_organization_license_change(uuid,uuid),
 public.review_platform_license_change(uuid,uuid,text) to authenticated;
