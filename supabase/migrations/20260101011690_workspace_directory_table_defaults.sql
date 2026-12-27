-- Generic workspace directory storage; this release intentionally enables Contacts only.
-- Leads keeps its earlier API/storage and is delegated by the generic RPC.
create table private.workspace_directory_table_defaults (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  entity text not null check (entity in ('contacts')),
  layout jsonb not null check (jsonb_typeof(layout)='object' and octet_length(layout::text)<=1024),
  primary key(organization_id,entity)
);
alter table private.workspace_directory_table_defaults enable row level security;
revoke all on private.workspace_directory_table_defaults from public,anon,authenticated,service_role;

create function public.workspace_directory_table_default(p_org uuid,p_entity text,p_operation text,p_layout jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := (select auth.uid());
  permitted jsonb;
  current_layout jsonb;
begin
  if p_entity='leads' then return public.workspace_lead_table_default(p_org,p_operation,p_layout); end if;
  if p_entity is distinct from 'contacts' or actor is null
    or not coalesce(private.crm_allowed(p_org,'contacts','contacts.read',false),false)
    or not exists(select 1 from public.organization_memberships m
      where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full')
    then perform private.forbid(); end if;

  select coalesce(jsonb_agg(v.alias),'[]'::jsonb) into permitted
  from (values ('company_name','company_id'),('email','email'),('phone','phone'),
    ('owner_name','owner_id'),('created_at','created_at')) v(alias,raw_field)
  where private.workspace_field_visible(p_org,'contact',v.alias)
    and private.workspace_field_visible(p_org,'contact',v.raw_field)
    and (v.alias<>'company_name' or (
      coalesce(private.crm_allowed(p_org,'companies','companies.read',false),false)
      and private.workspace_field_visible(p_org,'company','name')
    ));

  if p_operation='read' then
    select d.layout into current_layout from private.workspace_directory_table_defaults d
      where d.organization_id=p_org and d.entity=p_entity;
    if current_layout is null then return null; end if;
    return jsonb_build_object(
      'order',(select coalesce(jsonb_agg(value order by pos),'[]'::jsonb)
        from jsonb_array_elements(current_layout->'order') with ordinality as entry(value,pos)
        where permitted @> jsonb_build_array(value)),
      'hidden',(select coalesce(jsonb_agg(value order by pos),'[]'::jsonb)
        from jsonb_array_elements(current_layout->'hidden') with ordinality as entry(value,pos)
        where permitted @> jsonb_build_array(value)),
      'density',current_layout->'density'
    );
  end if;
  if coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or not coalesce(private.crm_allowed(p_org,'settings','settings.manage',true),false)
    then perform private.forbid(); end if;

  if p_operation='clear' then
    delete from private.workspace_directory_table_defaults d where d.organization_id=p_org and d.entity=p_entity;
    if found then
      perform private.log_audit('organization',p_org,'directory_table_default.cleared','workspace_directory_table_defaults',p_org,null,jsonb_build_object('entity',p_entity));
    end if;
    return null;
  end if;
  if p_operation is distinct from 'save' or p_layout is null or jsonb_typeof(p_layout)<>'object'
    or octet_length(p_layout::text)>1024 or not(p_layout ?& array['order','hidden','density'])
    or (p_layout-array['order','hidden','density'])<>'{}'::jsonb
    or jsonb_typeof(p_layout->'order')<>'array' or jsonb_typeof(p_layout->'hidden')<>'array'
    or coalesce(p_layout->>'density','') not in ('compact','comfortable','spacious')
    then raise exception 'Invalid workspace column layout.' using errcode='22023'; end if;
  if jsonb_array_length(p_layout->'order')>5 or jsonb_array_length(p_layout->'hidden')>5
    or not ((p_layout->'order') <@ permitted) or not ((p_layout->'hidden') <@ permitted)
    or (select count(distinct value) from jsonb_array_elements(p_layout->'order')) <> jsonb_array_length(p_layout->'order')
    or (select count(distinct value) from jsonb_array_elements(p_layout->'hidden')) <> jsonb_array_length(p_layout->'hidden')
    then raise exception 'Invalid workspace columns.' using errcode='22023'; end if;
  insert into private.workspace_directory_table_defaults(organization_id,entity,layout) values(p_org,p_entity,p_layout)
    on conflict(organization_id,entity) do update set layout=excluded.layout;
  perform private.log_audit('organization',p_org,'directory_table_default.saved','workspace_directory_table_defaults',p_org,null,jsonb_build_object('entity',p_entity));
  return p_layout;
end;
$$;
revoke all on function public.workspace_directory_table_default(uuid,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_directory_table_default(uuid,text,text,jsonb) to authenticated;
