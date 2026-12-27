-- The organization adapter cannot activate or change approved commercial terms.
alter table private.restricted_license_invites
  add column issuer_scope text not null default 'platform' check(issuer_scope in ('platform','workspace')),
  add column issuer_membership uuid,
  add column issuer_role uuid,
  add column issuer_factor uuid,
  add constraint restricted_invite_workspace_issuer_proof check(
    (issuer_scope='platform' and issuer_membership is null and issuer_role is null and issuer_factor is null)
    or (issuer_scope='workspace' and issuer_membership is not null and issuer_role is not null and issuer_factor is not null));

create index restricted_live_invite_email on private.restricted_license_invites(organization_id,email) where status='pending';

create function private.current_restricted_invitation_subscription(p_org uuid)
returns uuid language sql stable security definer set search_path='' as $$
  select s.id from public.subscriptions s join public.organizations o on o.id=s.organization_id and o.status='active'
  where s.organization_id=p_org
    and ((s.status='active' and (s.billing_cycle='custom' or s.current_period_end is null or s.current_period_end>statement_timestamp()))
      or (s.status='trialing' and (s.trial_ends_at is null or s.trial_ends_at>statement_timestamp()))
      or (s.status='grace' and (s.grace_ends_at is null or s.grace_ends_at>statement_timestamp())))
  order by s.created_at desc,s.id limit 1;
$$;
revoke all on function private.current_restricted_invitation_subscription(uuid) from public,anon,authenticated,service_role;

create function private.workspace_restricted_inviter_proof(p_org uuid,p_lock boolean)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); v_member_id uuid; v_role_id uuid; v_factor_id uuid;
begin
  if actor is null or coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or private.crm_allowed(p_org,'team','team.manage',true) is not true
    or private.crm_allowed(p_org,'team','team.read',false) is not true
    or private.permission_scope(p_org,'team.manage') is distinct from 'all'::public.record_scope
    or private.current_restricted_invitation_subscription(p_org) is null
    or to_regclass('auth.mfa_factors') is null then perform private.forbid(); end if;
  select m.id,m.role_id into v_member_id,v_role_id from public.organization_memberships m
    join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full' and r.is_superuser;
  if not found then perform private.forbid(); end if;
  select id into v_factor_id from auth.mfa_factors where user_id=actor and status='verified' order by id limit 1;
  if not found then perform private.forbid(); end if;
  if p_lock then
    perform 1 from public.organization_memberships m join public.organization_roles r
      on r.id=m.role_id and r.organization_id=m.organization_id
      where m.id=v_member_id and m.organization_id=p_org and m.user_id=actor and m.role_id=v_role_id
        and m.status='active' and m.license_key='full' and r.is_superuser for share of m,r nowait;
    if not found then perform private.forbid(); end if;
    perform 1 from auth.mfa_factors f where f.id=v_factor_id and f.user_id=actor and f.status='verified' for share nowait;
    if not found then perform private.forbid(); end if;
    if private.crm_allowed(p_org,'team','team.manage',true) is not true
      or private.permission_scope(p_org,'team.manage') is distinct from 'all'::public.record_scope
      then perform private.forbid(); end if;
  end if;
  return jsonb_build_object('membership',v_member_id,'role',v_role_id,'factor',v_factor_id);
end;
$$;
revoke all on function private.workspace_restricted_inviter_proof(uuid,boolean) from public,anon,authenticated,service_role;

-- Explicit issuer identity, never recipient JWT impersonation.
create function private.workspace_restricted_issuer_current(i private.restricted_license_invites)
returns boolean language plpgsql stable security definer set search_path='' as $$
begin
  if i.issuer_scope='platform' then return true; end if;
  if to_regclass('auth.mfa_factors') is null then return false; end if;
  return private.current_restricted_invitation_subscription(i.organization_id)=i.subscription_id
    and private.module_enabled(i.organization_id,'team') is true
    and exists(select 1 from public.organization_memberships m join public.organization_roles r
      on r.organization_id=m.organization_id and r.id=m.role_id where m.id=i.issuer_membership
        and m.organization_id=i.organization_id and m.user_id=i.created_by and m.role_id=i.issuer_role
        and m.status='active' and m.license_key='full' and r.is_superuser)
    and exists(select 1 from auth.mfa_factors f where f.id=i.issuer_factor and f.user_id=i.created_by and f.status='verified');
