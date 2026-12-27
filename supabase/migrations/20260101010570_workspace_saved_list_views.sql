create table private.workspace_saved_list_views (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  entity text not null check (entity in ('leads','contacts','companies','products')),
  settings jsonb not null check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 512),
  primary key (organization_id,user_id,entity)
);
alter table private.workspace_saved_list_views enable row level security;
revoke all on private.workspace_saved_list_views from public, anon, authenticated;

create function public.workspace_saved_list_view(p_org uuid, p_entity text, p_operation text, p_settings jsonb default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  sorts text[];
  allowed_filters jsonb;
  result jsonb;
begin
  case p_entity
    when 'leads' then
      sorts := array['created_at','full_name','score','priority','next_follow_up_at'];
      allowed_filters := '{"view":["active","converted","archived"],"priority":["low","medium","high","urgent"]}';
    when 'contacts' then
      sorts := array['created_at','full_name'];
      allowed_filters := '{}';
    when 'companies' then
      sorts := array['created_at','name','industry'];
      allowed_filters := '{"size":["1-10","11-50","51-200","201-500","501-1000","1000+"]}';
    when 'products' then
      sorts := array['name','created_at','sku'];
      allowed_filters := '{"type":["product","service"],"status":["active","inactive"]}';
    else
      perform private.forbid();
  end case;
  if actor is null or not exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_org and m.user_id = actor and m.status = 'active'
  ) or not coalesce(private.crm_allowed(p_org,p_entity,p_entity || '.read',false), false) then
    perform private.forbid();
  end if;

  case p_operation
    when 'read' then
      select settings into result from private.workspace_saved_list_views
      where organization_id=p_org and user_id=actor and entity=p_entity;
    when 'clear' then
      delete from private.workspace_saved_list_views where organization_id=p_org and user_id=actor and entity=p_entity;
    when 'save' then
      if p_settings is null or jsonb_typeof(p_settings) <> 'object' or octet_length(p_settings::text) > 512
        or not (p_settings ?& array['sort','direction','filters'])
        or p_settings - array['sort','direction','filters'] <> '{}'::jsonb
        or jsonb_typeof(p_settings->'filters') <> 'object'
        or jsonb_typeof(p_settings->'sort') not in ('string','null')
        or jsonb_typeof(p_settings->'direction') not in ('string','null')
        or (p_settings->>'sort' is not null and not (p_settings->>'sort' = any(sorts)))
        or (p_settings->>'direction' is not null and (p_settings->>'sort' is null or p_settings->>'direction' not in ('asc','desc')))
      then
        raise exception 'Invalid saved list settings' using errcode = '22023';
      end if;
      if exists (
        select 1 from jsonb_each(p_settings->'filters') as f(key, value)
        where jsonb_typeof(f.value) <> 'string' or not coalesce((allowed_filters->f.key) @> jsonb_build_array(f.value), false)
      ) then
        raise exception 'Invalid saved list filter' using errcode = '22023';
      end if;
      insert into private.workspace_saved_list_views (organization_id,user_id,entity,settings)
        values (p_org,actor,p_entity,p_settings)
        on conflict (organization_id,user_id,entity) do update set settings=excluded.settings;
      result := p_settings;
    else
      raise exception 'Invalid operation' using errcode = '22023';
  end case;
  return result;
end;
$$;
revoke all on function public.workspace_saved_list_view(uuid,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.workspace_saved_list_view(uuid,text,text,jsonb) to authenticated;
