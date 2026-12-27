-- Personalized workspace landing choices use exact current Full membership, module and route permissions.
-- Stored dashboard defaults remain an absent row; preserve all earlier valid preferences.
alter table private.workspace_landing_preferences drop constraint workspace_landing_preferences_route_key_check;
alter table private.workspace_landing_preferences add constraint workspace_landing_preferences_route_key_check
  check (route_key in ('audit','marketing','my_day','my_tasks','quotations','approvals','reports','leads','deals','contacts','companies','products','calendar','communication','team','roles','settings','profile'));

create or replace function public.workspace_landing_preference(p_org uuid,p_operation text,p_route_key text default null)
returns text language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); route text; all_routes text[]; available_routes text[];
begin
  if actor is null or not exists (
    select 1 from public.organization_memberships m
    where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full'
  ) or not coalesce(private.org_can_read(p_org),false) then perform private.forbid(); end if;

  -- Keep the ordered fixed route keys in sync with the application landing metadata.
  -- This selects pages only; it grants no record or field permissions.
  select array_agg(v.route_key order by v.priority),
         array_agg(v.route_key order by v.priority) filter (
           where v.permission_key is null or coalesce(private.crm_allowed(p_org,v.module_key,v.permission_key,false),false)
         )
    into all_routes,available_routes
    from (values
      (1,'dashboard','dashboard','dashboard.read'),
      (2,'audit','settings','audit.read'),
      (3,'marketing','marketing','marketing.read'),
      (4,'my_day','activities','activities.read'),
      (5,'my_tasks','activities','activities.read'),
      (6,'quotations','quotations','quotations.read'),
      (7,'approvals','quotations','quotations.read'),
      (8,'reports','reports','reports.read'),
      (9,'leads','leads','leads.read'),
      (10,'deals','deals','deals.read'),
      (11,'contacts','contacts','contacts.read'),
      (12,'companies','companies','companies.read'),
      (13,'products','products','products.read'),
      (14,'calendar','calendar','calendar.read'),
      (15,'communication','communication','communication.read'),
      (16,'team','team','team.read'),
      (17,'roles','roles','roles.read'),
      (18,'settings','settings','settings.manage'),
      (19,'profile',null,null)
    ) v(priority,route_key,module_key,permission_key);

  case p_operation
    when 'read' then
      select route_key into route from private.workspace_landing_preferences
      where organization_id=p_org and user_id=actor;
      if route is null or not (route=any(available_routes)) then return available_routes[1]; end if;
    when 'save' then
      route:=p_route_key;
      if route is null or not (route=any(all_routes)) then
        raise exception 'Invalid workspace landing destination' using errcode='22023'; end if;
      if not (route=any(available_routes)) then perform private.forbid(); end if;
      if route='dashboard' then
        delete from private.workspace_landing_preferences where organization_id=p_org and user_id=actor;
      else
        insert into private.workspace_landing_preferences(organization_id,user_id,route_key)
        values(p_org,actor,route)
        on conflict(organization_id,user_id) do update set route_key=excluded.route_key;
      end if;
    else raise exception 'Invalid operation' using errcode='22023';
  end case;
  return route;
end; $$;

revoke all on function public.workspace_landing_preference(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_landing_preference(uuid,text,text) to authenticated;
