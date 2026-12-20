-- Route all application staff lifecycle changes through the same protected RPC.
revoke update on public.platform_users from authenticated;
revoke update (role_id, status, mfa_required, deactivated_at) on public.platform_users from authenticated;
drop policy if exists platform_users_update on public.platform_users;
drop policy if exists platform_users_protect_existing_super_admin on public.platform_users;

create function public.update_platform_staff_access(
  p_user uuid, p_role uuid default null, p_status text default null, p_mfa boolean default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  current_user_row public.platform_users%rowtype;
  destination_role uuid;
  is_full_access boolean;
begin
  if not private.has_platform_permission('platform_users.manage')
     or coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2'
     or p_user is null or p_user = (select auth.uid()) then
    perform private.forbid();
  end if;
  if (p_status is not null and p_status not in ('active', 'deactivated'))
     or (p_status is null and p_mfa is null and p_role is null) then
    raise exception 'Invalid staff access change' using errcode = '22023';
  end if;

  -- Resolve policy against the currently locked target, not a stale UI role.
  select * into current_user_row from public.platform_users where user_id = p_user for update;
  if not found then raise exception 'Platform staff not found' using errcode = 'P0002'; end if;
  if current_user_row.status = 'invited' then
    raise exception 'Pending staff must accept their invitation first' using errcode = '22023';
  end if;
  destination_role := coalesce(p_role, current_user_row.role_id);
  if not exists (select 1 from public.platform_roles where id = destination_role) then
    raise exception 'Platform role not found' using errcode = '22023';
  end if;

  is_full_access := private.has_platform_permission('platform.all');
  if not is_full_access and (
      p_mfa is not null
      or exists (select 1 from public.platform_roles r where r.id in (current_user_row.role_id, destination_role) and r.key = 'super_admin')
      or exists (
        select 1 from public.platform_role_permissions rp
        where rp.role_id in (current_user_row.role_id, destination_role)
          and not private.has_platform_permission(rp.permission_key)
      )
  ) then perform private.forbid(); end if;

  if exists (select 1 from public.platform_roles where id = destination_role and key = 'super_admin')
     and not coalesce(p_mfa, current_user_row.mfa_required) then
    raise exception 'Super Admin requires MFA' using errcode = '22023';
  end if;

  -- The existing last-active-admin trigger and platform audit trigger also run.
  update public.platform_users
    set role_id = destination_role,
        status = coalesce(p_status, status),
        mfa_required = coalesce(p_mfa, mfa_required),
        deactivated_at = case
          when p_status = 'deactivated' and status <> 'deactivated' then now()
          when p_status = 'active' then null
          else deactivated_at
        end
    where user_id = p_user
      and (role_id, status, mfa_required)
          is distinct from (destination_role, coalesce(p_status, status), coalesce(p_mfa, mfa_required));
  return p_user;
end;
$$;
revoke all on function public.update_platform_staff_access(uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.update_platform_staff_access(uuid, uuid, text, boolean) to authenticated;
