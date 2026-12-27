-- Ownership is a designation only; it never grants or removes roles.
create function public.workspace_owner_transfer_options(p_org uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', coalesce(nullif(btrim(p.full_name), ''), ''))
                order by p.full_name, m.id), '[]')
  from public.organizations o
  join public.organization_memberships m on m.organization_id = o.id
  join public.organization_roles r on r.organization_id = o.id and r.id = m.role_id
  left join public.profiles p on p.id = m.user_id
  where o.id = p_org and o.status = 'active' and o.owner_user_id = (select auth.uid())
    and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
    and private.org_access_level(o.id) = 'write'
    and exists (
      select 1 from public.organization_memberships owner
      join public.organization_roles owner_role on owner_role.organization_id = o.id and owner_role.id = owner.role_id
      where owner.organization_id = o.id and owner.user_id = o.owner_user_id
        and owner.status = 'active' and owner.license_key = 'full' and owner_role.is_superuser
    )
    and m.user_id <> o.owner_user_id and m.status = 'active' and m.license_key = 'full' and r.is_superuser
$$;

create function public.transfer_workspace_owner(p_org uuid, p_membership uuid, p_confirm boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_target uuid;
begin
  if v_actor is null or coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' or p_confirm is not true
    or not exists (select 1 from public.organizations o where o.id = p_org and o.owner_user_id = v_actor)
  then perform private.forbid(); end if;

  perform pg_advisory_xact_lock(hashtextextended(p_org::text, 0));
  -- This also serializes with the last-admin guard at stronger isolation levels.
  insert into private.organization_admin_serialization(organization_id) values (p_org)
    on conflict (organization_id) do update set organization_id = excluded.organization_id;
  if not exists (select 1 from public.organizations o where o.id = p_org and o.status = 'active' and o.owner_user_id = v_actor)
    or private.org_access_level(p_org) <> 'write'
    or not exists (
      select 1 from public.organization_memberships m
      join public.organization_roles r on r.id = m.role_id and r.organization_id = m.organization_id
      where m.organization_id = p_org and m.user_id = v_actor and m.status = 'active'
        and m.license_key = 'full' and r.is_superuser
    ) then perform private.forbid(); end if;

  select m.user_id into v_target
  from public.organization_memberships m
  join public.organization_roles r on r.id = m.role_id and r.organization_id = m.organization_id
  where m.id = p_membership and m.organization_id = p_org and m.user_id <> v_actor
    and m.status = 'active' and m.license_key = 'full' and r.is_superuser;
  if v_target is null then perform private.fail('Select an active full-license administrator in this workspace.'); end if;

  update public.organizations set owner_user_id = v_target where id = p_org and owner_user_id = v_actor;
  if not found then perform private.forbid(); end if;
  perform private.log_audit('organization', p_org, 'organization.owner_transferred', 'organizations', p_org,
    'Workspace ownership transferred', jsonb_build_object('previous_owner', v_actor, 'new_owner', v_target));
end;
$$;

revoke all on function public.workspace_owner_transfer_options(uuid), public.transfer_workspace_owner(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.workspace_owner_transfer_options(uuid), public.transfer_workspace_owner(uuid, uuid, boolean) to authenticated;
revoke update (owner_user_id) on public.organizations from authenticated;

-- An eligible designated owner cannot accidentally lose that eligibility via
-- membership management. Transfer while both admins are eligible, then offboard.
create function private.guard_designated_organization_owner()
returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if old.status <> 'active' or old.license_key <> 'full'
    or not exists (select 1 from public.organization_roles r
      where r.organization_id = old.organization_id and r.id = old.role_id and r.is_superuser)
  then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and new.organization_id = old.organization_id and new.user_id = old.user_id
    and new.status = 'active' and new.license_key = 'full'
    and exists (select 1 from public.organization_roles r
      where r.organization_id = new.organization_id and r.id = new.role_id and r.is_superuser)
  then return new; end if;
  if private.workflow_allowed('purge')
    or not exists (select 1 from public.organizations o where o.id = old.organization_id)
  then return coalesce(new, old); end if;

  perform pg_advisory_xact_lock(hashtextextended(old.organization_id::text, 0));
  insert into private.organization_admin_serialization(organization_id) values (old.organization_id)
    on conflict (organization_id) do update set organization_id = excluded.organization_id;
  if exists (select 1 from public.organizations o where o.id = old.organization_id and o.owner_user_id = old.user_id)
  then perform private.fail('Transfer workspace ownership before removing or downgrading the current owner.'); end if;
  return coalesce(new, old);
end;
$$;
revoke all on function private.guard_designated_organization_owner() from public, anon, authenticated;
create trigger organization_memberships_guard_designated_owner
before update of status, role_id, organization_id, user_id, license_key or delete on public.organization_memberships
for each row execute function private.guard_designated_organization_owner();
