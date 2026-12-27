-- Private link-only restricted pool. The normal invitation table and its Full
-- constraint remain untouched. Existing users only; no Auth or delivery calls.
create table private.restricted_license_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  package_version_id uuid not null references public.package_versions(id),
  role_id uuid not null,
  license_key text not null check(license_key in ('lite','billing')),
  approved_at timestamptz not null,
  recipient uuid not null references auth.users(id) on delete cascade,
  email text not null,
  token_hash text not null unique,
  can_update_status boolean not null default false check(not can_update_status or license_key='lite'),
  status text not null default 'pending' check(status in ('pending','accepted','revoked')),
  created_by uuid not null,
  created_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz not null default (statement_timestamp()+interval '48 hours'),
  resolved_at timestamptz,
  foreign key (organization_id,role_id) references public.organization_roles(organization_id,id) on delete cascade
);
create unique index restricted_single_pending_candidate
  on private.restricted_license_invites(organization_id,recipient) where status='pending';
create index restricted_live_invite_pool on private.restricted_license_invites(subscription_id,package_version_id,license_key,approved_at,expires_at)
  where status='pending';
alter table private.restricted_license_invites enable row level security;
revoke all on private.restricted_license_invites from public,anon,authenticated,service_role;

create function private.count_restricted_invite_reservations(
  p_org uuid,p_subscription uuid,p_version uuid,p_license text,p_approval timestamptz,p_exclude uuid default null
) returns bigint language sql stable security definer set search_path='' as $$
  select count(*) from private.restricted_license_invites i
  where i.organization_id=p_org and i.subscription_id=p_subscription and i.package_version_id=p_version
    and i.license_key=p_license and i.approved_at=p_approval and i.status='pending'
    and i.expires_at>clock_timestamp() and i.id is distinct from p_exclude
    and not exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=i.recipient)
$$;

-- Binding checked by the existing lifecycle trigger; no new grant gives
-- ordinary callers the ability to create tickets.
alter table private.restricted_membership_change_tickets
  add column insert_organization uuid,
  add column insert_user uuid,
  add column insert_role uuid;

create or replace function private.guard_restricted_membership_change() returns trigger
language plpgsql volatile security definer set search_path='' as $$
begin
  if tg_op='INSERT' then
    if new.license_key='full' then return new; end if;
    delete from private.restricted_membership_change_tickets t
      where t.membership_id=new.id and t.tx=pg_current_xact_id() and t.prior_license='new'
        and t.next_license=new.license_key and t.next_status=new.status and new.status='active'
        and t.insert_organization=new.organization_id and t.insert_user=new.user_id and t.insert_role=new.role_id;
    if found then return new; end if;
  elsif tg_op='DELETE' then
    if old.license_key='full' or not exists(select 1 from public.organizations where id=old.organization_id)
      then return old; end if;
  elsif tg_op='UPDATE' then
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

create or replace function private.enforce_seat_limit() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_email text;
begin
  if new.status<>'active' or new.license_key<>'full' then return new; end if;
  if tg_op='UPDATE' and old.status='active' and old.organization_id=new.organization_id and old.license_key='full' then return new; end if;
  perform private.advance_organization_seat_generation(new.organization_id);
  if tg_op='INSERT' and exists(select 1 from public.organization_memberships m
    where m.organization_id=new.organization_id and m.user_id=new.user_id and m.status='active' and m.license_key='full')
    then return new; end if;
  select lower(u.email) into v_email from auth.users u where u.id=new.user_id;
  perform private.assert_organization_seat_capacity(new.organization_id,null,v_email);
  return new;
end;
$$;

