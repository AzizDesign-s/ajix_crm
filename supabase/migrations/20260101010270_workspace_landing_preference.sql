create table private.workspace_landing_preferences (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  route_key text not null check (route_key in ('my_day','my_tasks','leads','deals')),
  primary key (organization_id, user_id)
);

alter table private.workspace_landing_preferences enable row level security;
revoke all on private.workspace_landing_preferences from public, anon, authenticated;

create function public.workspace_landing_preference(
  p_org uuid, p_operation text, p_route_key text default null
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  route text;
  route_module text;
begin
  if actor is null or not exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_org and m.user_id = actor and m.status = 'active'
  ) or not coalesce(private.org_can_read(p_org), false) then
    perform private.forbid();
  end if;
  case p_operation
    when 'read' then
      select route_key into route from private.workspace_landing_preferences
      where organization_id = p_org and user_id = actor;
    when 'save' then
      route := p_route_key;
      if route is null or route not in ('dashboard','my_day','my_tasks','leads','deals') then
        raise exception 'Invalid workspace landing destination' using errcode = '22023';
      end if;
    else
      raise exception 'Invalid operation' using errcode = '22023';
  end case;
  if route is null or route = 'dashboard' then
    if p_operation = 'save' then
      delete from private.workspace_landing_preferences where organization_id = p_org and user_id = actor;
    end if;
    return 'dashboard';
  end if;
  route_module := case route when 'my_day' then 'activities' when 'my_tasks' then 'activities' else route end;
  if not coalesce(private.crm_allowed(p_org, route_module, route_module || '.read', false), false) then
    if p_operation = 'read' then
      return 'dashboard';
    end if;
    perform private.forbid();
  end if;
  if p_operation = 'save' then
    insert into private.workspace_landing_preferences (organization_id,user_id,route_key)
    values (p_org,actor,route)
    on conflict (organization_id,user_id) do update set route_key = excluded.route_key;
  end if;
  return route;
end;
$$;

revoke all on function public.workspace_landing_preference(uuid,text,text) from public, anon, authenticated;
grant execute on function public.workspace_landing_preference(uuid,text,text) to authenticated;
