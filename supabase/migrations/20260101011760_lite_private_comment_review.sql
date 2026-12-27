-- Capability-specific, auditable opt-in for an existing reviewed Lite assignment.
-- Does not switch on runtime, approve capacity, create a license, or grant a seat.
alter table private.workspace_lite_assignment_grants
  add column private_comment_revision integer not null default 0 check(private_comment_revision>=0);
create table private.workspace_lite_comment_reviews (
  membership_id uuid primary key references private.workspace_lite_assignment_grants(membership_id) on delete cascade,
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  package_version_id uuid not null references public.package_versions(id),
  approved_at timestamptz not null,
  assigned_at timestamptz not null,
  assignment_granted_at timestamptz not null,
  contract jsonb not null,
  capability_version integer not null check(capability_version=1),
  reviewed_by uuid not null,
  reviewed_at timestamptz not null default clock_timestamp()
);
alter table private.workspace_lite_comment_reviews enable row level security;
revoke all on private.workspace_lite_comment_reviews from public,anon,authenticated,service_role;

create function private.lite_private_comment_review_eligibility(p_org uuid,p_subscription uuid,p_member uuid)
returns text language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from private.restricted_license_runtime where singleton and enabled) then return 'runtime_off'; end if;
 if not private.restricted_assignment_current(p_member,p_subscription,'lite') or not exists(
   select 1 from public.subscriptions s where s.id=p_subscription and s.organization_id=p_org
     and (s.status='active' or
       (s.status='trialing' and (s.trial_ends_at is null or s.trial_ends_at>statement_timestamp())) or
       (s.status='grace' and (s.grace_ends_at is null or s.grace_ends_at>statement_timestamp())))
 ) then return 'terms_not_current'; end if;
 if not private.module_enabled(p_org,'activities') or not exists(
   select 1 from public.organization_memberships m join private.workspace_lite_assignment_grants g on g.membership_id=m.id
   where m.id=p_member and m.organization_id=p_org and g.can_update_status and
     exists(select 1 from public.role_permissions p where p.organization_id=p_org and p.role_id=m.role_id and p.permission_key='activities.read' and p.scope='own')
     and exists(select 1 from public.role_permissions p where p.organization_id=p_org and p.role_id=m.role_id and p.permission_key='activities.update' and p.scope='own')
 ) then return 'work_not_granted'; end if;
 return 'eligible';
end;
$$;

create or replace function private.require_lite_private_task_comments(p_org uuid,p_write boolean)
returns void language plpgsql stable security definer set search_path='' as $$
begin
 perform private.require_workspace_lite_tasks(p_org,p_write);
 if not exists (
   select 1 from public.organization_memberships m
   join private.workspace_lite_assignment_grants g on g.membership_id=m.id and g.can_use_private_comments
   join private.restricted_member_licenses a on a.membership_id=m.id and a.license_key='lite'
   join private.workspace_lite_comment_reviews e on e.membership_id=m.id and e.capability_version=1
     and e.subscription_id=a.subscription_id and e.package_version_id=a.package_version_id
     and e.approved_at=a.approved_at and e.assigned_at=a.assigned_at and e.assignment_granted_at=g.granted_at
   join public.subscriptions s on s.id=a.subscription_id and s.organization_id=p_org
     and e.contract=private.restricted_capacity_contract(s)
   where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='lite'
     and private.lite_private_comment_review_eligibility(p_org,s.id,m.id)='eligible'
 ) then perform private.forbid(); end if;
end;
$$;

