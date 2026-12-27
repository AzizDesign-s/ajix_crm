-- Organization default for Leads column display; not permissions or saved filters.
create table private.workspace_lead_table_defaults (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  layout jsonb not null check (jsonb_typeof(layout)='object' and octet_length(layout::text)<=1024)
);
alter table private.workspace_lead_table_defaults enable row level security;
revoke all on private.workspace_lead_table_defaults from public,anon,authenticated,service_role;

create function public.workspace_lead_table_default(p_org uuid,p_operation text,p_layout jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := (select auth.uid());
  permitted jsonb;
  current_layout jsonb;
begin
  if actor is null or not coalesce(private.crm_allowed(p_org,'leads','leads.read',false),false)
    or not exists(select 1 from public.organization_memberships m
      where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full')
    then perform private.forbid(); end if;

  select coalesce(jsonb_agg(v.alias),'[]'::jsonb) into permitted
  from (values
    ('contact','email','phone'),
    ('status_name','status_id','status'),('source_name','source_id','source'),
    ('priority','priority',null),('score','score',null),('estimated_value','estimated_value','currency'),
    ('owner_name','owner_id',null),('next_follow_up_at','next_follow_up_at',null),('created_at','created_at',null)
  ) v(alias,field_one,field_two)
  where private.workspace_field_visible(p_org,'lead',v.alias)
    and private.workspace_field_visible(p_org,'lead',v.field_one)
    and (v.field_two is null or private.workspace_field_visible(p_org,'lead',v.field_two));

  if p_operation='read' then
    select d.layout into current_layout from private.workspace_lead_table_defaults d where d.organization_id=p_org;
    if current_layout is null then return null; end if;
    return jsonb_build_object(
      'order', (select coalesce(jsonb_agg(entry.value order by entry.pos),'[]'::jsonb)
        from jsonb_array_elements(current_layout->'order') with ordinality as entry(value,pos)
        where permitted @> jsonb_build_array(entry.value)),
      'hidden', (select coalesce(jsonb_agg(entry.value order by entry.pos),'[]'::jsonb)
        from jsonb_array_elements(current_layout->'hidden') with ordinality as entry(value,pos)
        where permitted @> jsonb_build_array(entry.value)),
      'density', current_layout->'density'
    );
  end if;

  if coalesce((select auth.jwt())->>'aal','') <> 'aal2'
    or not coalesce(private.crm_allowed(p_org,'settings','settings.manage',true),false)
    then perform private.forbid(); end if;

  if p_operation='clear' then
    delete from private.workspace_lead_table_defaults d where d.organization_id=p_org;
    if found then
      perform private.log_audit('organization',p_org,'lead_table_default.cleared','workspace_lead_table_defaults',p_org,null,null);
    end if;
    return null;
  end if;
  if p_operation is distinct from 'save' or p_layout is null or jsonb_typeof(p_layout)<>'object'
    or octet_length(p_layout::text)>1024 or not (p_layout ?& array['order','hidden','density'])
    or (p_layout-array['order','hidden','density'])<>'{}'::jsonb
    or jsonb_typeof(p_layout->'order')<>'array' or jsonb_typeof(p_layout->'hidden')<>'array'
    or coalesce(p_layout->>'density','') not in ('compact','comfortable','spacious')
    then raise exception 'Invalid workspace column layout.' using errcode='22023'; end if;
  if jsonb_array_length(p_layout->'order')>9 or jsonb_array_length(p_layout->'hidden')>9
    or not ((p_layout->'order') <@ permitted) or not ((p_layout->'hidden') <@ permitted)
    or (select count(distinct value) from jsonb_array_elements(p_layout->'order')) <> jsonb_array_length(p_layout->'order')
    or (select count(distinct value) from jsonb_array_elements(p_layout->'hidden')) <> jsonb_array_length(p_layout->'hidden')
    then raise exception 'Invalid workspace columns.' using errcode='22023'; end if;
  insert into private.workspace_lead_table_defaults(organization_id,layout) values(p_org,p_layout)
    on conflict(organization_id) do update set layout=excluded.layout;
  perform private.log_audit('organization',p_org,'lead_table_default.saved','workspace_lead_table_defaults',p_org,null,null);
  return p_layout;
end;
$$;
revoke all on function public.workspace_lead_table_default(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_lead_table_default(uuid,text,jsonb) to authenticated;
