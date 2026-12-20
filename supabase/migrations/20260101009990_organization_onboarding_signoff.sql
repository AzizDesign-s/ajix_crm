-- Immutable, platform-only point-in-time handover records.
create table private.organization_onboarding_signoffs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  signed_at timestamptz not null default clock_timestamp(),
  signed_by uuid references auth.users(id) on delete set null,
  signer_name text
);
create index organization_onboarding_signoffs_org_idx on private.organization_onboarding_signoffs(organization_id, signed_at desc);
alter table private.organization_onboarding_signoffs enable row level security;
revoke all on private.organization_onboarding_signoffs from public, anon, authenticated;

create function public.platform_sign_off_onboarding(p_org uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_id uuid; v_status public.org_status; v_now timestamptz;
begin
  if not private.has_platform_permission('organizations.read')
    or not private.has_platform_permission('organizations.manage')
    or coalesce((select auth.jwt())->>'aal','') <> 'aal2' then perform private.forbid(); end if;

  -- Shares the organization lock used by onboarding task mutations. Lock the
  -- qualifying subscription, owner membership and role until sign-off commits.
  select status into v_status from public.organizations where id = p_org for update;
  if not found or v_status <> 'active' then return 'workspace'; end if;
  perform 1 from public.organization_memberships m
    join public.organization_roles r on r.id = m.role_id and r.organization_id = m.organization_id
    where m.organization_id = p_org and m.status = 'active' and r.key = 'org_admin' and r.is_system
    limit 1 for share of m, r;
  if not found then return 'owner'; end if;

  -- Use the most recent non-terminal subscription, not a historical eligible row.
  v_now := clock_timestamp();
  perform 1 from (
    select s.status, s.trial_ends_at, s.current_period_start, s.current_period_end
    from public.subscriptions s where s.organization_id = p_org
      and s.status in ('active', 'trialing', 'grace', 'suspended')
    order by s.created_at desc, s.id desc limit 1 for share
  ) s where (s.current_period_start is null or s.current_period_start <= v_now)
    and ((s.status = 'active' and s.current_period_end > v_now)
      or (s.status = 'trialing' and s.trial_ends_at > v_now));
  if not found then return 'subscription'; end if;
  if exists (select 1 from private.organization_onboarding_tasks where organization_id = p_org and status = 'open')
    then return 'tasks'; end if;

  insert into private.organization_onboarding_signoffs(organization_id, signed_by, signer_name)
    values (p_org, v_actor, (select left(nullif(btrim(full_name), ''), 120) from public.profiles where id = v_actor))
    returning id into v_id;
  perform private.log_audit('platform', p_org, 'organization.onboarding_signed_off',
    'organization_onboarding_signoff', v_id, 'Onboarding handover signed off');
  return 'signed';
end;
$$;
revoke all on function public.platform_sign_off_onboarding(uuid) from public, anon, authenticated;
grant execute on function public.platform_sign_off_onboarding(uuid) to authenticated;

create or replace function public.platform_onboarding_tasks(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_staff jsonb;
begin
  if not private.has_platform_permission('organizations.read') then
    perform private.forbid();
  end if;
  if not exists (select 1 from public.organizations where id = p_org) then
    return null;
  end if;
  if private.has_platform_permission('organizations.manage') then
    select coalesce(jsonb_agg(jsonb_build_object('id', u.user_id, 'name', nullif(btrim(p.full_name), '')) order by p.full_name, u.user_id), '[]')
    into v_staff from public.platform_users u left join public.profiles p on p.id = u.user_id where u.status = 'active';
  end if;
  return jsonb_build_object('staff', v_staff, 'signoffs', (
    select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'name', h.signer_name, 'at', h.signed_at) order by h.signed_at desc, h.id desc), '[]')
    from (select id, signer_name, signed_at from private.organization_onboarding_signoffs
      where organization_id = p_org order by signed_at desc, id desc limit 10) h
  ), 'tasks', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'label', t.label, 'status', t.status, 'assignee', t.assignee_id,
      'assigneeName', nullif(btrim(p.full_name), ''), 'assigneeActive', coalesce(u.status = 'active', false)
    ) order by (t.status = 'done'), t.updated_at desc, t.id), '[]')
    from private.organization_onboarding_tasks t
    left join public.platform_users u on u.user_id = t.assignee_id
    left join public.profiles p on p.id = t.assignee_id
    where t.organization_id = p_org
  ));
end;
$$;