create function public.preview_lite_private_comment_review(p_org uuid,p_subscription uuid,p_member uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform private.require_restricted_capacity_review();
 select jsonb_build_object(
   'state',private.lite_private_comment_review_eligibility(p_org,p_subscription,m.id),
   'configured',g.can_use_private_comments,'revision',g.private_comment_revision,
   'granted_at',g.granted_at,'assigned_at',a.assigned_at,'approval',a.approved_at,'version',a.package_version_id,
   'reviewed_at',e.reviewed_at
 ) into result
 from public.organization_memberships m
 join public.organizations o on o.id=p_org
 join public.organization_roles r on r.organization_id=p_org and r.id=m.role_id
 join private.workspace_lite_assignment_grants g on g.membership_id=m.id
 join private.restricted_member_licenses a on a.membership_id=m.id and a.subscription_id=p_subscription and a.license_key='lite'
 join public.subscriptions s on s.id=a.subscription_id and s.organization_id=p_org
 left join private.workspace_lite_comment_reviews e on e.membership_id=m.id
 where m.id=p_member and m.organization_id=p_org and m.status='active' and m.license_key='lite'
   and not r.is_superuser and r.rank<100 and m.user_id is distinct from o.owner_user_id
   and m.user_id is distinct from (select auth.uid());
 return result;
end;
$$;

create function public.set_lite_private_comment_review(
 p_org uuid,p_subscription uuid,p_member uuid,p_version uuid,p_approval timestamptz,
 p_assigned_at timestamptz,p_granted_at timestamptz,p_expected_revision int,p_enable boolean,p_confirm boolean
) returns text language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype; m public.organization_memberships%rowtype;
 a private.restricted_member_licenses%rowtype; g private.workspace_lite_assignment_grants%rowtype; v_state text;
begin
 perform private.require_restricted_capacity_review();
 if p_confirm is distinct from true or p_enable is null or p_expected_revision is null or p_expected_revision<0
   or p_version is null or p_approval is null or p_assigned_at is null or p_granted_at is null
 then raise exception 'Confirm the reviewed capability change' using errcode='22023'; end if;
 if not exists(select 1 from public.subscriptions where id=p_subscription and organization_id=p_org) then return 'unavailable'; end if;
 perform private.advance_organization_seat_generation(p_org);
 begin
   select * into s from public.subscriptions where id=p_subscription and organization_id=p_org for share nowait;
   if not found then return 'unavailable'; end if;
   select * into m from public.organization_memberships where id=p_member and organization_id=p_org for share nowait;
   if not found or m.status<>'active' or m.license_key<>'lite' then return 'unavailable'; end if;
   if m.user_id=(select auth.uid()) or exists(select 1 from public.organizations o where o.id=p_org and o.owner_user_id=m.user_id)
     or not exists(select 1 from public.organization_roles r where r.id=m.role_id and r.organization_id=p_org and not r.is_superuser and r.rank<100)
   then return 'unavailable'; end if;
   select * into a from private.restricted_member_licenses where membership_id=m.id and license_key='lite'
     and subscription_id=s.id for share nowait;
   if not found then return 'unavailable'; end if;
   select * into g from private.workspace_lite_assignment_grants where membership_id=m.id for update nowait;
   if not found then return 'unavailable'; end if;
   if a.package_version_id is distinct from p_version or a.approved_at is distinct from p_approval
     or a.assigned_at is distinct from p_assigned_at or g.granted_at is distinct from p_granted_at
     or g.private_comment_revision is distinct from p_expected_revision then return 'conflict'; end if;
   if p_enable then
     perform 1 from private.restricted_license_runtime where singleton and enabled for share nowait;
     if not found then return 'runtime_off'; end if;
   end if;
 exception when lock_not_available then return 'conflict';
 end;
 perform private.require_restricted_capacity_review();
 if p_enable then
   v_state:=private.lite_private_comment_review_eligibility(p_org,p_subscription,p_member);
   if v_state<>'eligible' then return v_state; end if;
   if g.can_use_private_comments and exists (
      select 1 from private.workspace_lite_comment_reviews e
      where e.membership_id=m.id and e.subscription_id=s.id and e.package_version_id=a.package_version_id
        and e.approved_at=a.approved_at and e.assigned_at=a.assigned_at and e.assignment_granted_at=g.granted_at
        and e.contract=private.restricted_capacity_contract(s) and e.capability_version=1
   ) then return 'unchanged'; end if;
   insert into private.workspace_lite_comment_reviews(membership_id,subscription_id,package_version_id,approved_at,
     assigned_at,assignment_granted_at,contract,capability_version,reviewed_by)
   values(m.id,s.id,a.package_version_id,a.approved_at,a.assigned_at,g.granted_at,
     private.restricted_capacity_contract(s),1,(select auth.uid()))
   on conflict(membership_id) do update set subscription_id=excluded.subscription_id,package_version_id=excluded.package_version_id,
     approved_at=excluded.approved_at,assigned_at=excluded.assigned_at,assignment_granted_at=excluded.assignment_granted_at,
     contract=excluded.contract,capability_version=1,reviewed_by=excluded.reviewed_by,reviewed_at=clock_timestamp();
 else
   if not g.can_use_private_comments then return 'unchanged'; end if;
   delete from private.workspace_lite_comment_reviews where membership_id=m.id;
 end if;
 update private.workspace_lite_assignment_grants set can_use_private_comments=p_enable,
   private_comment_revision=private_comment_revision+1 where membership_id=m.id;
 perform private.log_audit('platform',p_org,'subscription.lite_private_comment_review_changed','organization_memberships',m.id,
   'Lite private-comment capability review changed',
   jsonb_build_object('enabled',p_enable,'subscription_id',s.id,'package_version_id',a.package_version_id,'approved_at',a.approved_at,'capability_version',1));
 return case when p_enable then 'enabled' else 'revoked' end;
end;
$$;
revoke all on function private.lite_private_comment_review_eligibility(uuid,uuid,uuid),
  public.preview_lite_private_comment_review(uuid,uuid,uuid),
  public.set_lite_private_comment_review(uuid,uuid,uuid,uuid,timestamptz,timestamptz,timestamptz,int,boolean,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.preview_lite_private_comment_review(uuid,uuid,uuid),
  public.set_lite_private_comment_review(uuid,uuid,uuid,uuid,timestamptz,timestamptz,timestamptz,int,boolean,boolean)
  to authenticated;
