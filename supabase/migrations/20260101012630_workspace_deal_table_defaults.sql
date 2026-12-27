alter table private.workspace_directory_table_defaults drop constraint workspace_directory_table_defaults_entity_check;
alter table private.workspace_directory_table_defaults add constraint workspace_directory_table_defaults_entity_check check(entity in ('contacts','deals'));
-- Deals display preferences by existing workspace role; layout never grants data access.
create table private.workspace_deal_role_table_defaults (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  role_id uuid not null,
  layout jsonb not null check (jsonb_typeof(layout)='object' and octet_length(layout::text)<=1024),
  primary key(organization_id,role_id),
  foreign key(organization_id,role_id) references public.organization_roles(organization_id,id) on delete cascade
);
alter table private.workspace_deal_role_table_defaults enable row level security;
revoke all on private.workspace_deal_role_table_defaults from public,anon,authenticated,service_role;

create function private.deal_table_role_target_allowed(p_org uuid,p_actor uuid,p_target uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.organization_roles a join public.organization_roles t on t.organization_id=a.organization_id
    where a.organization_id=p_org and a.id=p_actor and t.id=p_target and not t.is_superuser
      and exists(select 1 from public.role_permissions rp where rp.organization_id=p_org and rp.role_id=t.id and rp.permission_key='deals.read')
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
revoke all on function private.deal_table_role_target_allowed(uuid,uuid,uuid) from public,anon,authenticated,service_role;

create function private.deal_role_layout_columns(p_org uuid,p_role uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(v.alias),'[]'::jsonb)
  from public.organization_roles r cross join (values
    ('stage_name',array['stage_name','stage_id','status','pipeline_id']),
    ('value',array['value','currency']),
    ('weighted',array['weighted','value','probability','currency']),
    ('expected_close_date',array['expected_close_date']),
    ('contact_name',array['contact_name','contact_id']),
    ('owner_name',array['owner_name','owner_id'])
  ) v(alias,fields)
  where r.organization_id=p_org and r.id=p_role
    and (r.is_superuser or not exists(
      select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=p_role
        and f.entity='deal' and f.access='hidden' and f.field=any(v.fields)
    ))
    and (v.alias<>'contact_name' or (
      private.module_enabled(p_org,'contacts')
      and (r.is_superuser or (
        exists(select 1 from public.role_permissions rp where rp.organization_id=p_org and rp.role_id=p_role and rp.permission_key='contacts.read')
        and not exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=p_role
          and f.entity='contact' and f.access='hidden' and f.field in ('full_name','first_name','last_name'))
      ))
    ));
$$;
revoke all on function private.deal_role_layout_columns(uuid,uuid) from public,anon,authenticated,service_role;

create function public.workspace_deal_role_table_default(p_org uuid,p_operation text,p_target uuid default null,p_layout jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=(select auth.uid()); v_role uuid; v_actor public.organization_roles;
  v_layout jsonb; v_visible jsonb; v_targets jsonb:='[]'::jsonb;
  v_can_manage boolean; v_static jsonb:='["stage_name","value","weighted","expected_close_date","contact_name","owner_name"]';
begin
  if actor is null or not coalesce(private.crm_allowed(p_org,'deals','deals.read',false),false) then perform private.forbid(); end if;
  select m.role_id into v_role from public.organization_memberships m
    where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;
  v_can_manage:=coalesce((select auth.jwt())->>'aal','')='aal2'
    and coalesce(private.crm_allowed(p_org,'settings','settings.manage',true),false)
    and coalesce(private.crm_allowed(p_org,'roles','roles.manage',true),false);
  v_visible:=private.deal_role_layout_columns(p_org,v_role);
  if p_operation='read' then
    select layout into v_layout from private.workspace_deal_role_table_defaults where organization_id=p_org and role_id=v_role;
    if v_can_manage then
      select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'hasDefault',s.has_default) order by s.name,s.id),'[]'::jsonb)
        into v_targets from (
        select r.id,r.name, d.role_id is not null has_default from public.organization_roles r
        left join private.workspace_deal_role_table_defaults d on d.organization_id=p_org and d.role_id=r.id
        where r.organization_id=p_org and private.deal_table_role_target_allowed(p_org,v_role,r.id)
        order by r.name,r.id limit 100
      ) s;
    end if;
    return jsonb_build_object('layout',private.project_contact_role_layout(v_layout,v_visible),'roles',v_targets);
  end if;
  if not v_can_manage or p_target is null then perform private.forbid(); end if;
  v_actor:=private.lock_role_policy_actor(p_org);
  perform private.check_role_field_policy(p_org,p_target);
  if not private.deal_table_role_target_allowed(p_org,v_actor.id,p_target) then perform private.forbid(); end if;
  if p_operation='clear' then
    delete from private.workspace_deal_role_table_defaults where organization_id=p_org and role_id=p_target;
    if found then perform private.log_audit('organization',p_org,'deal_table_role_default.cleared','organization_roles',p_target,null,null); end if;
    return null;
  end if;
  if p_operation is distinct from 'save' or p_layout is null or jsonb_typeof(p_layout)<>'object'
    or octet_length(p_layout::text)>1024 or not(p_layout ?& array['order','hidden','density'])
    or (p_layout-array['order','hidden','density'])<>'{}'::jsonb
    or jsonb_typeof(p_layout->'order')<>'array' or jsonb_typeof(p_layout->'hidden')<>'array'
    or coalesce(p_layout->>'density','') not in ('compact','comfortable','spacious')
    then raise exception 'Invalid role column layout.' using errcode='22023'; end if;
  if jsonb_array_length(p_layout->'order')>6 or jsonb_array_length(p_layout->'hidden')>6
    or not (p_layout->'order' <@ v_static) or not (p_layout->'hidden' <@ v_static)
    or (select count(distinct value) from jsonb_array_elements(p_layout->'order'))<>jsonb_array_length(p_layout->'order')
    or (select count(distinct value) from jsonb_array_elements(p_layout->'hidden'))<>jsonb_array_length(p_layout->'hidden')
    then raise exception 'Invalid role columns.' using errcode='22023'; end if;
  v_layout:=private.project_contact_role_layout(private.project_contact_role_layout(p_layout,v_visible),private.deal_role_layout_columns(p_org,p_target));
  insert into private.workspace_deal_role_table_defaults(organization_id,role_id,layout) values(p_org,p_target,v_layout)
    on conflict(organization_id,role_id) do update set layout=excluded.layout;
  perform private.log_audit('organization',p_org,'deal_table_role_default.saved','organization_roles',p_target,null,null);
  return v_layout;
