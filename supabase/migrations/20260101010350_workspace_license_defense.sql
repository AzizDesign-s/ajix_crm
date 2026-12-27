-- Secondary customer paths stay Full-only until the restricted portals have end-to-end policies. No activation changes.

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
    where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active' and m.license_key = 'full'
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

create or replace function public.my_access_summary()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id', u.id,
    'email', u.email,
    'full_name', p.full_name,
    'locale', p.locale,
    'theme', p.theme,
    'aal', coalesce((select auth.jwt()) ->> 'aal', 'aal1'),
    'platform', (
      select jsonb_build_object('role_key', r.key, 'role_name', r.name, 'status', pu.status, 'mfa_required', pu.mfa_required,
        'permissions', coalesce((select jsonb_agg(rp.permission_key) from public.platform_role_permissions rp where rp.role_id = r.id), '[]'::jsonb))
      from public.platform_users pu join public.platform_roles r on r.id = pu.role_id
      where pu.user_id = u.id
    ),
    'organizations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'name', o.name, 'slug', o.slug, 'status', o.status, 'role_name', r.name,
        'membership_status', m.status, 'access_level', private.org_access_level(o.id)
      ) order by o.name)
      from public.organization_memberships m
      join public.organizations o on o.id = m.organization_id
      join public.organization_roles r on r.id = m.role_id
      where m.user_id = u.id and m.status <> 'invited' and m.license_key = 'full'
    ), '[]'::jsonb)
  )
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = (select auth.uid())
$$;

create or replace function public.get_workspace_context(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_level text := private.org_access_level(p_org);
  v_m public.organization_memberships%rowtype;
  v_role public.organization_roles%rowtype;
  v_org public.organizations%rowtype;
  v_sub jsonb;
begin
  select * into v_m from public.organization_memberships m where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.license_key = 'full';
  select * into v_org from public.organizations o where o.id = p_org;
  if v_m.id is null or v_org.id is null then
    return jsonb_build_object('access_level', 'none', 'reason', 'not_member');
  end if;
  if v_level = 'none' then
    return jsonb_build_object('access_level', 'none',
      'reason', case when v_m.status <> 'active' then 'membership_' || v_m.status
                     when v_org.status in ('suspended', 'archived') then 'organization_' || v_org.status
                     else 'subscription_inactive' end,
      'organization', jsonb_build_object('id', v_org.id, 'name', v_org.name));
  end if;
  select * into v_role from public.organization_roles r where r.id = v_m.role_id;

  select jsonb_build_object(
    'status', s.status, 'billing_cycle', s.billing_cycle, 'trial_ends_at', s.trial_ends_at, 'current_period_end', s.current_period_end,
    'grace_ends_at', s.grace_ends_at, 'user_limit', s.user_limit, 'storage_limit_mb', s.storage_limit_mb,
    'package_name', pk.name, 'package_version', pv.version,
    'seats_used', (select count(*) from public.organization_memberships mm where mm.organization_id = p_org and mm.status = 'active'))
  into v_sub
  from public.subscriptions s
  join public.package_versions pv on pv.id = s.package_version_id
  join public.packages pk on pk.id = pv.package_id
  where s.organization_id = p_org
  order by (s.status in ('trialing', 'active', 'grace', 'suspended')) desc, s.created_at desc
  limit 1;

  return jsonb_build_object(
    'access_level', v_level,
    'organization', jsonb_build_object('id', v_org.id, 'name', v_org.name, 'slug', v_org.slug, 'status', v_org.status,
      'timezone', v_org.timezone, 'currency', v_org.currency, 'default_locale', v_org.default_locale, 'branding', v_org.branding,
      'country', v_org.country, 'storage_used_bytes', v_org.storage_used_bytes),
    'membership', jsonb_build_object('id', v_m.id, 'team_id', v_m.team_id, 'department_id', v_m.department_id, 'job_title', v_m.job_title),
    'role', jsonb_build_object('id', v_role.id, 'key', v_role.key, 'name', v_role.name, 'is_superuser', v_role.is_superuser, 'rank', v_role.rank),
    'permissions', case when v_role.is_superuser then
        (select jsonb_object_agg(p.key, 'all') from public.permissions p)
      else coalesce((select jsonb_object_agg(rp.permission_key, rp.scope) from public.role_permissions rp where rp.role_id = v_role.id), '{}'::jsonb) end,
    'field_permissions', coalesce((select jsonb_agg(jsonb_build_object('entity', f.entity, 'field', f.field, 'access', f.access))
      from public.field_permissions f where f.role_id = v_role.id and not v_role.is_superuser), '[]'::jsonb),
    'modules', coalesce((select jsonb_agg(m.key order by m.sort_order) from public.modules m where private.module_enabled(p_org, m.key)), '[]'::jsonb),
    'settings', (select to_jsonb(s) - 'organization_id' from public.organization_settings s where s.organization_id = p_org),
    'subscription', v_sub
  );
end;
$$;

create or replace function private.shares_active_membership_with_profile(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_memberships mine
    join public.organization_memberships theirs on theirs.organization_id = mine.organization_id
    where mine.user_id = (select auth.uid())
      and mine.status = 'active' and mine.license_key = 'full' and theirs.license_key = 'full'
      and theirs.user_id = p_profile_id
  )
$$;

-- Personal settings may still be owned by a suspended/deactivated Full
-- member; do not change those existing cleanup semantics.
create function private.has_full_workspace_membership(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.license_key = 'full'
  );
$$;
revoke all on function private.has_full_workspace_membership(uuid) from public,anon,authenticated,service_role;
grant execute on function private.has_full_workspace_membership(uuid) to authenticated;

alter policy organization_memberships_select on public.organization_memberships
  using ((user_id = (select auth.uid()) and license_key = 'full')
    or private.is_org_member(organization_id) or private.has_platform_permission('organizations.read'));

alter policy saved_views_write on public.saved_views
  using (user_id = (select auth.uid()) and private.has_full_workspace_membership(organization_id))
  with check (user_id = (select auth.uid()) and private.org_can_read(organization_id));
alter policy favorites_own on public.favorites
  using (user_id = (select auth.uid()) and private.has_full_workspace_membership(organization_id))
  with check (user_id = (select auth.uid()) and private.org_can_read(organization_id));
alter policy recently_viewed_own on public.recently_viewed
  using (user_id = (select auth.uid()) and private.has_full_workspace_membership(organization_id))
  with check (user_id = (select auth.uid()) and private.org_can_read(organization_id));
alter policy notification_preferences_own on public.notification_preferences
  using (user_id = (select auth.uid()) and private.has_full_workspace_membership(organization_id))
  with check (user_id = (select auth.uid()) and private.org_can_read(organization_id));

alter policy crm_files_delete on storage.objects
  using (bucket_id = 'crm-files' and exists (
    select 1 from public.attachments a where a.storage_path = name
      and private.has_full_workspace_membership(a.organization_id)
      and (a.owner_id = (select auth.uid()) or private.has_permission(a.organization_id, 'settings.manage'))
  ));