end;
$$;
revoke all on function private.workspace_restricted_issuer_current(private.restricted_license_invites) from public,anon,authenticated,service_role;

create function private.lock_workspace_restricted_issuer(i private.restricted_license_invites)
returns boolean language plpgsql volatile security definer set search_path='' as $$
begin
  if i.issuer_scope='platform' then return true; end if;
  if private.workspace_restricted_issuer_current(i) is not true then return false; end if;
  perform 1 from public.organization_memberships m join public.organization_roles r
    on r.organization_id=m.organization_id and r.id=m.role_id where m.id=i.issuer_membership
      and m.organization_id=i.organization_id and m.user_id=i.created_by and m.role_id=i.issuer_role
      and m.status='active' and m.license_key='full' and r.is_superuser for share of m,r nowait;
  if not found then return false; end if;
  perform 1 from auth.mfa_factors f where f.id=i.issuer_factor and f.user_id=i.created_by and f.status='verified' for share nowait;
  if not found then return false; end if;
  return private.workspace_restricted_issuer_current(i) is true;
end;
$$;
revoke all on function private.lock_workspace_restricted_issuer(private.restricted_license_invites) from public,anon,authenticated,service_role;

-- Current link validity is shared by capacity, metadata and opposite-class collisions.
create function private.restricted_invitation_current(i private.restricted_license_invites)
returns boolean language plpgsql stable security definer set search_path='' as $$
begin
  return i.status='pending' and i.expires_at>clock_timestamp()
    and coalesce(private.current_restricted_invitation_subscription(i.organization_id)=i.subscription_id,false)
    and private.workspace_restricted_issuer_current(i) is true
    and exists(select 1 from private.restricted_license_runtime where singleton and enabled)
    and not exists(select 1 from public.organization_memberships m where m.organization_id=i.organization_id and m.user_id=i.recipient)
    and not exists(select 1 from public.platform_users where user_id=i.recipient and status='active')
    and exists(select 1 from auth.users u where u.id=i.recipient and lower(u.email)=i.email and u.email_confirmed_at is not null
      and (select count(*) from auth.users candidate where lower(candidate.email)=i.email)=1)
    and exists(select 1 from public.organization_roles r where r.organization_id=i.organization_id and r.id=i.role_id and not r.is_superuser and r.rank<100
      and (i.license_key='billing' or (private.module_enabled(i.organization_id,'activities')
        and exists(select 1 from public.role_permissions rp where rp.organization_id=i.organization_id and rp.role_id=r.id and rp.permission_key='activities.read')
        and (not i.can_update_status or exists(select 1 from public.role_permissions rp
          where rp.organization_id=i.organization_id and rp.role_id=r.id and rp.permission_key='activities.update')))))
    and exists(select 1 from public.subscriptions s
      join private.subscription_restricted_capacity_approvals a on a.subscription_id=s.id and a.package_version_id=s.package_version_id
      join private.subscription_restricted_capacity c on c.subscription_id=a.subscription_id and c.package_version_id=a.package_version_id and c.license_key=a.license_key
      join private.restricted_license_launch_review l on l.subscription_id=a.subscription_id and l.package_version_id=a.package_version_id and l.license_key=a.license_key
      where s.id=i.subscription_id and s.organization_id=i.organization_id and s.package_version_id=i.package_version_id
        and a.license_key=i.license_key and a.is_current and a.approved_at=i.approved_at
        and a.contract=private.restricted_capacity_contract(s) and a.quantity=c.quantity
        and l.armed and l.approved_at=a.approved_at and l.approved_quantity=a.quantity and l.contract=a.contract);
