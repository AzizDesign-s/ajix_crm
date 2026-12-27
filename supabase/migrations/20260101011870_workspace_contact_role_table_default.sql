-- Contacts display preferences by existing workspace role; layout never grants data access.
create table private.workspace_contact_role_table_defaults (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  role_id uuid not null,
  layout jsonb not null check (jsonb_typeof(layout)='object' and octet_length(layout::text)<=1024),
  primary key(organization_id,role_id),
  foreign key(organization_id,role_id) references public.organization_roles(organization_id,id) on delete cascade
);
alter table private.workspace_contact_role_table_defaults enable row level security;
revoke all on private.workspace_contact_role_table_defaults from public,anon,authenticated,service_role;

create function private.contact_table_role_target_allowed(p_org uuid,p_actor uuid,p_target uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.organization_roles a join public.organization_roles t on t.organization_id=a.organization_id
    where a.organization_id=p_org and a.id=p_actor and t.id=p_target and not t.is_superuser
      and exists(select 1 from public.role_permissions rp where rp.organization_id=p_org and rp.role_id=t.id and rp.permission_key='contacts.read')
      and (a.is_superuser or (
        t.rank<a.rank
        and not exists(select 1 from public.role_permissions target
          left join public.role_permissions own on own.organization_id=p_org and own.role_id=a.id and own.permission_key=target.permission_key
          where target.organization_id=p_org and target.role_id=t.id
            and (own.scope is null or private.scope_rank(target.scope)>private.scope_rank(own.scope)))
        and not exists(select 1 from public.field_permissions own
          left join public.field_permissions target on target.organization_id=p_org and target.role_id=t.id and target.entity=own.entity and target.field=own.field
          where own.organization_id=p_org and own.role_id=a.id and (target.access is null or (own.access='hidden' and target.access<>'hidden')))
      ))
  );
$$;
revoke all on function private.contact_table_role_target_allowed(uuid,uuid,uuid) from public,anon,authenticated,service_role;

create function private.contact_role_layout_columns(p_org uuid,p_role uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(v.alias),'[]'::jsonb)
  from public.organization_roles r cross join (values
    ('company_name','company_id'),('email','email'),('phone','phone'),('owner_name','owner_id'),('created_at','created_at')
  ) v(alias,raw_field)
  where r.organization_id=p_org and r.id=p_role
    and (r.is_superuser or not exists(
      select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=p_role and f.entity='contact' and f.access='hidden'
        and (f.field in (v.alias,v.raw_field)
          or (v.alias='email' and f.field in ('emails','extra_emails','email_normalized'))
          or (v.alias='phone' and f.field in ('phones','extra_phones','phone_normalized','whatsapp')))
    ))
    and (v.alias<>'company_name' or (
      private.module_enabled(p_org,'companies')
      and (r.is_superuser or (
        exists(select 1 from public.role_permissions rp where rp.organization_id=p_org and rp.role_id=p_role and rp.permission_key='companies.read')
        and not exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=p_role and f.entity='company' and f.access='hidden' and f.field='name')
      ))
    ));
$$;
revoke all on function private.contact_role_layout_columns(uuid,uuid) from public,anon,authenticated,service_role;

create function private.project_contact_role_layout(p_layout jsonb,p_allowed jsonb)
returns jsonb language sql immutable set search_path='' as $$
  select case when p_layout is null then null else jsonb_build_object(
    'order',(select coalesce(jsonb_agg(value order by pos),'[]'::jsonb) from jsonb_array_elements(p_layout->'order') with ordinality as e(value,pos)
      where p_allowed @> jsonb_build_array(value)),
    'hidden',(select coalesce(jsonb_agg(value order by pos),'[]'::jsonb) from jsonb_array_elements(p_layout->'hidden') with ordinality as e(value,pos)
      where p_allowed @> jsonb_build_array(value)),
    'density',p_layout->'density') end;
$$;
revoke all on function private.project_contact_role_layout(jsonb,jsonb) from public,anon,authenticated,service_role;

