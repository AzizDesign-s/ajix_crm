-- Batch 13 (local first; hosted application needs separate approval):
-- separate settings for each dashboard panel, and record form layouts with rules.

-- ---------------------------------------------------------------------------
-- 1. Saved dashboard layouts may hold each panel's measure, period, people, target and warning level
-- ---------------------------------------------------------------------------
create function private.workspace_dashboard_panel_option_valid(p_option jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
begin
  if jsonb_typeof(p_option) is distinct from 'object' then return false; end if;
  if p_option-array['title','chart','legend','metric','days','who','target','warn']<>'{}'::jsonb then return false; end if;
  if p_option ? 'title' and (jsonb_typeof(p_option->'title')<>'string' or char_length(p_option->>'title') not between 1 and 60) then return false; end if;
  if p_option ? 'chart' and coalesce(p_option->>'chart','') not in ('bar','stacked','line','donut','funnel','table') then return false; end if;
  if p_option ? 'legend' and jsonb_typeof(p_option->'legend')<>'boolean' then return false; end if;
  if p_option ? 'metric' and coalesce(p_option->>'metric','') not in ('count','value') then return false; end if;
  if p_option ? 'days' and (jsonb_typeof(p_option->'days')<>'number' or p_option->>'days' not in ('7','30','90','365')) then return false; end if;
  if p_option ? 'who' and (jsonb_typeof(p_option->'who')<>'string'
    or p_option->>'who' !~ '^(owner|team|department):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then return false; end if;
  if p_option ? 'target' then
    if jsonb_typeof(p_option->'target')<>'number' then return false; end if;
    if (p_option->>'target')::numeric<=0 or (p_option->>'target')::numeric>1000000000000 then return false; end if;
  end if;
  if p_option ? 'warn' then
    if jsonb_typeof(p_option->'warn')<>'number' or not (p_option ? 'target') then return false; end if;
    if (p_option->>'warn')::numeric not between 1 and 99 or (p_option->>'warn')::numeric<>trunc((p_option->>'warn')::numeric) then return false; end if;
  end if;
  return true;
end; $$;

create or replace function private.workspace_dashboard_layout_valid(p_layout jsonb,p_ids text[]) returns boolean
language plpgsql immutable set search_path='' as $$
declare ids text[]:=private.workspace_dashboard_panel_ids(p_ids);
begin
  if private.workspace_dashboard_layout_shape_valid(p_layout) is not true then return false; end if;
  if jsonb_array_length(p_layout->'order')>cardinality(ids) or jsonb_array_length(p_layout->'hidden')>cardinality(ids)
    or not (p_layout->'order')<@to_jsonb(ids) or not (p_layout->'hidden')<@to_jsonb(ids) then return false; end if;
  if p_layout ? 'wide' and (jsonb_array_length(p_layout->'wide')>cardinality(ids) or not (p_layout->'wide')<@to_jsonb(ids)) then return false; end if;
  return not (p_layout ? 'options') or not exists(select 1 from jsonb_each(p_layout->'options') o(key,value)
    where not (o.key=any(ids)) or private.workspace_dashboard_panel_option_valid(o.value) is not true);
end; $$;
revoke all on function private.workspace_dashboard_panel_option_valid(jsonb),private.workspace_dashboard_layout_valid(jsonb,text[])
  from public,anon,authenticated,service_role;

-- ---------------------------------------------------------------------------
-- 2. One dashboard panel for its own period and people
-- ---------------------------------------------------------------------------
-- Only narrows what the reader may already see: the same panel, field and record checks as the dashboard apply.
create function public.workspace_dashboard_panel(p_org uuid,p_panel text,p_from timestamptz,p_to timestamptz,p_who text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_kind text; v_id uuid; v_people uuid[]; v_found boolean; v_currency text; v_result jsonb;
  v_entity text:=case when p_panel in ('pipeline','won-trend') then 'deal' else 'lead' end;
begin
  if (select auth.uid()) is null or private.has_full_workspace_membership(p_org) is not true
    or p_panel is null or p_panel not in ('pipeline','won-trend','lead-status','lead-sources','lead-conversion')
    or (p_panel=any(private.workspace_dashboard_widget_ids(p_org))) is not true then perform private.forbid(); end if;
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_to<p_from or p_to-p_from>interval '366 days' then
    raise exception 'Invalid dashboard period.' using errcode='22023'; end if;
  if p_who is not null then
    if p_who !~ '^(owner|team|department):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Invalid panel filter.' using errcode='22023'; end if;
    if private.workspace_field_visible(p_org,v_entity,'owner_id') is not true then perform private.forbid(); end if;
    v_kind:=split_part(p_who,':',1); v_id:=split_part(p_who,':',2)::uuid;
    v_found:=case v_kind
      when 'owner' then exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=v_id)
      when 'team' then exists(select 1 from public.teams x where x.organization_id=p_org and x.id=v_id)
      else exists(select 1 from public.departments x where x.organization_id=p_org and x.id=v_id) end;
    if not v_found then raise exception 'Invalid panel filter.' using errcode='22023'; end if;
    -- Records count for the team or department their owner belongs to today.
    select coalesce(array_agg(m.user_id),'{}') into v_people from public.organization_memberships m
      where m.organization_id=p_org and case v_kind when 'owner' then m.user_id=v_id when 'team' then m.team_id=v_id else m.department_id=v_id end;
  end if;
  select btrim(o.currency) into v_currency from public.organizations o where o.id=p_org;

  if p_panel='pipeline' then
    select coalesce(jsonb_agg(jsonb_build_object('name',x.name,'count',x.n,'value',x.total) order by x.sort_order,x.name),'[]') into v_result from (
      select st.name,st.sort_order,count(d.id) n,coalesce(sum(d.value) filter(where d.currency=v_currency),0) total
      from public.pipeline_stages st join public.pipelines p on p.id=st.pipeline_id and p.is_default
      left join public.deals d on d.organization_id=p_org and d.stage_id=st.id and d.status='open' and d.deleted_at is null
        and (v_people is null or d.owner_id=any(v_people)) and private.crm_can(p_org,'deals','deals.read',d.owner_id,false)
      where st.organization_id=p_org and st.kind='open' group by st.id) x;
  elsif p_panel='won-trend' then
    select coalesce(jsonb_agg(jsonb_build_object('name',x.month,'count',x.n,'value',x.total) order by x.month),'[]') into v_result from (
      select to_char(date_trunc('month',d.won_at),'YYYY-MM') as month,count(*) n,coalesce(sum(d.value) filter(where d.currency=v_currency),0) total
      from public.deals d where d.organization_id=p_org and d.deleted_at is null and d.status='won'
        and d.won_at>=date_trunc('month',now())-interval '5 months'
        and (v_people is null or d.owner_id=any(v_people)) and private.crm_can(p_org,'deals','deals.read',d.owner_id,false)
      group by 1) x;
  elsif p_panel='lead-status' then
    select coalesce(jsonb_agg(jsonb_build_object('name',x.name,'count',x.n) order by x.sort_order,x.name),'[]') into v_result from (
      select s.name,s.sort_order,count(l.id) n from public.lead_statuses s
      left join public.leads l on l.organization_id=p_org and l.status_id=s.id and l.deleted_at is null and l.archived_at is null
        and (v_people is null or l.owner_id=any(v_people)) and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
      where s.organization_id=p_org and s.is_active group by s.id) x;
  elsif p_panel='lead-sources' then
    select coalesce(jsonb_agg(jsonb_build_object('name',x.name,'count',x.n,'converted',x.converted) order by x.n desc,x.name),'[]') into v_result from (
      select coalesce(src.name,'Unspecified') as name,count(*) n,count(*) filter(where l.converted_at is not null) converted
      from public.leads l left join public.lead_sources src on src.organization_id=l.organization_id and src.id=l.source_id
      where l.organization_id=p_org and l.deleted_at is null and l.created_at between p_from and p_to
        and (v_people is null or l.owner_id=any(v_people)) and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
      group by 1) x;
  else
    select jsonb_build_array(jsonb_build_object('name','leads','count',count(*),'converted',count(*) filter(where l.converted_at is not null))) into v_result
      from public.leads l where l.organization_id=p_org and l.deleted_at is null and l.created_at between p_from and p_to
        and (v_people is null or l.owner_id=any(v_people)) and private.crm_can(p_org,'leads','leads.read',l.owner_id,false);
  end if;
  return jsonb_build_object('rows',v_result);
end; $$;
revoke all on function public.workspace_dashboard_panel(uuid,text,timestamptz,timestamptz,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_dashboard_panel(uuid,text,timestamptz,timestamptz,text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Record form layouts: one for the workspace, and optionally one for each role
-- ---------------------------------------------------------------------------
create table private.workspace_record_layouts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  entity text not null check (entity in ('lead','contact','company','deal','product')),
  role_id uuid,
  layout jsonb not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (organization_id,id),
  foreign key (organization_id,role_id) references public.organization_roles(organization_id,id) on delete cascade
);
create unique index workspace_record_layouts_target on private.workspace_record_layouts
  (organization_id,entity,coalesce(role_id,'00000000-0000-0000-0000-000000000000'::uuid));
alter table private.workspace_record_layouts enable row level security;
revoke all on private.workspace_record_layouts from public,anon,authenticated,service_role;

create function private.record_layout_names_valid(p_names jsonb,p_max integer) returns boolean
language plpgsql immutable set search_path='' as $$
begin
  if jsonb_typeof(p_names) is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_names)>p_max then return false; end if;
  if exists(select 1 from jsonb_array_elements(p_names) e where jsonb_typeof(e)<>'string'
    or (e#>>'{}') !~ '^(custom_fields\.)?[a-z][a-z0-9_]{0,62}$') then return false; end if;
  return (select count(distinct e) from jsonb_array_elements(p_names) e)=jsonb_array_length(p_names);
end; $$;

create function private.record_layout_valid(p_layout jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare part jsonb; names jsonb:='[]'; item record;
begin
  if jsonb_typeof(p_layout) is distinct from 'object' or octet_length(p_layout::text)>16384
    or p_layout-array['sections','hidden','required','limits','rules']<>'{}'::jsonb
    or not (p_layout ?& array['sections','hidden','required','limits','rules']) then return false; end if;
  if jsonb_typeof(p_layout->'sections')<>'array' or jsonb_typeof(p_layout->'limits')<>'object' or jsonb_typeof(p_layout->'rules')<>'array' then return false; end if;
  if jsonb_array_length(p_layout->'sections')>12 or jsonb_array_length(p_layout->'rules')>20
    or private.record_layout_names_valid(p_layout->'hidden',80) is not true
    or private.record_layout_names_valid(p_layout->'required',80) is not true then return false; end if;
  -- A field cannot be required and hidden at the same time.
  if exists(select 1 from jsonb_array_elements(p_layout->'hidden') h join jsonb_array_elements(p_layout->'required') r on r=h) then return false; end if;
  for part in select * from jsonb_array_elements(p_layout->'sections') loop
    if jsonb_typeof(part)<>'object' or part-array['title','titleAr','fields']<>'{}'::jsonb
      or jsonb_typeof(part->'title') is distinct from 'string' or char_length(btrim(part->>'title')) not between 1 and 60
      or (part ? 'titleAr' and (jsonb_typeof(part->'titleAr')<>'string' or char_length(part->>'titleAr')>60))
      or private.record_layout_names_valid(part->'fields',80) is not true then return false; end if;
    names:=names||(part->'fields');
  end loop;
  if private.record_layout_names_valid(names,120) is not true then return false; end if;
  for item in select key,value from jsonb_each(p_layout->'limits') loop
    if private.record_layout_names_valid(jsonb_build_array(item.key),1) is not true or jsonb_typeof(item.value)<>'object'
      or item.value-array['min','max']<>'{}'::jsonb or item.value='{}'::jsonb
      or (item.value ? 'min' and jsonb_typeof(item.value->'min')<>'number')
      or (item.value ? 'max' and jsonb_typeof(item.value->'max')<>'number') then return false; end if;
    if (item.value->>'min')::numeric>(item.value->>'max')::numeric then return false; end if;
  end loop;
  for part in select * from jsonb_array_elements(p_layout->'rules') loop
    if jsonb_typeof(part)<>'object' or part-array['when','is','then','field']<>'{}'::jsonb
      or coalesce(part->>'then','') not in ('show','require')
      or private.record_layout_names_valid(jsonb_build_array(part->'when',part->'field'),2) is not true
      or jsonb_typeof(part->'is') is distinct from 'array' then return false; end if;
    if jsonb_array_length(part->'is')>30 or exists(select 1 from jsonb_array_elements(part->'is') v
      where jsonb_typeof(v)<>'string' or char_length(v#>>'{}') not between 1 and 200) then return false; end if;
  end loop;
  return true;
end; $$;
revoke all on function private.record_layout_names_valid(jsonb,integer),private.record_layout_valid(jsonb) from public,anon,authenticated,service_role;

create function public.workspace_record_layout(p_org uuid,p_entity text,p_operation text,p_role uuid default null,p_layout jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=(select auth.uid()); v_role uuid; v_module text;
begin
  v_module:=case p_entity when 'lead' then 'leads' when 'contact' then 'contacts' when 'company' then 'companies'
    when 'deal' then 'deals' when 'product' then 'products' end;
  if actor is null or v_module is null then perform private.forbid(); end if;
  select m.role_id into v_role from public.organization_memberships m
    where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;
  if p_operation='read' then
    if private.crm_allowed(p_org,v_module,v_module||'.read',false) is not true
      and private.crm_allowed(p_org,v_module,v_module||'.create',true) is not true then perform private.forbid(); end if;
    -- Without the customization module nobody could change a layout, so none is applied.
    if private.module_enabled(p_org,'customization') is not true then return null; end if;
    return (select l.layout from private.workspace_record_layouts l
      where l.organization_id=p_org and l.entity=p_entity and (l.role_id=v_role or l.role_id is null)
      order by l.role_id nulls last limit 1);
  end if;
  if private.crm_allowed(p_org,'customization','customization.manage',coalesce(p_operation,'')<>'list') is not true then perform private.forbid(); end if;
  if p_operation='list' then
    return jsonb_build_object(
      'layouts',coalesce((select jsonb_agg(jsonb_build_object('role',l.role_id,'layout',l.layout,'updatedAt',l.updated_at) order by l.role_id nulls first)
        from private.workspace_record_layouts l where l.organization_id=p_org and l.entity=p_entity),'[]'::jsonb),
      'roles',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',r.name) order by r.name,r.id)
        from public.organization_roles r where r.organization_id=p_org),'[]'::jsonb));
  end if;
  if p_operation is null or p_operation not in ('save','clear') then raise exception 'Invalid layout request.' using errcode='22023'; end if;
  if p_role is not null and not exists(select 1 from public.organization_roles r where r.organization_id=p_org and r.id=p_role) then perform private.forbid(); end if;
  if p_operation='clear' then
    delete from private.workspace_record_layouts l where l.organization_id=p_org and l.entity=p_entity and l.role_id is not distinct from p_role;
    if found then perform private.log_audit('organization',p_org,'record_layout.cleared','workspace_record_layouts',coalesce(p_role,p_org),null,jsonb_build_object('entity',p_entity)); end if;
    return null;
  end if;
  if private.record_layout_valid(p_layout) is not true then raise exception 'Invalid record layout.' using errcode='22023'; end if;
  insert into private.workspace_record_layouts(organization_id,entity,role_id,layout,updated_by) values(p_org,p_entity,p_role,p_layout,actor)
    on conflict(organization_id,entity,coalesce(role_id,'00000000-0000-0000-0000-000000000000'::uuid))
    do update set layout=excluded.layout,updated_by=excluded.updated_by,updated_at=now();
  perform private.log_audit('organization',p_org,'record_layout.saved','workspace_record_layouts',coalesce(p_role,p_org),null,
    jsonb_build_object('entity',p_entity,'sections',jsonb_array_length(p_layout->'sections'),'rules',jsonb_array_length(p_layout->'rules')));
  return p_layout;
end; $$;
revoke all on function public.workspace_record_layout(uuid,text,text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_record_layout(uuid,text,text,uuid,jsonb) to authenticated;