-- The organization generation lock is held by callers before this function.
create function private.lock_restricted_invite_pool(
  p_org uuid,p_sub uuid,p_version uuid,p_role uuid,p_license text,p_approval timestamptz,p_allow_status_update boolean
) returns text language plpgsql volatile security definer set search_path='' as $$
declare s public.subscriptions%rowtype; r public.organization_roles%rowtype;
begin
  begin
    perform 1 from public.organizations where id=p_org and status='active' for share nowait;
    if not found then return 'unavailable'; end if;
    select * into s from public.subscriptions where id=p_sub and organization_id=p_org and package_version_id=p_version for share nowait;
    if not found or (s.status='active'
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

create function public.issue_restricted_license_link(
  p_org uuid,p_subscription uuid,p_version uuid,p_role uuid,p_license text,p_approval timestamptz,
  p_email text,p_allow_status_update boolean,p_confirm boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_email text:=lower(btrim(p_email)); v_recipient uuid; v_token text; v_id uuid; v_exp timestamptz; v_result text; v_limit integer;
begin
  perform private.require_restricted_capacity_review();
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
  update private.restricted_license_invites set status='revoked',resolved_at=statement_timestamp()
    where organization_id=p_org and recipient=v_recipient and status='pending'
      and (expires_at<=clock_timestamp() or subscription_id<>p_subscription or package_version_id<>p_version
        or (license_key=p_license and approved_at<>p_approval));
  if exists(select 1 from private.restricted_license_invites where organization_id=p_org and recipient=v_recipient and status='pending')
    then return jsonb_build_object('status','existing_access_or_invite'); end if;
  select quantity into v_limit from private.subscription_restricted_capacity_approvals
    where subscription_id=p_subscription and package_version_id=p_version and license_key=p_license;
  if (select count(*) from public.organization_memberships where organization_id=p_org and license_key=p_license and status='active')
    +private.count_restricted_invite_reservations(p_org,p_subscription,p_version,p_license,p_approval)>=v_limit
    then return jsonb_build_object('status','over_capacity'); end if;
  v_token:='rl_'||private.random_token(32);
  insert into private.restricted_license_invites(organization_id,subscription_id,package_version_id,role_id,license_key,approved_at,
    recipient,email,token_hash,can_update_status,created_by)
    values(p_org,p_subscription,p_version,p_role,p_license,p_approval,v_recipient,v_email,private.sha256_hex(v_token),
      p_allow_status_update,(select auth.uid())) returning id,expires_at into v_id,v_exp;
  perform private.log_audit('platform',p_org,'restricted_invitation.link_issued','restricted_license_invites',v_id,null,
    jsonb_build_object('license_key',p_license,'version',p_version,'expires_at',v_exp));
  return jsonb_build_object('status','issued','invite_id',v_id,'token',v_token,'expires_at',v_exp);
end;
$$;

create function public.revoke_restricted_license_link(p_org uuid,p_invite uuid) returns text
language plpgsql security definer set search_path='' as $$
begin
  perform private.require_restricted_capacity_review();
  if not exists(select 1 from private.restricted_license_invites where id=p_invite and organization_id=p_org)
    then return 'unavailable'; end if;
  perform private.advance_organization_seat_generation(p_org);
  update private.restricted_license_invites set status='revoked',resolved_at=statement_timestamp()
    where id=p_invite and organization_id=p_org and status='pending';
  if not found then return 'unavailable'; end if;
  perform private.log_audit('platform',p_org,'restricted_invitation.link_revoked','restricted_license_invites',p_invite,null,null);
  return 'revoked';
end;
$$;

create function public.accept_restricted_license_link(p_token text) returns jsonb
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
    if not found then return jsonb_build_object('status','unavailable'); end if;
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

revoke all on function private.count_restricted_invite_reservations(uuid,uuid,uuid,text,timestamptz,uuid),
  private.lock_restricted_invite_pool(uuid,uuid,uuid,uuid,text,timestamptz,boolean),
  public.issue_restricted_license_link(uuid,uuid,uuid,uuid,text,timestamptz,text,boolean,boolean),
  public.revoke_restricted_license_link(uuid,uuid),public.accept_restricted_license_link(text)
  from public,anon,authenticated,service_role;
grant execute on function public.issue_restricted_license_link(uuid,uuid,uuid,uuid,text,timestamptz,text,boolean,boolean),
  public.revoke_restricted_license_link(uuid,uuid),public.accept_restricted_license_link(text) to authenticated;

-- Existing-member conversions also respect live, current invite reservations.
create or replace function public.change_restricted_workspace_license(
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
        where organization_id=p_org and status='active' and license_key=p_next)
      +private.count_restricted_invite_reservations(p_org,s.id,s.package_version_id,p_next,a.approved_at)>=a.quantity then return 'over_capacity'; end if;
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

-- Advisory previews use the same reserved capacity as the atomic mutation.
create or replace function public.preview_restricted_member_change(
  p_org uuid,p_subscription uuid,p_membership uuid,p_expected_license text,p_next text,p_allow_status_update boolean
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  s public.subscriptions%rowtype; o public.organizations%rowtype; m public.organization_memberships%rowtype;
  r public.organization_roles%rowtype; v_approval timestamptz; v_capacity integer; v_full integer;
  v_runtime boolean; v_used bigint; v_email text;
begin
  perform private.require_restricted_capacity_review();
  if p_next is null or p_next not in ('full','lite','billing','revoke') or p_expected_license is null
    or p_expected_license not in ('full','lite','billing') or p_expected_license=p_next
    or p_allow_status_update is null or (p_allow_status_update and p_next<>'lite')
    or (p_expected_license<>'full' and p_next in ('lite','billing'))
    or (p_expected_license='full' and p_next='revoke')
  then return jsonb_build_object('status','unavailable'); end if;
  select * into s from public.subscriptions where id=p_subscription and organization_id=p_org
    and status in ('trialing','active','grace','suspended');
  if not found then return jsonb_build_object('status','unavailable'); end if;
  select * into o from public.organizations where id=p_org;
  select * into m from public.organization_memberships where id=p_membership and organization_id=p_org and status='active';
  if not found or m.license_key<>p_expected_license then return jsonb_build_object('status','conflict'); end if;
  select * into r from public.organization_roles where id=m.role_id and organization_id=p_org;
  if not found or r.is_superuser or r.rank>=100 or m.user_id=o.owner_user_id or m.user_id=(select auth.uid())
    then return jsonb_build_object('status','protected_member'); end if;
  select enabled into v_runtime from private.restricted_license_runtime where singleton;
  if p_next in ('lite','billing') then
    if not coalesce(v_runtime,false) then return jsonb_build_object('status','launch_disabled'); end if;
    if o.status<>'active' or (s.status='active'
      or (s.status='trialing' and (s.trial_ends_at is null or s.trial_ends_at>statement_timestamp()))
      or (s.status='grace' and (s.grace_ends_at is null or s.grace_ends_at>statement_timestamp()))) is not true
      then return jsonb_build_object('status','unavailable'); end if;
    select a.approved_at,a.quantity into v_approval,v_capacity
      from private.subscription_restricted_capacity_approvals a
      join private.subscription_restricted_capacity p using(subscription_id,package_version_id,license_key)
      join private.restricted_license_launch_review l using(subscription_id,package_version_id,license_key)
      where a.subscription_id=s.id and a.package_version_id=s.package_version_id and a.license_key=p_next
        and a.is_current and a.contract=private.restricted_capacity_contract(s) and a.quantity=p.quantity
        and l.armed and l.approved_at=a.approved_at and l.approved_quantity=a.quantity and l.contract=a.contract;
    if not found then return jsonb_build_object('status','not_approved'); end if;
    if (select count(*) from public.organization_memberships
      where organization_id=p_org and status='active' and license_key=p_next)
      +private.count_restricted_invite_reservations(p_org,s.id,s.package_version_id,p_next,v_approval)>=v_capacity
      then return jsonb_build_object('status','over_capacity'); end if;
    if p_next='lite' and (not private.module_enabled(p_org,'activities')
      or not exists(select 1 from public.role_permissions where role_id=r.id and organization_id=p_org and permission_key='activities.read')
      or (p_allow_status_update and not exists(select 1 from public.role_permissions
        where role_id=r.id and organization_id=p_org and permission_key='activities.update')))
      then return jsonb_build_object('status','missing_permission'); end if;
  elsif p_next='full' then
    if o.status<>'active' or s.status not in ('active','trialing','grace') then return jsonb_build_object('status','unavailable'); end if;
    v_full:=private.workspace_effective_full_limit(p_org);
    if v_full is not null then
      select lower(email) into v_email from auth.users where id=m.user_id;
      select (select count(*) from public.organization_memberships where organization_id=p_org and status='active' and license_key='full') +
        (select count(distinct lower(i.email::text)) from public.invitations i
          where i.organization_id=p_org and i.kind='organization' and i.status='pending' and i.license_key='full'
            and i.expires_at>statement_timestamp() and lower(i.email::text) is distinct from v_email
            and not exists(select 1 from public.organization_memberships mm join auth.users u on mm.user_id=u.id
              where mm.organization_id=p_org and mm.status='active' and mm.license_key='full' and lower(u.email)=lower(i.email::text)))
        into v_used;
      if v_used>=v_full then return jsonb_build_object('status','over_capacity'); end if;
    end if;
  end if;
  if p_next<>'full' and private.restricted_member_work_blocked(p_org,m.user_id,p_next,p_allow_status_update)
    then return jsonb_build_object('status','work_reassignment_required'); end if;
  return jsonb_build_object('status','ready','approval',v_approval);
end;
$$;