end; $$;
revoke all on function public.workspace_deal_role_table_default(uuid,text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_deal_role_table_default(uuid,text,uuid,jsonb) to authenticated;


create function public.workspace_deal_table_default(p_org uuid,p_operation text,p_layout jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := (select auth.uid());
  v_role uuid;
  permitted jsonb;
  current_layout jsonb;
begin
  if actor is null or not coalesce(private.crm_allowed(p_org,'deals','deals.read',false),false)
    then perform private.forbid(); end if;
  select m.role_id into v_role from public.organization_memberships m
    where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;
  permitted:=private.deal_role_layout_columns(p_org,v_role);
  if p_operation='read' then
    select d.layout into current_layout from private.workspace_directory_table_defaults d
      where d.organization_id=p_org and d.entity='deals';
    return private.project_contact_role_layout(current_layout,permitted);
  end if;
  if coalesce((select auth.jwt())->>'aal','')<>'aal2' or not coalesce(private.crm_allowed(p_org,'settings','settings.manage',true),false)
    then perform private.forbid(); end if;
  if p_operation='clear' then
    delete from private.workspace_directory_table_defaults d where d.organization_id=p_org and d.entity='deals';
    if found then perform private.log_audit('organization',p_org,'directory_table_default.cleared','workspace_directory_table_defaults',p_org,null,jsonb_build_object('entity','deals')); end if;
    return null;
  end if;
  if p_operation is distinct from 'save' or p_layout is null or jsonb_typeof(p_layout)<>'object'
    or octet_length(p_layout::text)>1024 or not(p_layout ?& array['order','hidden','density'])
    or (p_layout-array['order','hidden','density'])<>'{}'::jsonb
    or jsonb_typeof(p_layout->'order')<>'array' or jsonb_typeof(p_layout->'hidden')<>'array'
    or coalesce(p_layout->>'density','') not in ('compact','comfortable','spacious')
    then raise exception 'Invalid workspace column layout.' using errcode='22023'; end if;
  if jsonb_array_length(p_layout->'order')>6 or jsonb_array_length(p_layout->'hidden')>6
    or not ((p_layout->'order') <@ permitted) or not ((p_layout->'hidden') <@ permitted)
    or (select count(distinct value) from jsonb_array_elements(p_layout->'order')) <> jsonb_array_length(p_layout->'order')
    or (select count(distinct value) from jsonb_array_elements(p_layout->'hidden')) <> jsonb_array_length(p_layout->'hidden')
    then raise exception 'Invalid workspace columns.' using errcode='22023'; end if;
  insert into private.workspace_directory_table_defaults(organization_id,entity,layout) values(p_org,'deals',p_layout)
    on conflict(organization_id,entity) do update set layout=excluded.layout;
  perform private.log_audit('organization',p_org,'directory_table_default.saved','workspace_directory_table_defaults',p_org,null,jsonb_build_object('entity','deals'));
  return p_layout;
end;
$$;
revoke all on function public.workspace_deal_table_default(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_deal_table_default(uuid,text,jsonb) to authenticated;
