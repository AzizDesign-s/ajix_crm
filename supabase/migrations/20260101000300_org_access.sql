-- AJIX CRM — 0300 Organization access: roles, permissions, teams, memberships,
-- invitations and the access-evaluation functions used by every RLS policy.

create table public.permissions (
  key text primary key check (key ~ '^[a-z_]+\.[a-z_]+$'),
  module_key text not null references public.modules (key),
  action text not null,
  description text not null,
  supports_scope boolean not null default true,
  sort_order int not null default 0
);

create table public.organization_roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_-]+$'),
  name text not null,
  description text,
  is_system boolean not null default false,
  is_superuser boolean not null default false,
  rank int not null default 10 check (rank between 0 and 100),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, key),
  unique (organization_id, id)
);
create trigger organization_roles_updated_at before update on public.organization_roles
  for each row execute function private.set_updated_at();

create table public.role_permissions (
  organization_id uuid not null,
  role_id uuid not null,
  permission_key text not null references public.permissions (key) on delete cascade,
  scope public.record_scope not null default 'all',
  primary key (role_id, permission_key),
  foreign key (organization_id, role_id) references public.organization_roles (organization_id, id) on delete cascade
);
create index role_permissions_org_idx on public.role_permissions (organization_id);

create table public.field_permissions (
  organization_id uuid not null,
  role_id uuid not null,
  entity text not null check (entity in ('lead', 'contact', 'company', 'deal', 'product', 'quotation')),
  field text not null,
  access text not null check (access in ('hidden', 'read', 'edit')),
  primary key (role_id, entity, field),
  foreign key (organization_id, role_id) references public.organization_roles (organization_id, id) on delete cascade
);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (organization_id, id)
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  description text,
  department_id uuid,
  leader_id uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (organization_id, id),
  foreign key (organization_id, department_id) references public.departments (organization_id, id) on delete set null (department_id)
);
create trigger teams_updated_at before update on public.teams
  for each row execute function private.set_updated_at();

create table public.organization_memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role_id uuid not null,
  team_id uuid,
  department_id uuid,
  status public.membership_status not null default 'active',
  job_title text,
  invited_by uuid references auth.users (id),
  joined_at timestamptz,
  deactivated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id),
  foreign key (organization_id, role_id) references public.organization_roles (organization_id, id),
  foreign key (organization_id, team_id) references public.teams (organization_id, id) on delete set null (team_id),
  foreign key (organization_id, department_id) references public.departments (organization_id, id) on delete set null (department_id)
);
create index organization_memberships_user_idx on public.organization_memberships (user_id, status);
create index organization_memberships_team_idx on public.organization_memberships (organization_id, team_id);
create trigger organization_memberships_updated_at before update on public.organization_memberships
  for each row execute function private.set_updated_at();

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('organization', 'platform')),
  organization_id uuid references public.organizations (id) on delete cascade,
  email extensions.citext not null,
  full_name text,
  role_id uuid references public.organization_roles (id) on delete cascade,
  platform_role_id uuid references public.platform_roles (id) on delete cascade,
  team_id uuid references public.teams (id) on delete set null,
  token_hash text not null unique,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  expires_at timestamptz not null default (now() + interval '7 days'),
  invited_by uuid references auth.users (id),
  accepted_by uuid references auth.users (id),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind = 'organization' and organization_id is not null and role_id is not null) or (kind = 'platform' and platform_role_id is not null))
);
create unique index invitations_one_pending_idx on public.invitations (coalesce(organization_id, '00000000-0000-0000-0000-000000000000'::uuid), email)
  where status = 'pending';

-- ---------------------------------------------------------------------------
-- Access evaluation. All functions are SECURITY DEFINER with an empty
-- search_path so that RLS policies can call them without recursion and
-- without granting broad table access.
-- ---------------------------------------------------------------------------

create or replace function private.is_platform_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_users pu
    where pu.user_id = (select auth.uid())
      and pu.status = 'active'
      and (not pu.mfa_required or coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2')
  )
$$;

create or replace function private.has_platform_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_users pu
    join public.platform_role_permissions rp on rp.role_id = pu.role_id
    where pu.user_id = (select auth.uid())
      and pu.status = 'active'
      and (not pu.mfa_required or coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2')
      and (rp.permission_key = p_permission or rp.permission_key = 'platform.all')
  )
$$;

-- Returns 'write', 'read' or 'none' for the current user in an organization.
-- Combines: active membership, organization status and subscription status.
create or replace function private.org_access_level(p_org uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org_status public.org_status;
  v_sub public.subscriptions%rowtype;
begin
  if not exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active'
  ) then
    return 'none';
  end if;

  select o.status into v_org_status from public.organizations o where o.id = p_org;
  if v_org_status is null or v_org_status in ('suspended', 'archived') then
    return 'none';
  end if;

  select s.* into v_sub
  from public.subscriptions s
  where s.organization_id = p_org
  order by (s.status in ('trialing', 'active', 'grace', 'suspended')) desc, s.created_at desc
  limit 1;

  if not found then
    return 'none';
  end if;

  if v_org_status = 'offboarding' then
    return 'read';
  end if;

  if v_sub.status = 'active' then
    return 'write';
  elsif v_sub.status = 'trialing' then
    return case when v_sub.trial_ends_at is null or v_sub.trial_ends_at > now() then 'write' else 'read' end;
  elsif v_sub.status = 'grace' then
    return case when v_sub.grace_ends_at is null or v_sub.grace_ends_at > now() then 'write' else 'read' end;
  elsif v_sub.status = 'expired' then
    return 'read';
  end if;
  return 'none';
