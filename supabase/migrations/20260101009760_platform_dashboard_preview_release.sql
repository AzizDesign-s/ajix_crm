-- Contained, off-by-default release: one workspace dashboard notice, not module entitlement.
create table private.dashboard_preview_release (
  singleton boolean primary key default true check (singleton),
  mode text not null default 'off' check (mode in ('off','all','allowlist')),
  targets uuid[] not null default '{}',
  previous_mode text check (previous_mode in ('off','all','allowlist')),
  previous_targets uuid[] not null default '{}',
  revision int not null default 0,
  changed_by uuid,
  changed_at timestamptz
);
alter table private.dashboard_preview_release enable row level security;
revoke all on table private.dashboard_preview_release from public, anon, authenticated;
insert into private.dashboard_preview_release (singleton) values (true);

create function public.read_dashboard_preview_release() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
  if not private.has_platform_permission('settings.manage') then perform private.forbid(); end if;
  select jsonb_build_object(
    'mode', p.mode, 'targets', p.targets, 'previous_mode', p.previous_mode,
    'previous_targets', p.previous_targets, 'revision', p.revision,
    'changed_by', p.changed_by, 'changed_at', p.changed_at,
    'registry', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.key)
      from (select key, is_enabled from public.feature_flags order by key limit 100) r
    ), '[]'::jsonb)
  ) into strict result from private.dashboard_preview_release p where p.singleton;
  return result;
end;
$$;

create function public.workspace_dashboard_preview_enabled(p_org uuid) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_org_member(p_org) then return false; end if;
  return coalesce((select mode = 'all' or (mode = 'allowlist' and p_org = any(targets))
    from private.dashboard_preview_release where singleton), false);
end;
$$;

create function public.set_dashboard_preview_release(
  p_revision int, p_mode text, p_targets uuid[], p_rollback boolean, p_confirm boolean
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  existing private.dashboard_preview_release%rowtype;
  next_mode text;
  next_targets uuid[];
begin
  if not private.has_platform_permission('settings.manage')
     or coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    perform private.forbid();
  end if;

  select * into strict existing from private.dashboard_preview_release where singleton for update;
  if p_revision is distinct from existing.revision then
    raise exception 'Release policy has changed. Refresh and try again.' using errcode = '40001';
  end if;
  if p_rollback is true then
    if existing.previous_mode is null then
      raise exception 'No earlier release policy.' using errcode = '22023';
    end if;
    next_mode := existing.previous_mode;
    next_targets := existing.previous_targets;
  else
    next_mode := p_mode;
    next_targets := coalesce(p_targets, '{}'::uuid[]);
  end if;

  if (p_rollback is true or next_mode = 'all') and p_confirm is distinct from true then
    raise exception 'Explicit confirmation required.' using errcode = '22023';
  end if;
  if next_mode is null or next_mode not in ('off','all','allowlist') then
    raise exception 'Invalid release mode.' using errcode = '22023';
  end if;
  if next_mode <> 'allowlist' then
    next_targets := '{}'::uuid[];
  else
    if cardinality(next_targets) not between 1 and 50 or array_ndims(next_targets) is distinct from 1 then
      raise exception 'Select 1 to 50 organizations.' using errcode = '22023';
    end if;
    select array_agg(distinct x.id order by x.id) into next_targets from unnest(next_targets) x(id);
    if exists(select 1 from unnest(next_targets) x(id)
      where x.id is null or not exists (select 1 from public.organizations o where o.id = x.id)) then
      raise exception 'One or more organizations do not exist.' using errcode = '22023';
    end if;
  end if;

  if next_mode = existing.mode and next_targets = existing.targets then return; end if;

  update private.dashboard_preview_release
  set mode = next_mode, targets = next_targets, previous_mode = existing.mode,
    previous_targets = existing.targets, revision = existing.revision + 1,
    changed_by = (select auth.uid()), changed_at = statement_timestamp()
  where singleton;

  insert into public.audit_logs (scope, actor_id, actor_type, action, entity_type, changes)
  values ('platform', (select auth.uid()), 'platform',
    case when p_rollback is true then 'release.dashboard_preview.rollback' else 'release.dashboard_preview.update' end,
    'dashboard_preview_release',
    jsonb_build_object('mode', next_mode, 'prior_mode', existing.mode, 'target_count', cardinality(next_targets)));
end;
$$;

revoke all on function public.read_dashboard_preview_release() from public, anon, authenticated;
revoke all on function public.workspace_dashboard_preview_enabled(uuid) from public, anon, authenticated;
revoke all on function public.set_dashboard_preview_release(int,text,uuid[],boolean,boolean) from public, anon, authenticated;
grant execute on function public.read_dashboard_preview_release() to authenticated;
grant execute on function public.workspace_dashboard_preview_enabled(uuid) to authenticated;
grant execute on function public.set_dashboard_preview_release(int,text,uuid[],boolean,boolean) to authenticated;
