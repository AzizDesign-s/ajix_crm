-- Interest only; deliberately unreferenced by pricing, entitlements, or scheduling.
create table private.workspace_package_change_requests(
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  source_version uuid not null references public.package_versions(id),
  target_version uuid not null references public.package_versions(id),
  current_terms jsonb not null,
  offer_name text not null,
  offer_version integer not null,
  direction text not null check(direction in ('upgrade','downgrade')),
  status text not null default 'pending' check(status in ('pending','cancelled','reviewed','declined')),
  created_at timestamptz not null default statement_timestamp(),
  actor uuid not null,
  resolved_at timestamptz,
  resolved_by uuid,
  check(source_version<>target_version)
);
create unique index workspace_package_change_one_pending
  on private.workspace_package_change_requests(subscription_id) where status='pending';
create index workspace_package_change_history
  on private.workspace_package_change_requests(subscription_id,created_at desc,id);
alter table private.workspace_package_change_requests enable row level security;
revoke all on private.workspace_package_change_requests from public,anon,authenticated,service_role;

create function public.read_workspace_package_change(p_org uuid,p_subscription uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.subscriptions%rowtype;
begin
  if p_subscription is null then
    perform private.require_workspace_restricted_request(p_org,false);
    select * into s from public.subscriptions where organization_id=p_org and status in ('trialing','active','grace','suspended');
  else
    if coalesce((select auth.jwt())->>'aal','')<>'aal2'
      or not (private.has_platform_permission('organizations.read') and private.has_platform_permission('subscriptions.read'))
      then perform private.forbid(); end if;
    select * into s from public.subscriptions where organization_id=p_org and id=p_subscription;
  end if;
  if not found then return null; end if;
  return jsonb_build_object(
    'subscription',s.id,'source',s.package_version_id,
    'can_request',s.status in ('trialing','active','grace') and s.package_version_id is not null,
    'offers',case when p_subscription is not null or s.status not in ('trialing','active','grace') then '[]'::jsonb else coalesce((
      select jsonb_agg(to_jsonb(q) order by q.name,q.id) from (
        select v.id,p.name,v.version from public.packages p join public.package_versions v on v.id=p.current_version_id and v.package_id=p.id
        where p.is_available and p.tier in ('starter','professional','enterprise') and v.is_published
          and v.id<>s.package_version_id order by p.name,v.id limit 50
      ) q),'[]'::jsonb) end,
    'rows',coalesce((select jsonb_agg(to_jsonb(q) order by (q.status='pending') desc,q.created_at desc,q.id) from (
      select r.id,r.offer_name,r.offer_version,r.direction,r.status,r.created_at,
        (s.status in ('trialing','active','grace') and r.current_terms=private.restricted_capacity_contract(s)
          and exists(select 1 from public.packages p join public.package_versions v on v.id=p.current_version_id and v.package_id=p.id
            where v.id=r.target_version and p.is_available and p.tier in ('starter','professional','enterprise') and v.is_published)) as current_offer
      from private.workspace_package_change_requests r where r.organization_id=p_org and r.subscription_id=s.id
      order by (r.status='pending') desc,r.created_at desc,r.id limit 20
    ) q),'[]'::jsonb));
end;
$$;

create function public.update_workspace_package_change(
  p_org uuid,p_subscription uuid,p_intent text,p_source uuid default null,
  p_target uuid default null,p_direction text default null,p_request uuid default null
) returns text language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype; r private.workspace_package_change_requests%rowtype; v_name text; v_version integer; v_id uuid;
begin
  if p_intent in ('request','cancelled') then perform private.require_workspace_restricted_request(p_org,true);
  elsif p_intent in ('reviewed','declined') then perform private.require_restricted_capacity_review();
  else raise exception 'Unknown package inquiry action' using errcode='22023'; end if;
  begin
    select * into s from public.subscriptions where organization_id=p_org and id=p_subscription for share nowait;
  exception when lock_not_available then return 'conflict';
  end;
  if not found then return 'conflict'; end if;
  if p_intent='request' then
    if p_direction is null or p_direction not in ('upgrade','downgrade') or p_target is null or p_source is null or p_source=p_target
      then raise exception 'Invalid package inquiry' using errcode='22023'; end if;
    if s.status not in ('trialing','active','grace') or s.package_version_id is distinct from p_source then return 'conflict'; end if;
  else
    select * into r from private.workspace_package_change_requests where id=p_request and organization_id=p_org
      and subscription_id=s.id and status='pending' for update;
    if not found then return 'not_pending'; end if;
    if p_intent='reviewed' and (s.status not in ('trialing','active','grace') or r.current_terms is distinct from private.restricted_capacity_contract(s))
      then return 'conflict'; end if;
  end if;
  if p_intent in ('request','reviewed') then
    begin
      select p.name,v.version into v_name,v_version from public.packages p join public.package_versions v
        on v.id=p.current_version_id and v.package_id=p.id
        where v.id=case when p_intent='request' then p_target else r.target_version end
          and p.is_available and p.tier in ('starter','professional','enterprise') and v.is_published
        for share of p,v nowait;
    exception when lock_not_available then return 'conflict';
    end;
    if not found then return 'conflict'; end if;
  end if;
  if p_intent='request' then
    insert into private.workspace_package_change_requests(organization_id,subscription_id,source_version,target_version,current_terms,offer_name,offer_version,direction,actor)
      values(p_org,s.id,p_source,p_target,private.restricted_capacity_contract(s),v_name,v_version,p_direction,(select auth.uid()))
      on conflict(subscription_id) where status='pending' do nothing returning id into v_id;
    if not found then return 'duplicate'; end if;
    perform private.log_audit('organization',p_org,'package_change.inquiry_requested','workspace_package_change_requests',v_id,null,jsonb_build_object('target_version',p_target,'direction',p_direction));
    return 'requested';
  end if;
  update private.workspace_package_change_requests set status=p_intent,resolved_at=statement_timestamp(),resolved_by=(select auth.uid()) where id=r.id;
  perform private.log_audit(case when p_intent='cancelled' then 'organization' else 'platform' end,p_org,
    'package_change.inquiry_'||p_intent,'workspace_package_change_requests',r.id,null,null);
  return p_intent;
end;
$$;

revoke all on function public.read_workspace_package_change(uuid,uuid),public.update_workspace_package_change(uuid,uuid,text,uuid,uuid,text,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.read_workspace_package_change(uuid,uuid),public.update_workspace_package_change(uuid,uuid,text,uuid,uuid,text,uuid)
  to authenticated;
