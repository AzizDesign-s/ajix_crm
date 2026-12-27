-- Authorization ceiling, not activation. 10150's Full-only launch constraints
-- remain in place while membership-based side paths are migrated.
create function private.workspace_license_scope_ceiling(
  p_license text, p_permission text, p_granted public.record_scope
)
returns public.record_scope language sql immutable set search_path = '' as $$
  select case
    when p_granted is null then null
    when p_license = 'full' then p_granted
    when p_license = 'lite' and p_permission in ('activities.read','activities.update','calendar.read')
      then 'own'::public.record_scope
    -- Future customer permission keys; NOT the similarly named platform grants.
    when p_license = 'billing' and p_permission in ('workspace_billing.read','workspace_billing.request')
      then p_granted
    else null
  end;
$$;
revoke all on function private.workspace_license_scope_ceiling(text,text,public.record_scope)
  from public, anon, authenticated, service_role;

create or replace function private.permission_scope(p_org uuid, p_permission text)
returns public.record_scope language sql stable security definer set search_path = '' as $$
  select private.workspace_license_scope_ceiling(
    m.license_key,
    p_permission,
    case when m.license_key = 'full' and r.is_superuser then 'all'::public.record_scope else (
      select rp.scope from public.role_permissions rp
      where rp.role_id = m.role_id and rp.permission_key = p_permission
    ) end
  )
  from public.organization_memberships m
  join public.organization_roles r on r.id = m.role_id and r.organization_id = m.organization_id
  where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active';
$$;

