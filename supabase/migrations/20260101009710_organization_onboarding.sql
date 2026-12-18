-- Read-only setup signals. Do not grant raw invitation or membership reads.
create or replace function public.platform_organization_onboarding(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_modules jsonb;
  v_owner_role uuid;
  v_owners bigint;
  v_invites jsonb;
begin
  if not private.has_platform_permission('organizations.read') then
    perform private.forbid();
  end if;
  if not exists (select 1 from public.organizations o where o.id = p_org) then
    return null;
  end if;

  if private.has_platform_permission('modules.read') then
    select jsonb_build_object(
      'system', count(*) filter (where m.category = 'system'),
      'additional', count(*) filter (where m.category <> 'system')
    ) into v_modules
    from public.modules m
    where private.module_enabled(p_org, m.key);
  end if;

  -- Owner invitation management already requires organizations.manage.
  if private.has_platform_permission('organizations.manage') then
    select r.id into v_owner_role
    from public.organization_roles r
    where r.organization_id = p_org and r.key = 'org_admin' and r.is_system;

    if v_owner_role is not null then
      select count(*) into v_owners
      from public.organization_memberships m
      where m.organization_id = p_org and m.role_id = v_owner_role and m.status = 'active';

      select jsonb_build_object(
        'pending', count(*) filter (where i.status = 'pending' and i.expires_at > now()),
        'accepted', count(*) filter (where i.status = 'accepted'),
        'expired', count(*) filter (where i.status = 'expired' or (i.status = 'pending' and i.expires_at <= now())),
        'revoked', count(*) filter (where i.status = 'revoked')
      ) into v_invites
      from public.invitations i
      where i.organization_id = p_org and i.kind = 'organization' and i.role_id = v_owner_role;
    end if;
  end if;

  return jsonb_build_object('modules', v_modules, 'activeOwners', v_owners, 'invites', v_invites);
end;
$$;

revoke execute on function public.platform_organization_onboarding(uuid) from public, anon;
grant execute on function public.platform_organization_onboarding(uuid) to authenticated;
