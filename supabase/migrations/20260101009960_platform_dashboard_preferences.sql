-- Per-account dashboard visibility only. No saved-list or dashboard data permissions change.
create table private.platform_dashboard_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null default 0,
  hidden text[] not null default '{}' check (
    cardinality(hidden) <= 4 and array_position(hidden, null) is null
    and hidden <@ array['charts','period','actions','details']::text[]
  )
);
alter table private.platform_dashboard_preferences enable row level security;
revoke all on private.platform_dashboard_preferences from public, anon, authenticated;

create function public.read_platform_dashboard_preferences()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not private.has_platform_permission('dashboard.read') then perform private.forbid(); end if;
  select jsonb_build_object('revision',p.revision,'hidden',p.hidden) into result
  from private.platform_dashboard_preferences p where p.user_id=(select auth.uid());
  return coalesce(result,'{"revision":0,"hidden":[]}'::jsonb);
end;
$$;

create function public.save_platform_dashboard_preferences(p_revision integer,p_hidden text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_platform_permission('dashboard.read') then perform private.forbid(); end if;
  if p_revision is null or p_revision < 0 or p_hidden is null
    or cardinality(p_hidden) > 4 or array_position(p_hidden,null) is not null
    or not (p_hidden <@ array['charts','period','actions','details']::text[])
    or cardinality(p_hidden) <> (select count(distinct item) from unnest(p_hidden) as v(item))
  then perform private.fail('Invalid dashboard preferences.'); end if;
  insert into private.platform_dashboard_preferences(user_id) values ((select auth.uid())) on conflict do nothing;
  update private.platform_dashboard_preferences p set hidden=p_hidden,revision=p.revision+1
  where p.user_id=(select auth.uid()) and p.revision=p_revision;
  if not found then raise exception 'Dashboard preferences have changed.' using errcode='40001'; end if;
  return jsonb_build_object('revision',p_revision+1,'hidden',p_hidden);
end;
$$;

revoke all on function public.read_platform_dashboard_preferences(), public.save_platform_dashboard_preferences(integer,text[]) from public,anon,authenticated;
grant execute on function public.read_platform_dashboard_preferences(), public.save_platform_dashboard_preferences(integer,text[]) to authenticated;
