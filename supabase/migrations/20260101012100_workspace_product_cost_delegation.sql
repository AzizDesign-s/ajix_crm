-- Explicit scoped delegation only. Never backfill manager/user or template grants.
create or replace function private.seed_default_roles(p_org uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid;
  v_manager uuid;
  v_user uuid;
begin
  insert into public.organization_roles (organization_id, key, name, description, is_system, is_superuser, rank)
  values (p_org, 'org_admin', 'Organization Administrator', 'Full access to the workspace, settings, users and billing information.', true, true, 100)
  returning id into v_admin;

  insert into public.organization_roles (organization_id, key, name, description, is_system, rank)
  values (p_org, 'manager', 'Manager', 'Manages a team: sees and edits team records, approves quotations, views reports.', true, 50)
  returning id into v_manager;

  insert into public.organization_roles (organization_id, key, name, description, is_system, rank)
  values (p_org, 'standard_user', 'Standard User', 'Works on records they own.', true, 10)
  returning id into v_user;

  -- Manager: team scope across CRM, approvals, reports and exports.
  insert into public.role_permissions (organization_id, role_id, permission_key, scope)
  select p_org, v_manager, p.key,
         case when p.supports_scope then 'team'::public.record_scope else 'all'::public.record_scope end
  from public.permissions p
  where p.key not in ('products.cost_read','products.cost_update','roles.manage', 'settings.manage', 'integrations.manage', 'customization.manage', 'audit.read', 'team.manage');

  -- Standard user: own records; no delete, export, approval or admin actions.
  insert into public.role_permissions (organization_id, role_id, permission_key, scope)
  select p_org, v_user, p.key,
         case when p.supports_scope then 'own'::public.record_scope else 'all'::public.record_scope end
  from public.permissions p
  where p.key not in ('products.cost_read','products.cost_update') and p.action in ('read', 'create', 'update', 'convert', 'send', 'log')
    and p.module_key not in ('team', 'roles', 'settings', 'automation', 'customization', 'marketing');

  return v_admin;
end;
$$;

insert into public.permissions(key,module_key,action,description,supports_scope,sort_order)
values ('products.cost_read','products','cost_read','View private product costs',true,96),
       ('products.cost_update','products','cost_update','Edit private product costs',true,97);

create function private.guard_product_cost_delegation()
returns trigger language plpgsql security definer set search_path='' as $$
declare actor_role public.organization_roles%rowtype; target_role public.organization_roles%rowtype;
  required_key text; actor_scope public.record_scope;
begin
  if new.permission_key not in ('products.cost_read','products.cost_update') then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.organization_id::text,0));
  if exists (select 1 from public.invitations i where i.organization_id=new.organization_id
    and i.role_id=new.role_id and i.kind='organization' and i.status='pending') then
    perform private.forbid('Resolve pending invitations before granting internal costs.');
  end if;
  if coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or private.crm_allowed(new.organization_id,'roles','roles.manage',true) is not true
    or private.permission_scope(new.organization_id,'roles.manage') is distinct from 'all'::public.record_scope
    or private.module_enabled(new.organization_id,'products') is not true then perform private.forbid(); end if;
  select r.* into actor_role from public.organization_memberships m join public.organization_roles r
    on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=new.organization_id and m.user_id=(select auth.uid())
      and m.status='active' and m.license_key='full';
  select r.* into target_role from public.organization_roles r
    where r.organization_id=new.organization_id and r.id=new.role_id;
  if actor_role.id is null or target_role.id is null or target_role.is_system or target_role.is_superuser
    or target_role.id=actor_role.id or (not actor_role.is_superuser and target_role.rank>=actor_role.rank)
    or private.workspace_field_visible(new.organization_id,'product','id') is not true
    or private.workspace_field_visible(new.organization_id,'product','currency') is not true
    or private.workspace_field_visible(new.organization_id,'product','unit_cost') is not true
    then perform private.forbid(); end if;
  if not actor_role.is_superuser and new.permission_key='products.cost_update'
    and exists(select 1 from public.field_permissions f
      where f.organization_id=new.organization_id and f.role_id=actor_role.id and f.entity='product'
        and f.field='unit_cost' and f.access='read') then perform private.forbid(); end if;
  foreach required_key in array (
    case when new.permission_key='products.cost_read' then array['products.read','products.cost_read']
         else array['products.read','products.cost_read','products.update','products.cost_update'] end
  ) loop
    actor_scope:=private.permission_scope(new.organization_id,required_key);
    -- Reusable roles can be assigned outside a grantor's team, so delegation requires All.
    if actor_scope is distinct from 'all'::public.record_scope then perform private.forbid(); end if;
  end loop;
  return new;
end; $$;
revoke all on function private.guard_product_cost_delegation() from public,anon,authenticated,service_role;
create trigger zz_role_permission_product_cost_delegation
before insert or update on public.role_permissions for each row execute function private.guard_product_cost_delegation();