end;
$$;
revoke all on function private.restricted_invitation_current(private.restricted_license_invites) from public,anon,authenticated,service_role;

create or replace function private.count_restricted_invite_reservations(
  p_org uuid,p_subscription uuid,p_version uuid,p_license text,p_approval timestamptz,p_exclude uuid default null
) returns bigint language sql stable security definer set search_path='' as $$
  select count(*) from private.restricted_license_invites i
  where i.organization_id=p_org and i.subscription_id=p_subscription and i.package_version_id=p_version
    and i.license_key=p_license and i.approved_at=p_approval and i.id is distinct from p_exclude
    and private.restricted_invitation_current(i);
$$;


create or replace function private.lock_restricted_invite_pool(
  p_org uuid,p_sub uuid,p_version uuid,p_role uuid,p_license text,p_approval timestamptz,p_allow_status_update boolean
) returns text language plpgsql volatile security definer set search_path='' as $$
declare s public.subscriptions%rowtype; r public.organization_roles%rowtype;
begin
  begin
    perform 1 from public.organizations where id=p_org and status='active' for share nowait;
    if not found then return 'unavailable'; end if;
    select * into s from public.subscriptions where id=p_sub and organization_id=p_org and package_version_id=p_version for share nowait;
    if not found or private.current_restricted_invitation_subscription(p_org) is distinct from p_sub or (s.status='active'
      or (s.status='trialing' and (s.trial_ends_at is null or s.trial_ends_at>statement_timestamp()))
      or (s.status='grace' and (s.grace_ends_at is null or s.grace_ends_at>statement_timestamp()))) is not true
      then return 'unavailable'; end if;
    select * into r from public.organization_roles where id=p_role and organization_id=p_org for share nowait;
    if not found or r.is_superuser or r.rank>=100 then return 'invalid_role'; end if;
    perform 1 from private.restricted_license_runtime where singleton and enabled for share nowait;
    if not found then return 'launch_disabled'; end if;
  exception when lock_not_available then return 'conflict';
  end;
  if p_license='lite' and (not private.module_enabled(p_org,'activities')
    or not exists(select 1 from public.role_permissions where role_id=r.id and organization_id=p_org and permission_key='activities.read')
    or (p_allow_status_update and not exists(select 1 from public.role_permissions
      where role_id=r.id and organization_id=p_org and permission_key='activities.update')))
    then return 'missing_permission'; end if;
  if not exists(
    select 1 from private.subscription_restricted_capacity_approvals a
    join private.subscription_restricted_capacity p using(subscription_id,package_version_id,license_key)
    join private.restricted_license_launch_review l using(subscription_id,package_version_id,license_key)
    where a.subscription_id=s.id and a.package_version_id=p_version and a.license_key=p_license
      and a.is_current and a.approved_at=p_approval and a.contract=private.restricted_capacity_contract(s)
      and a.quantity=p.quantity and l.armed and l.approved_at=a.approved_at and l.approved_quantity=a.quantity and l.contract=a.contract
  ) then return 'not_approved'; end if;
  return 'ready';
end;
$$;