end;
$$;

create or replace function private.org_can_read(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.org_access_level(p_org) in ('write', 'read')
$$;

create or replace function private.org_can_write(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.org_access_level(p_org) = 'write'
$$;

-- Entitlement: what the subscription (plus overrides) permits.
create or replace function private.module_entitled(p_org uuid, p_module text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (select 1 from public.modules m where m.key = p_module and m.category = 'system')
    or (
      exists (select 1 from public.modules m where m.key = p_module and m.is_available)
      and not exists (
        select 1 from public.organization_module_entitlements e
        where e.organization_id = p_org and e.module_key = p_module and e.grant_type = 'revoke'
          and (e.expires_at is null or e.expires_at > now())
      )
      and (
        exists (
          select 1 from public.organization_module_entitlements e
          where e.organization_id = p_org and e.module_key = p_module and e.grant_type = 'grant'
            and (e.expires_at is null or e.expires_at > now())
        )
        or exists (
          select 1
          from public.subscriptions s
          join public.package_version_modules pvm on pvm.package_version_id = s.package_version_id
          where s.organization_id = p_org
            and s.status in ('trialing', 'active', 'grace', 'expired')
            and pvm.module_key = p_module
            and pvm.inclusion = 'included'
        )
      )
    )
$$;

-- Entitled AND activated.
create or replace function private.module_enabled(p_org uuid, p_module text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.module_entitled(p_org, p_module)
    and (
      exists (select 1 from public.modules m where m.key = p_module and m.category = 'system')
      or exists (
        select 1 from public.organization_module_activations a
        where a.organization_id = p_org and a.module_key = p_module and a.is_active
      )
    )
$$;

-- Effective record scope for a permission, or null when not granted.
create or replace function private.permission_scope(p_org uuid, p_permission text)
returns public.record_scope
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when r.is_superuser then 'all'::public.record_scope
    else (
      select rp.scope from public.role_permissions rp
      where rp.role_id = m.role_id and rp.permission_key = p_permission
    )
  end
  from public.organization_memberships m
  join public.organization_roles r on r.id = m.role_id
  where m.organization_id = p_org
    and m.user_id = (select auth.uid())
    and m.status = 'active'
$$;

create or replace function private.has_permission(p_org uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.permission_scope(p_org, p_permission) is not null
$$;

-- True when the current user and the record owner share a team.
create or replace function private.same_team(p_org uuid, p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_memberships me
    join public.organization_memberships mo
      on mo.organization_id = me.organization_id and mo.team_id = me.team_id
    where me.organization_id = p_org
      and me.user_id = (select auth.uid())
      and me.team_id is not null
      and mo.user_id = p_owner
  )
$$;

-- Record-level check: is the given permission granted with a scope that
-- covers a record owned by p_owner?
create or replace function private.can_scope(p_org uuid, p_permission text, p_owner uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_scope public.record_scope := private.permission_scope(p_org, p_permission);
begin
  if v_scope is null then
    return false;
  elsif v_scope = 'all' then
    return true;
  elsif p_owner is null then
    return false;
  elsif p_owner = (select auth.uid()) then
    return true;
  elsif v_scope = 'team' then
    return private.same_team(p_org, p_owner);
  end if;
  return false;
end;
$$;

-- Approved, unexpired, read-only support access for the current platform user.
create or replace function private.has_support_access(p_org uuid, p_module text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_platform_permission('support.access_customer_data')
    and exists (
      select 1 from public.support_access_grants g
      where g.organization_id = p_org
        and g.requested_by = (select auth.uid())
        and g.status = 'approved'
        and now() between g.starts_at and g.expires_at
        and (p_module = any (g.module_scope) or '*' = any (g.module_scope))
    )
$$;

-- Composite: membership + subscription + module + permission + record scope.
create or replace function private.crm_can(p_org uuid, p_module text, p_permission text, p_owner uuid, p_write boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (case when p_write then private.org_can_write(p_org) else private.org_can_read(p_org) end)
    and private.module_enabled(p_org, p_module)
    and private.can_scope(p_org, p_permission, p_owner)
$$;

-- Organization-level module + permission check (no record ownership).
create or replace function private.crm_allowed(p_org uuid, p_module text, p_permission text, p_write boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (case when p_write then private.org_can_write(p_org) else private.org_can_read(p_org) end)
    and private.module_enabled(p_org, p_module)
    and private.has_permission(p_org, p_permission)
$$;

create or replace function private.is_org_member(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.org_access_level(p_org) <> 'none'
$$;

-- Seat limit enforcement ---------------------------------------------------

create or replace function private.enforce_seat_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int;
  v_used int;
begin
  if new.status <> 'active' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'active' then
    return new;
  end if;

  select s.user_limit into v_limit
  from public.subscriptions s
  where s.organization_id = new.organization_id
    and s.status in ('trialing', 'active', 'grace', 'suspended')
  limit 1;

  if v_limit is null then
    return new;
  end if;

  select count(*) into v_used
  from public.organization_memberships m
  where m.organization_id = new.organization_id and m.status = 'active' and m.id <> new.id;

  if v_used >= v_limit then
    raise exception 'Seat limit reached (% of % users). Upgrade the subscription or deactivate a user.', v_used, v_limit
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger organization_memberships_seat_limit before insert or update of status on public.organization_memberships
  for each row execute function private.enforce_seat_limit();
