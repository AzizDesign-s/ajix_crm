-- Platform-only onboarding tasks; no direct API table access.
create table private.organization_onboarding_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 120),
  assignee_id uuid references public.platform_users(user_id) on delete set null,
  status text not null default 'open' check (status in ('open', 'done')),
  updated_at timestamptz not null default now()
);
create index organization_onboarding_tasks_org_idx on private.organization_onboarding_tasks(organization_id);
alter table private.organization_onboarding_tasks enable row level security;
revoke all on private.organization_onboarding_tasks from public, anon, authenticated;

create function public.platform_onboarding_tasks(p_org uuid)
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
  return jsonb_build_object('staff', v_staff, 'tasks', (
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

create function public.platform_save_onboarding_task(
  p_org uuid, p_id uuid, p_label text, p_status text, p_assignee uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.has_platform_permission('organizations.read') or not private.has_platform_permission('organizations.manage') then
    perform private.forbid();
  end if;
  if p_label is null or char_length(btrim(p_label)) not between 1 and 120
    or p_status is null or p_status not in ('open', 'done') or p_assignee is null then
    raise exception 'Invalid onboarding task' using errcode = '22023';
  end if;
  -- Lock the workspace to make the per-workspace task limit race-safe.
  perform 1 from public.organizations where id = p_org for update;
  if not found then raise exception 'Workspace not found' using errcode = 'P0002'; end if;
  perform 1 from public.platform_users where user_id = p_assignee and status = 'active' for share;
  if not found then raise exception 'Assignee is not active platform staff' using errcode = '22023'; end if;
  if p_id is null then
    if (select count(*) from private.organization_onboarding_tasks where organization_id = p_org) >= 100 then
      raise exception 'Workspace task limit reached' using errcode = '22023';
    end if;
    insert into private.organization_onboarding_tasks (organization_id, label, assignee_id, status)
      values (p_org, btrim(p_label), p_assignee, p_status) returning id into v_id;
  else
    update private.organization_onboarding_tasks set label = btrim(p_label), assignee_id = p_assignee,
      status = p_status, updated_at = now() where id = p_id and organization_id = p_org returning id into v_id;
    if not found then raise exception 'Task not found' using errcode = 'P0002'; end if;
  end if;
  perform private.log_audit('platform', p_org, case when p_id is null then 'create' else 'update' end,
    'organization_onboarding_task', v_id, 'Workspace onboarding task saved');
  return v_id;
end;
$$;
revoke execute on function public.platform_onboarding_tasks(uuid) from public, anon;
revoke execute on function public.platform_save_onboarding_task(uuid, uuid, text, text, uuid) from public, anon;
grant execute on function public.platform_onboarding_tasks(uuid) to authenticated;
grant execute on function public.platform_save_onboarding_task(uuid, uuid, text, text, uuid) to authenticated;