create or replace function private.workspace_product_cost_allowed(p_org uuid,p_owner uuid,p_write boolean)
returns boolean language sql stable security definer set search_path='' as $$
  select (select auth.uid()) is not null
    and exists (select 1 from public.organization_memberships m
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full')
    and private.crm_can(p_org,'products','products.read',p_owner,false) is true
    and private.crm_can(p_org,'products','products.cost_read',p_owner,false) is true
    and private.workspace_field_visible(p_org,'product','id') is true
    and private.workspace_field_visible(p_org,'product','currency') is true
    and private.workspace_field_visible(p_org,'product','unit_cost') is true
    and (not p_write or (
      coalesce((select auth.jwt())->>'aal','')='aal2'
      and private.crm_can(p_org,'products','products.update',p_owner,true) is true
      and private.crm_can(p_org,'products','products.cost_update',p_owner,true) is true
      and not exists (select 1 from public.organization_memberships m join public.organization_roles r
        on r.organization_id=m.organization_id and r.id=m.role_id
        join public.field_permissions f on f.organization_id=m.organization_id and f.role_id=m.role_id
        where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
          and not r.is_superuser and f.entity='product' and f.field='unit_cost' and f.access='read')
    ));
$$;

-- Shared roles can be assigned only to an already-active Full membership;
-- do not let a lower-authority member grant cost by inviting or moving another employee.
create function private.guard_product_cost_member_assignment()
returns trigger language plpgsql security definer set search_path='' as $$
declare target public.organization_roles%rowtype; grantor public.organization_roles%rowtype; needed text;
begin
  if tg_op='UPDATE' and new.organization_id=old.organization_id and new.role_id=old.role_id
    and new.user_id=old.user_id and new.team_id is not distinct from old.team_id
    and (new.status<>'active' or (new.status=old.status and new.license_key=old.license_key)) then return new; end if;
  if new.status<>'active' or new.license_key<>'full' then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.organization_id::text,0));
  if not exists(select 1 from public.role_permissions rp where rp.organization_id=new.organization_id
    and rp.role_id=new.role_id and rp.permission_key in ('products.cost_read','products.cost_update')) then return new; end if;
  if tg_op='INSERT' then perform private.forbid(); end if;
  if old.status<>'active' or old.license_key<>'full' or new.organization_id<>old.organization_id
    or new.user_id<>old.user_id or new.user_id=(select auth.uid()) or coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or private.crm_allowed(new.organization_id,'roles','roles.manage',true) is not true
    or private.permission_scope(new.organization_id,'roles.manage') is distinct from 'all'::public.record_scope
    or private.crm_allowed(new.organization_id,'team','team.manage',true) is not true
    or private.permission_scope(new.organization_id,'team.manage') is distinct from 'all'::public.record_scope
    or private.module_enabled(new.organization_id,'products') is not true
    or private.workspace_field_visible(new.organization_id,'product','id') is not true
    or private.workspace_field_visible(new.organization_id,'product','currency') is not true
    or private.workspace_field_visible(new.organization_id,'product','unit_cost') is not true
  then perform private.forbid(); end if;
  select r.* into grantor from public.organization_memberships m join public.organization_roles r
    on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=new.organization_id and m.user_id=(select auth.uid())
      and m.status='active' and m.license_key='full';
  select r.* into target from public.organization_roles r where r.organization_id=new.organization_id and r.id=new.role_id;
  if grantor.id is null or target.id is null or target.is_system or target.is_superuser
    or target.id=grantor.id or (not grantor.is_superuser and target.rank>=grantor.rank)
    then perform private.forbid(); end if;
  if exists (select 1 from public.role_permissions rp where rp.organization_id=new.organization_id
    and rp.role_id=new.role_id and rp.permission_key='products.cost_update') then
    if not grantor.is_superuser and exists(select 1 from public.field_permissions f
      where f.organization_id=new.organization_id and f.role_id=grantor.id and f.entity='product'
        and f.field='unit_cost' and f.access='read') then perform private.forbid(); end if;
    foreach needed in array array['products.read','products.update','products.cost_read','products.cost_update'] loop
      if private.permission_scope(new.organization_id,needed) is distinct from 'all'::public.record_scope
        then perform private.forbid(); end if;
    end loop;
  elsif private.permission_scope(new.organization_id,'products.read') is distinct from 'all'::public.record_scope
    or private.permission_scope(new.organization_id,'products.cost_read') is distinct from 'all'::public.record_scope
  then perform private.forbid(); end if;
  return new;
end; $$;
revoke all on function private.guard_product_cost_member_assignment() from public,anon,authenticated,service_role;
create trigger zz_workspace_cost_role_member_guard
before insert or update on public.organization_memberships for each row execute function private.guard_product_cost_member_assignment();

create function private.guard_product_cost_invitation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.kind<>'organization' or new.status<>'pending' or new.role_id is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.organization_id::text,0));
  if exists(select 1 from public.role_permissions rp where rp.organization_id=new.organization_id
    and rp.role_id=new.role_id and rp.permission_key in ('products.cost_read','products.cost_update')) then
    perform private.forbid('Invite the member without internal costs, then assign the cost role after activation.');
  end if;
  return new;
end; $$;
revoke all on function private.guard_product_cost_invitation() from public,anon,authenticated,service_role;
create trigger zz_workspace_cost_role_invite_guard
before insert or update on public.invitations for each row execute function private.guard_product_cost_invitation();