create function public.workspace_contact_role_table_default(p_org uuid,p_operation text,p_target uuid default null,p_layout jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=(select auth.uid()); v_role uuid; v_actor public.organization_roles;
  v_layout jsonb; v_visible jsonb; v_targets jsonb:='[]'::jsonb;
  v_can_manage boolean; v_static jsonb:='["company_name","email","phone","owner_name","created_at"]';
begin
  if actor is null or not coalesce(private.crm_allowed(p_org,'contacts','contacts.read',false),false) then perform private.forbid(); end if;
  select m.role_id into v_role from public.organization_memberships m
    where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;
  v_can_manage:=coalesce((select auth.jwt())->>'aal','')='aal2'
    and coalesce(private.crm_allowed(p_org,'settings','settings.manage',true),false)
    and coalesce(private.crm_allowed(p_org,'roles','roles.manage',true),false);
  v_visible:=private.contact_role_layout_columns(p_org,v_role);
  if p_operation='read' then
    select layout into v_layout from private.workspace_contact_role_table_defaults where organization_id=p_org and role_id=v_role;
    if v_can_manage then
      select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'hasDefault',s.has_default) order by s.name,s.id),'[]'::jsonb)
        into v_targets from (
        select r.id,r.name, d.role_id is not null has_default from public.organization_roles r
        left join private.workspace_contact_role_table_defaults d on d.organization_id=p_org and d.role_id=r.id
        where r.organization_id=p_org and private.contact_table_role_target_allowed(p_org,v_role,r.id)
        order by r.name,r.id limit 100
      ) s;
    end if;
    return jsonb_build_object('layout',private.project_contact_role_layout(v_layout,v_visible),'roles',v_targets);
  end if;
  if not v_can_manage or p_target is null then perform private.forbid(); end if;
  v_actor:=private.lock_role_policy_actor(p_org);
  perform private.check_role_field_policy(p_org,p_target);
  if not private.contact_table_role_target_allowed(p_org,v_actor.id,p_target) then perform private.forbid(); end if;
  if p_operation='clear' then
    delete from private.workspace_contact_role_table_defaults where organization_id=p_org and role_id=p_target;
    if found then perform private.log_audit('organization',p_org,'contact_table_role_default.cleared','organization_roles',p_target,null,null); end if;
    return null;
  end if;
  if p_operation is distinct from 'save' or p_layout is null or jsonb_typeof(p_layout)<>'object'
    or octet_length(p_layout::text)>1024 or not(p_layout ?& array['order','hidden','density'])
    or (p_layout-array['order','hidden','density'])<>'{}'::jsonb
    or jsonb_typeof(p_layout->'order')<>'array' or jsonb_typeof(p_layout->'hidden')<>'array'
    or coalesce(p_layout->>'density','') not in ('compact','comfortable','spacious')
    then raise exception 'Invalid role column layout.' using errcode='22023'; end if;
  if jsonb_array_length(p_layout->'order')>5 or jsonb_array_length(p_layout->'hidden')>5
    or not (p_layout->'order' <@ v_static) or not (p_layout->'hidden' <@ v_static)
    or (select count(distinct value) from jsonb_array_elements(p_layout->'order'))<>jsonb_array_length(p_layout->'order')
    or (select count(distinct value) from jsonb_array_elements(p_layout->'hidden'))<>jsonb_array_length(p_layout->'hidden')
    then raise exception 'Invalid role columns.' using errcode='22023'; end if;
  v_layout:=private.project_contact_role_layout(private.project_contact_role_layout(p_layout,v_visible),private.contact_role_layout_columns(p_org,p_target));
  insert into private.workspace_contact_role_table_defaults(organization_id,role_id,layout) values(p_org,p_target,v_layout)
    on conflict(organization_id,role_id) do update set layout=excluded.layout;
  perform private.log_audit('organization',p_org,'contact_table_role_default.saved','organization_roles',p_target,null,null);
  return v_layout;
end; $$;
revoke all on function public.workspace_contact_role_table_default(uuid,text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_contact_role_table_default(uuid,text,uuid,jsonb) to authenticated;

