-- Dormant restricted Lite path. Existing Full-only activation checks are not altered.
create table private.workspace_lite_assignment_grants(
  membership_id uuid primary key references public.organization_memberships(id) on delete cascade,
  can_update_status boolean not null default false,
  granted_by uuid not null,
  granted_at timestamptz not null default statement_timestamp()
);
alter table private.workspace_lite_assignment_grants enable row level security;
revoke all on private.workspace_lite_assignment_grants from public,anon,authenticated,service_role;

create function private.require_workspace_lite_tasks(p_org uuid,p_write boolean) returns void
language plpgsql stable security definer set search_path='' as $$
begin
  if coalesce((select auth.jwt())->>'aal','') <> 'aal2'
    or private.permission_scope(p_org,'activities.read') is distinct from 'own'::public.record_scope
    or not private.module_enabled(p_org,'activities')
    or not exists (
      select 1 from public.organization_memberships m
      join private.workspace_lite_assignment_grants g on g.membership_id=m.id
      join public.organizations o on o.id=m.organization_id
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
        and m.license_key='lite' and o.status='active' and (not p_write or g.can_update_status)
    )
    or not exists (
      select 1 from public.subscriptions s where s.organization_id=p_org
      and s.status in ('active','trialing','grace') and (
        not p_write or s.status='active'
        or (s.status='trialing' and (s.trial_ends_at is null or s.trial_ends_at>statement_timestamp()))
        or (s.status='grace' and (s.grace_ends_at is null or s.grace_ends_at>statement_timestamp()))
      )
    )
    or (p_write and private.permission_scope(p_org,'activities.update') is distinct from 'own'::public.record_scope)
  then perform private.forbid(); end if;
end;
$$;
revoke all on function private.require_workspace_lite_tasks(uuid,boolean) from public,anon,authenticated,service_role;

create function public.workspace_lite_assigned_tasks(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_workspace_lite_tasks(p_org,false);
  return (
    select coalesce(jsonb_agg(to_jsonb(x)
      order by (x.status='completed'),x.due_at nulls last,x.id),'[]'::jsonb)
    from (
      select a.id,a.status,a.priority,a.due_at,a.completed_at
      from public.activities a
      where a.organization_id=p_org and a.owner_id=(select auth.uid()) and a.type='task'
        and a.deleted_at is null and a.status in ('open','in_progress','completed')
      order by (a.status='completed'),a.due_at nulls last,a.id limit 30
    ) x
  );
end;
$$;

create function public.set_workspace_lite_task_status(
  p_org uuid,p_task uuid,p_expected text,p_status text
) returns text language plpgsql security definer set search_path='' as $$
begin
  if p_expected is null or p_expected not in ('open','in_progress')
    or p_status is null or p_status not in ('in_progress','completed')
    or p_expected=p_status then raise exception 'Unsupported task status transition.' using errcode='22023'; end if;
  perform private.require_workspace_lite_tasks(p_org,true);
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
  -- Keep membership and the explicit grant stable across the write, without waiting
  -- behind a competing change that may already hold a row and need the same org lock.
  begin
    perform 1 from public.organization_memberships m
      join private.workspace_lite_assignment_grants g on g.membership_id=m.id
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
        and m.license_key='lite' and g.can_update_status for share of m,g nowait;
    if not found then perform private.forbid(); end if;
    perform 1 from public.organizations o where o.id=p_org and o.status='active' for share nowait;
    if not found then perform private.forbid(); end if;
    perform 1 from public.subscriptions s where s.organization_id=p_org and s.status in('active','trialing','grace')
      for share nowait;
    if not found then perform private.forbid(); end if;
  exception when lock_not_available then return 'conflict';
  end;
  perform private.require_workspace_lite_tasks(p_org,true);

  update public.activities a set status=p_status,
    completed_at=case when p_status='completed' then statement_timestamp() end,
    completed_by=case when p_status='completed' then (select auth.uid()) end
  where a.id=p_task and a.organization_id=p_org and a.owner_id=(select auth.uid())
    and a.type='task' and a.deleted_at is null and a.status=p_expected;
  if not found then return 'conflict'; end if;
  perform private.log_audit('organization',p_org,'lite_task.status_changed','activities',p_task,null,
    jsonb_build_object('from',p_expected,'to',p_status));
  return 'updated';
end;
$$;

revoke all on function public.workspace_lite_assigned_tasks(uuid),public.set_workspace_lite_task_status(uuid,uuid,text,text)
from public,anon,authenticated,service_role;
grant execute on function public.workspace_lite_assigned_tasks(uuid), public.set_workspace_lite_task_status(uuid,uuid,text,text) to authenticated;
