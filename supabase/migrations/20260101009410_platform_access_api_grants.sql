-- Expose only the fields the staff and roles tabs read or modify. Existing RLS
-- still determines which users can see the rows; invite tokens stay private.
do $$
declare target text;
begin
  foreach target in array array[
    'platform_users', 'platform_roles', 'platform_permissions',
    'platform_role_permissions', 'profiles', 'invitations'
  ] loop
    if not coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.' || target)), false) then
      raise exception 'Expected row-level security on public.%', target;
    end if;
  end loop;
end $$;

grant select (user_id, role_id, status, mfa_required, last_seen_at, created_at) on public.platform_users to authenticated;
grant select (id, key, name, description, is_system) on public.platform_roles to authenticated;
grant select (key, description) on public.platform_permissions to authenticated;
grant select (role_id, permission_key) on public.platform_role_permissions to authenticated;
grant select (id, full_name) on public.profiles to authenticated;
grant select (id, kind, email, status, expires_at, platform_role_id) on public.invitations to authenticated;
grant update (role_id, status, mfa_required, deactivated_at) on public.platform_users to authenticated;

-- The existing permissive policy checks the destination role, but that must
-- not let a delegated admin modify or demote a current Super Admin.
drop policy if exists platform_users_protect_existing_super_admin on public.platform_users;
create policy platform_users_protect_existing_super_admin on public.platform_users
  as restrictive for update to authenticated
  using (
    private.has_platform_permission('platform.all')
    or not exists (
      select 1 from public.platform_roles r
      where r.id = platform_users.role_id and r.key = 'super_admin'
    )
  );
