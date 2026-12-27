-- Shared with tenant seat/license mutations; the row update also invalidates
-- stale repeatable-read snapshots, which an advisory lock alone cannot do.
create table private.organization_admin_serialization (
  organization_id uuid primary key references public.organizations (id) on delete cascade
);
alter table private.organization_admin_serialization enable row level security;
revoke all on private.organization_admin_serialization from public, anon, authenticated;

create function private.guard_last_organization_admin()
returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if old.status <> 'active'
    or not exists (
      select 1 from public.organization_roles r
      where r.organization_id = old.organization_id and r.id = old.role_id and r.is_superuser
    ) then return coalesce(new, old); end if;

  if tg_op = 'UPDATE' and new.organization_id = old.organization_id and new.status = 'active'
    and exists (
      select 1 from public.organization_roles r
      where r.organization_id = new.organization_id and r.id = new.role_id and r.is_superuser
    ) then return new; end if;

  if private.workflow_allowed('purge')
    or not exists (select 1 from public.organizations o where o.id = old.organization_id)
  then return coalesce(new, old); end if;

  perform pg_advisory_xact_lock(hashtextextended(old.organization_id::text, 0));
  insert into private.organization_admin_serialization(organization_id) values (old.organization_id)
    on conflict (organization_id) do update set organization_id = excluded.organization_id;

  if not exists (
    select 1 from public.organization_memberships m
    join public.organization_roles r on r.id = m.role_id and r.organization_id = m.organization_id
    where m.organization_id = old.organization_id and m.status = 'active' and r.is_superuser and m.id <> old.id
  ) then
    perform private.fail('The organization must keep at least one active administrator.');
  end if;
  return coalesce(new, old);
end;
$$;
revoke all on function private.guard_last_organization_admin() from public, anon, authenticated;
create trigger organization_memberships_guard_active_admin
before update of status, role_id, organization_id or delete on public.organization_memberships
for each row execute function private.guard_last_organization_admin();

create or replace function public.update_membership(p_membership_id uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_m public.organization_memberships%rowtype;
  v_target_role public.organization_roles%rowtype;
  v_current_role public.organization_roles%rowtype;
  v_caller public.organization_roles%rowtype;
  v_new_role uuid;
  v_new_status public.membership_status;
begin
  select m.organization_id into v_org from public.organization_memberships m where m.id = p_membership_id;
  if not found then perform private.fail('Member not found.'); end if;
  if not private.crm_allowed(v_org, 'team', 'team.manage', true) then perform private.forbid(); end if;
  perform pg_advisory_xact_lock(hashtextextended(v_org::text, 0));
  select * into v_m from public.organization_memberships m
  where m.id = p_membership_id and m.organization_id = v_org for update;
  if not found then perform private.fail('Member not found.'); end if;
  if not private.crm_allowed(v_m.organization_id, 'team', 'team.manage', true) then perform private.forbid(); end if;

  select r.* into v_caller from public.organization_memberships m join public.organization_roles r on r.id = m.role_id
  where m.organization_id = v_m.organization_id and m.user_id = (select auth.uid()) and m.status = 'active';
  select * into v_current_role from public.organization_roles where id = v_m.role_id;

  if v_m.user_id = (select auth.uid()) and (p ? 'role_id' or p ? 'status') then
    perform private.fail('You cannot change your own role or status.');
  end if;
  if not v_caller.is_superuser and v_current_role.rank >= v_caller.rank then
    perform private.forbid('You cannot manage a member whose role is at or above your own.');
  end if;

  v_new_role := coalesce((p ->> 'role_id')::uuid, v_m.role_id);
  v_new_status := coalesce((p ->> 'status')::public.membership_status, v_m.status);
  select * into v_target_role from public.organization_roles where id = v_new_role and organization_id = v_m.organization_id;
  if not found then perform private.fail('Role not found.'); end if;
  if not v_caller.is_superuser and v_target_role.rank >= v_caller.rank then
    perform private.forbid('You can only assign roles below your own.');
  end if;

  if v_current_role.is_superuser and (not v_target_role.is_superuser or v_new_status <> 'active') and not exists (
    select 1 from public.organization_memberships m join public.organization_roles r on r.id = m.role_id
    where m.organization_id = v_m.organization_id and m.status = 'active' and r.is_superuser and m.id <> v_m.id) then
    perform private.fail('The organization must keep at least one active administrator.');
  end if;

  update public.organization_memberships set
    role_id = v_new_role,
    status = v_new_status,
    team_id = case when p ? 'team_id' then (p ->> 'team_id')::uuid else team_id end,
    department_id = case when p ? 'department_id' then (p ->> 'department_id')::uuid else department_id end,
    job_title = case when p ? 'job_title' then p ->> 'job_title' else job_title end,
    deactivated_at = case when v_new_status = 'deactivated' then now() when v_new_status = 'active' then null else deactivated_at end
  where id = v_m.id;
end;
$$;