create function private.issue_restricted_license_link_core(
  p_org uuid,p_subscription uuid,p_version uuid,p_role uuid,p_license text,p_approval timestamptz,
  p_email text,p_allow_status_update boolean,p_confirm boolean,p_scope text,p_member uuid,p_actor_role uuid,p_factor uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_email text:=lower(btrim(p_email)); v_recipient uuid; v_token text; v_id uuid; v_exp timestamptz; v_result text; v_limit integer;
begin

  if p_confirm is not true or p_license is null or p_license not in ('lite','billing') or p_approval is null
    or p_allow_status_update is null or (p_allow_status_update and p_license<>'lite')
    or char_length(v_email) not between 3 and 254 or v_email is null or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$'
    then return jsonb_build_object('status','invalid'); end if;
  if not exists(select 1 from public.subscriptions where id=p_subscription and organization_id=p_org)
    then return jsonb_build_object('status','unavailable'); end if;
  perform private.advance_organization_seat_generation(p_org);
  v_result:=private.lock_restricted_invite_pool(p_org,p_subscription,p_version,p_role,p_license,p_approval,p_allow_status_update);
  if v_result<>'ready' then return jsonb_build_object('status',v_result); end if;
  begin
    select u.id into v_recipient from auth.users u where lower(u.email)=v_email and u.email_confirmed_at is not null
      and (select count(*) from auth.users u2 where lower(u2.email)=v_email)=1 for share nowait;
  exception when lock_not_available then return jsonb_build_object('status','conflict');
  end;
  if not found or v_recipient=(select auth.uid())
    or exists(select 1 from public.platform_users where user_id=v_recipient and status='active')
    then return jsonb_build_object('status','unavailable'); end if;
  if exists(select 1 from public.organization_memberships where organization_id=p_org and user_id=v_recipient)
    or exists(select 1 from public.invitations where organization_id=p_org and lower(email::text)=v_email
      and status='pending' and expires_at>clock_timestamp())
    then return jsonb_build_object('status','existing_access_or_invite'); end if;
  update private.restricted_license_invites l set status='revoked',resolved_at=statement_timestamp()
    where organization_id=p_org and recipient=v_recipient and status='pending'
      and (expires_at<=clock_timestamp() or subscription_id<>p_subscription or package_version_id<>p_version
        or (license_key=p_license and approved_at<>p_approval) or private.restricted_invitation_current(l) is not true);
  if exists(select 1 from private.restricted_license_invites where organization_id=p_org and recipient=v_recipient and status='pending')
    then return jsonb_build_object('status','existing_access_or_invite'); end if;
  select quantity into v_limit from private.subscription_restricted_capacity_approvals
    where subscription_id=p_subscription and package_version_id=p_version and license_key=p_license;
  if (select count(*) from public.organization_memberships where organization_id=p_org and license_key=p_license and status='active')
    +private.count_restricted_invite_reservations(p_org,p_subscription,p_version,p_license,p_approval)>=v_limit
    then return jsonb_build_object('status','over_capacity'); end if;
  v_token:='rl_'||private.random_token(32);
  insert into private.restricted_license_invites(organization_id,subscription_id,package_version_id,role_id,license_key,approved_at,
    recipient,email,token_hash,can_update_status,created_by,issuer_scope,issuer_membership,issuer_role,issuer_factor)
    values(p_org,p_subscription,p_version,p_role,p_license,p_approval,v_recipient,v_email,private.sha256_hex(v_token),
      p_allow_status_update,(select auth.uid()),p_scope,p_member,p_actor_role,p_factor) returning id,expires_at into v_id,v_exp;
  perform private.log_audit(case when p_scope='workspace' then 'organization' else 'platform' end,p_org,'restricted_invitation.link_issued','restricted_license_invites',v_id,null,
    jsonb_build_object('license_key',p_license,'version',p_version,'expires_at',v_exp));
  return jsonb_build_object('status','issued','invite_id',v_id,'token',v_token,'expires_at',v_exp);
end;
$$;

create function private.preview_restricted_invitation_core(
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
  if not found or private.current_restricted_invitation_subscription(p_org) is distinct from p_subscription then return jsonb_build_object('status','unavailable','reservation_enabled',false); end if;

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

create function private.preview_restricted_link_issue_core(p_org uuid,p_subscription uuid,p_version uuid,p_role uuid,p_license text,p_allow_status_update boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.subscriptions%rowtype; estimate jsonb; v_approval timestamptz; v_limit integer; v_reserved bigint; v_active bigint;
begin

  select * into s from public.subscriptions where id=p_subscription and organization_id=p_org and package_version_id=p_version;
  if not found then return jsonb_build_object('status','conflict'); end if;
  estimate:=private.preview_restricted_invitation_core(p_org,p_subscription,p_role,p_license,p_allow_status_update);
  if estimate->>'status' not in ('requires_invitation_lifecycle','over_capacity') then
    return jsonb_build_object('status',estimate->>'status'); end if;
  select a.approved_at,a.quantity into v_approval,v_limit
    from private.subscription_restricted_capacity_approvals a
    join private.subscription_restricted_capacity p using(subscription_id,package_version_id,license_key)
    join private.restricted_license_launch_review l using(subscription_id,package_version_id,license_key)
    where a.subscription_id=s.id and a.package_version_id=s.package_version_id and a.license_key=p_license
      and a.is_current and a.quantity=p.quantity and a.contract=private.restricted_capacity_contract(s)
      and l.armed and l.approved_at=a.approved_at and l.approved_quantity=a.quantity and l.contract=a.contract;
  if not found then return jsonb_build_object('status','not_approved'); end if;
  v_reserved:=private.count_restricted_invite_reservations(p_org,s.id,s.package_version_id,p_license,v_approval);
  v_active:=(estimate->>'active_members')::bigint;
  return jsonb_build_object('status',case when v_active+v_reserved>=v_limit then 'over_capacity' else 'ready' end,
    'approval',v_approval,'capacity',v_limit,'active',v_active,'reserved',v_reserved);
end;
$$;

create function private.restricted_link_management_core(p_org uuid,p_subscription uuid,p_scope text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.subscriptions%rowtype;
begin

  select * into s from public.subscriptions where id=p_subscription and organization_id=p_org
    and status in ('active','trialing','grace','suspended');
  if not found then return null; end if;
  return jsonb_build_object('version',s.package_version_id,
    'roles',coalesce((select jsonb_agg(to_jsonb(r) order by lower(r.name),r.id)
      from (select id,name from public.organization_roles where organization_id=p_org
        and not is_superuser and rank<100 order by lower(name),id limit 100) r),'[]'::jsonb),
    'links',coalesce((select jsonb_agg(to_jsonb(i) order by (i.state='pending') desc,i.created_at desc,i.id)
      from (select l.id,l.license_key,r.name as role_name,left(split_part(l.email,'@',1),1)||'***@***' as recipient_hint,
          l.created_at,l.expires_at,case when l.status<>'pending' then l.status
            when l.expires_at<=statement_timestamp() then 'expired'
            when private.restricted_invitation_current(l) is not true then 'stale' else 'pending' end as state
          from private.restricted_license_invites l join public.organization_roles r on r.organization_id=l.organization_id and r.id=l.role_id
          where l.organization_id=p_org and l.subscription_id=s.id and (p_scope='platform' or l.issuer_scope='workspace')
          order by (l.status='pending' and l.expires_at>statement_timestamp()) desc,l.created_at desc,l.id limit 40) i),'[]'::jsonb));
end;
$$;


create or replace function public.issue_restricted_license_link(
  p_org uuid,p_subscription uuid,p_version uuid,p_role uuid,p_license text,p_approval timestamptz,
  p_email text,p_allow_status_update boolean,p_confirm boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform private.require_restricted_capacity_review();
  return private.issue_restricted_license_link_core(p_org,p_subscription,p_version,p_role,p_license,p_approval,
    p_email,p_allow_status_update,p_confirm,'platform',null,null,null);
end;
$$;

create function public.workspace_issue_restricted_license_link(
  p_org uuid,p_subscription uuid,p_version uuid,p_role uuid,p_license text,p_approval timestamptz,
  p_email text,p_allow_status_update boolean,p_confirm boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare proof jsonb; actor uuid:=(select auth.uid());
begin
  perform private.workspace_restricted_inviter_proof(p_org,false);
  perform private.advance_organization_seat_generation(p_org);
  proof:=private.workspace_restricted_inviter_proof(p_org,true);
  if p_subscription is distinct from private.current_restricted_invitation_subscription(p_org) then
    return jsonb_build_object('status','unavailable'); end if;
  if p_confirm is not true then return jsonb_build_object('status','invalid'); end if;
  -- Bound exact-address attempts without logging recipient identifiers.
  if (select count(*) from public.audit_logs l where l.organization_id=p_org
      and l.actor_id=actor and l.action='workspace.restricted_invitation.attempt'
      and l.created_at>statement_timestamp()-interval '1 hour')>=20
    then return jsonb_build_object('status','unavailable'); end if;
  perform private.log_audit('organization',p_org,'workspace.restricted_invitation.attempt','restricted_license_invites',null,null,null);
  return private.issue_restricted_license_link_core(p_org,p_subscription,p_version,p_role,p_license,p_approval,
    p_email,p_allow_status_update,p_confirm,'workspace',(proof->>'membership')::uuid,(proof->>'role')::uuid,(proof->>'factor')::uuid);
exception when lock_not_available or deadlock_detected then return jsonb_build_object('status','conflict');
end;
$$;
create function public.workspace_revoke_restricted_license_link(p_org uuid,p_invite uuid)
returns text language plpgsql security definer set search_path='' as $$
begin
  perform private.workspace_restricted_inviter_proof(p_org,false);
  perform private.advance_organization_seat_generation(p_org);
  perform private.workspace_restricted_inviter_proof(p_org,true);
  update private.restricted_license_invites set status='revoked',resolved_at=statement_timestamp()
    where id=p_invite and organization_id=p_org and issuer_scope='workspace' and status='pending';
  if not found then return 'unavailable'; end if;
  perform private.log_audit('organization',p_org,'restricted_invitation.link_revoked','restricted_license_invites',p_invite,null,null);
  return 'revoked';
exception when lock_not_available or deadlock_detected then return 'conflict';
end;
$$;
create or replace function public.preview_restricted_invitation(
  p_org uuid,p_subscription uuid,p_role uuid,p_license text,p_allow_status_update boolean default false
) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_restricted_capacity_review();
  return private.preview_restricted_invitation_core(p_org,p_subscription,p_role,p_license,p_allow_status_update);
end;
$$;
create or replace function public.preview_restricted_link_issue(
  p_org uuid,p_subscription uuid,p_version uuid,p_role uuid,p_license text,p_allow_status_update boolean
) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_restricted_capacity_review();
  return private.preview_restricted_link_issue_core(p_org,p_subscription,p_version,p_role,p_license,p_allow_status_update);
end;
$$;
create function public.workspace_preview_restricted_link_issue(
  p_org uuid,p_subscription uuid,p_version uuid,p_role uuid,p_license text,p_allow_status_update boolean
) returns jsonb language plpgsql volatile security definer set search_path='' as $$
begin
  perform private.workspace_restricted_inviter_proof(p_org,false);
  if p_subscription is distinct from private.current_restricted_invitation_subscription(p_org) then
    return jsonb_build_object('status','unavailable'); end if;
  return private.preview_restricted_link_issue_core(p_org,p_subscription,p_version,p_role,p_license,p_allow_status_update);
end;
$$;
create or replace function public.restricted_link_management_metadata(p_org uuid,p_subscription uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_restricted_capacity_review();
  return private.restricted_link_management_core(p_org,p_subscription,'platform');
end;
$$;
create function public.workspace_restricted_link_management_metadata(p_org uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare sub uuid; view_data jsonb;
begin
  perform private.workspace_restricted_inviter_proof(p_org,false);
  sub:=private.current_restricted_invitation_subscription(p_org);
  if sub is null then return null; end if;
  view_data:=private.restricted_link_management_core(p_org,sub,'workspace');
  return view_data||jsonb_build_object('subscription',sub,
    'runtimeEnabled',exists(select 1 from private.restricted_license_runtime where singleton and enabled));
end;
$$;
revoke all on function private.issue_restricted_license_link_core(uuid,uuid,uuid,uuid,text,timestamptz,text,boolean,boolean,text,uuid,uuid,uuid),
  private.preview_restricted_invitation_core(uuid,uuid,uuid,text,boolean),
  private.preview_restricted_link_issue_core(uuid,uuid,uuid,uuid,text,boolean),
  private.restricted_link_management_core(uuid,uuid,text),
  public.workspace_issue_restricted_license_link(uuid,uuid,uuid,uuid,text,timestamptz,text,boolean,boolean),
  public.workspace_preview_restricted_link_issue(uuid,uuid,uuid,uuid,text,boolean),
  public.workspace_revoke_restricted_license_link(uuid,uuid),
  public.workspace_restricted_link_management_metadata(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_issue_restricted_license_link(uuid,uuid,uuid,uuid,text,timestamptz,text,boolean,boolean),
  public.workspace_preview_restricted_link_issue(uuid,uuid,uuid,uuid,text,boolean),
  public.workspace_revoke_restricted_license_link(uuid,uuid),
  public.workspace_restricted_link_management_metadata(uuid) to authenticated;


create or replace function public.accept_restricted_license_link(p_token text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v private.restricted_license_invites%rowtype; v_id uuid; v_uid uuid:=(select auth.uid()); v_status text; v_qty integer;
begin
  if v_uid is null or coalesce((select auth.jwt())->>'aal','')<>'aal2' then perform private.forbid(); end if;
  if p_token is null or p_token !~ '^rl_[0-9a-f]{64}$' then return jsonb_build_object('status','unavailable'); end if;
  select * into v from private.restricted_license_invites where token_hash=private.sha256_hex(p_token) and recipient=v_uid;
  if not found or v.status<>'pending' or v.expires_at<=clock_timestamp() then return jsonb_build_object('status','unavailable'); end if;
  perform private.advance_organization_seat_generation(v.organization_id);
  begin
    select * into v from private.restricted_license_invites where id=v.id and recipient=v_uid for update nowait;
    if not found or v.status<>'pending' or v.expires_at<=clock_timestamp() then return jsonb_build_object('status','unavailable'); end if;
    perform 1 from auth.users where id=v_uid and lower(email)=v.email and email_confirmed_at is not null for share nowait;
    if not found or private.lock_workspace_restricted_issuer(v) is not true then return jsonb_build_object('status','unavailable'); end if;
  exception when lock_not_available then return jsonb_build_object('status','conflict');
  end;
  v_status:=private.lock_restricted_invite_pool(v.organization_id,v.subscription_id,v.package_version_id,v.role_id,
    v.license_key,v.approved_at,v.can_update_status);
  if v_status<>'ready' then return jsonb_build_object('status',v_status); end if;
  if exists(select 1 from public.organization_memberships where organization_id=v.organization_id and user_id=v_uid)
    or exists(select 1 from public.platform_users where user_id=v_uid and status='active')
    or exists(select 1 from public.invitations where organization_id=v.organization_id and lower(email::text)=v.email
      and status='pending' and expires_at>clock_timestamp())
    then return jsonb_build_object('status','existing_access_or_invite'); end if;
  select quantity into v_qty from private.subscription_restricted_capacity_approvals
    where subscription_id=v.subscription_id and package_version_id=v.package_version_id and license_key=v.license_key;
  if (select count(*) from public.organization_memberships where organization_id=v.organization_id and license_key=v.license_key and status='active')
    +private.count_restricted_invite_reservations(v.organization_id,v.subscription_id,v.package_version_id,v.license_key,v.approved_at,v.id)>=v_qty
    then return jsonb_build_object('status','over_capacity'); end if;

  v_id:=gen_random_uuid();
  -- Account/membership creation, feature grant and reservation consumption are one transaction.
  insert into private.restricted_membership_change_tickets(membership_id,tx,prior_license,next_license,next_status,
    insert_organization,insert_user,insert_role)
    values(v_id,pg_current_xact_id(),'new',v.license_key,'active',v.organization_id,v_uid,v.role_id);
  insert into public.organization_memberships(id,organization_id,user_id,role_id,status,invited_by,joined_at,license_key)
    values(v_id,v.organization_id,v_uid,v.role_id,'active',v.created_by,statement_timestamp(),v.license_key);
  insert into private.restricted_member_licenses(membership_id,subscription_id,package_version_id,license_key,approved_at,assigned_by)
    values(v_id,v.subscription_id,v.package_version_id,v.license_key,v.approved_at,v.created_by);
  if v.license_key='lite' then
    insert into private.workspace_lite_assignment_grants(membership_id,can_update_status,granted_by)
      values(v_id,v.can_update_status,v.created_by);
  else
    insert into private.workspace_billing_reader_grants(membership_id,granted_by) values(v_id,v.created_by);
  end if;
  update private.restricted_license_invites set status='accepted',resolved_at=statement_timestamp() where id=v.id;
  perform private.log_audit('organization',v.organization_id,'restricted_invitation.link_accepted','restricted_license_invites',v.id,null,
    jsonb_build_object('license_key',v.license_key,'membership_id',v_id));
  return jsonb_build_object('status','accepted','license_key',v.license_key,'organization_id',v.organization_id,'subscription_id',v.subscription_id);
end;
$$;

create or replace function private.enforce_invitation_seat_reservation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind<>'organization' or new.organization_id is null or new.status<>'pending' or new.expires_at<=clock_timestamp() then return new; end if;
 perform private.advance_organization_seat_generation(new.organization_id);
 if new.license_key='full' and exists(select 1 from private.restricted_license_invites i
  where i.organization_id=new.organization_id and i.email=lower(new.email::text) and private.restricted_invitation_current(i))
 then perform private.fail('A pending restricted invitation already exists. Resolve it before creating a Full invitation.'); end if;
 if exists(select 1 from public.organization_memberships m join auth.users u on u.id=m.user_id
 where m.organization_id=new.organization_id and m.status='active' and lower(u.email)=lower(new.email::text)) then return new; end if;
 perform private.assert_organization_seat_capacity(new.organization_id,new.id,lower(new.email::text));
 return new;
end;
$$;

create or replace function public.workspace_preview_bulk_full_invitation(p_org uuid,p_role uuid,p_team uuid,p_emails text[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_summary jsonb; v_rows jsonb; v_ready boolean;
begin
 perform private.guard_bulk_full_invitation(p_org,p_role,p_team);
 if p_emails is null or array_ndims(p_emails)<>1 or cardinality(p_emails) not between 1 and 20
   or exists(select 1 from unnest(p_emails) e where e is null or char_length(btrim(e))>254
     or btrim(e) !~ '^[A-Za-z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$')
   or (select count(distinct lower(btrim(e))) from unnest(p_emails) e)<>cardinality(p_emails)
 then raise exception 'Enter 1 to 20 distinct valid emails' using errcode='22023'; end if;

 v_summary := private.workspace_seat_summary(p_org);
 select jsonb_agg(jsonb_build_object('email',e.email,'status',e.status) order by e.ordinality),
   bool_and(e.status='ready') into v_rows,v_ready
 from (
   select lower(btrim(raw.value)) email,raw.ordinality,
     case when exists(select 1 from public.organization_memberships m join auth.users u on u.id=m.user_id
         where m.organization_id=p_org and lower(u.email)=lower(btrim(raw.value))) then 'member'
       when exists(select 1 from public.invitations i where i.organization_id=p_org and i.kind='organization'
         and i.status='pending' and i.expires_at>statement_timestamp() and lower(i.email::text)=lower(btrim(raw.value)))
       or exists(select 1 from private.restricted_license_invites ri where ri.organization_id=p_org
         and ri.email=lower(btrim(raw.value)) and private.restricted_invitation_current(ri))
       then 'pending'
       else 'ready' end status
   from unnest(p_emails) with ordinality raw(value,ordinality)
 ) e;
 return jsonb_build_object(
   'rows',v_rows,'available',v_summary->'available','limit',v_summary->'limit',
   'has_subscription',coalesce((v_summary->>'has_subscription')::boolean,false),
   'can_issue',coalesce((v_summary->>'has_subscription')::boolean,false) and v_ready
     and ((v_summary->>'limit') is null or (v_summary->>'available')::int>=cardinality(p_emails))
 );
end;
$$;
