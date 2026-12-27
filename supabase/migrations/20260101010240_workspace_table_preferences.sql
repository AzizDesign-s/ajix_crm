create table private.workspace_table_preferences (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  entity text not null check (entity in ('leads','contacts','companies','products')),
  layout jsonb not null,
  primary key (organization_id, user_id, entity)
);
alter table private.workspace_table_preferences enable row level security;
revoke all on private.workspace_table_preferences from public, anon, authenticated;

create function public.workspace_table_preference(
  p_org uuid, p_entity text, p_operation text, p_layout jsonb default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  ids text[];
  result jsonb;
begin
  ids := case p_entity
    when 'leads' then array['contact','status_name','source_name','priority','score','estimated_value','owner_name','next_follow_up_at','created_at']
    when 'contacts' then array['company_name','email','phone','owner_name','created_at']
    when 'companies' then array['industry','segment','size_range','contacts_count','annual_revenue','owner_name']
    when 'products' then array['sku','item_type','unit_price','unit','tax_label','status']
  end;
  if ids is null or actor is null
    or not exists (
      select 1 from public.organization_memberships m
      where m.organization_id = p_org and m.user_id = actor and m.status = 'active'
    )
    or not private.crm_allowed(p_org,p_entity,p_entity || '.read',false) then
    perform private.forbid();
  end if;
  case p_operation
    when 'read' then
      select layout into result from private.workspace_table_preferences
      where organization_id = p_org and user_id = actor and entity = p_entity;
    when 'clear' then
      delete from private.workspace_table_preferences
      where organization_id = p_org and user_id = actor and entity = p_entity;
    when 'save' then
      if p_layout is null or octet_length(p_layout::text) > 2048 or jsonb_typeof(p_layout) <> 'object' then
        raise exception 'Invalid table layout' using errcode = '22023';
      end if;
      if (p_layout - array['order','hidden','density']) <> '{}'::jsonb
        or not (p_layout ?& array['order','hidden','density'])
        or jsonb_typeof(p_layout->'order') <> 'array'
        or jsonb_typeof(p_layout->'hidden') <> 'array'
        or coalesce(p_layout->>'density','') not in ('compact','comfortable','spacious') then
        raise exception 'Invalid table layout' using errcode = '22023';
      end if;
      if jsonb_array_length(p_layout->'order') > cardinality(ids)
        or jsonb_array_length(p_layout->'hidden') > cardinality(ids)
        or not ((p_layout->'order') <@ to_jsonb(ids))
        or not ((p_layout->'hidden') <@ to_jsonb(ids)) then
        raise exception 'Invalid table columns' using errcode = '22023';
      end if;
      insert into private.workspace_table_preferences (organization_id,user_id,entity,layout)
      values (p_org, actor, p_entity, p_layout)
      on conflict (organization_id,user_id,entity) do update set layout = excluded.layout;
      result := p_layout;
    else
      raise exception 'Invalid operation' using errcode = '22023';
  end case;
  return coalesce(result,'null'::jsonb);
end;
$$;

revoke all on function public.workspace_table_preference(uuid,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.workspace_table_preference(uuid,text,text,jsonb) to authenticated;
