-- Shared list views, dashboard layouts and report settings, plus each person's own default and pinned choices.
-- A shared preset is a copy: it holds filters and layout only, and each reader's own permissions still apply.
create table private.workspace_shared_presets(
 organization_id uuid not null references public.organizations(id) on delete cascade,
 id uuid not null default gen_random_uuid(),
 kind text not null check(kind in ('leads','contacts','companies','products','deals','dashboard','reports')),
 name text not null check(char_length(name) between 1 and 40),
 settings jsonb not null check(jsonb_typeof(settings)='object' and octet_length(settings::text)<=1024),
 team_id uuid, role_id uuid,
 created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
 primary key(organization_id,id), unique(id), check(num_nonnulls(team_id,role_id)<=1),
 foreign key(organization_id,team_id) references public.teams(organization_id,id) on delete cascade,
 foreign key(organization_id,role_id) references public.organization_roles(organization_id,id) on delete cascade
);
create unique index workspace_shared_presets_name_idx on private.workspace_shared_presets(organization_id,kind,lower(name));

create table private.workspace_preset_choices(
 organization_id uuid not null, user_id uuid not null, kind text not null,
 view_id uuid references private.workspace_named_list_views(id) on delete cascade,
 layout_id uuid references private.workspace_named_dashboard_layouts(id) on delete cascade,
 shared_id uuid,
 preset_id uuid not null generated always as (coalesce(view_id,layout_id,shared_id)) stored,
 is_default boolean not null default false, is_pinned boolean not null default false,
 primary key(organization_id,user_id,kind,preset_id), check(num_nonnulls(view_id,layout_id,shared_id)=1), check(is_default or is_pinned),
 foreign key(organization_id,user_id) references public.organization_memberships(organization_id,user_id) on delete cascade,
 foreign key(organization_id,shared_id) references private.workspace_shared_presets(organization_id,id) on delete cascade
);
create unique index workspace_preset_choices_default_idx on private.workspace_preset_choices(organization_id,user_id,kind) where is_default;
alter table private.workspace_shared_presets enable row level security;
alter table private.workspace_preset_choices enable row level security;
revoke all on private.workspace_shared_presets,private.workspace_preset_choices from public,anon,authenticated,service_role;

create function private.workspace_report_settings_valid(p_settings jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
begin
 if p_settings is null or jsonb_typeof(p_settings)<>'object' or coalesce(p_settings->>'report','') not in
  ('leads_by_status','lead_sources','conversion','pipeline','won_lost','sales_performance','forecast','quotations','activities','team_performance') then return false; end if;
 if p_settings-array['report','days']='{}'::jsonb then return coalesce(p_settings->>'days','') in ('7','30','90','365'); end if;
 return p_settings-array['report','from','to']='{}'::jsonb and p_settings->>'report' not in ('pipeline','forecast')
  and coalesce(p_settings->>'from','') ~ '^\d{4}-\d{2}-\d{2}$' and coalesce(p_settings->>'to','') ~ '^\d{4}-\d{2}-\d{2}$'
  and (p_settings->>'to')::date-(p_settings->>'from')::date between 0 and 364;
exception when others then return false;
end; $$;

-- Whether the current person may use these settings now, whoever saved them.
create function private.workspace_preset_usable(p_org uuid,p_kind text,p_settings jsonb) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(case p_kind
  when 'dashboard' then cardinality(private.workspace_dashboard_widget_ids(p_org))>0
   and private.workspace_dashboard_layout_valid(p_settings,private.workspace_dashboard_all_widget_ids())
  when 'reports' then private.workspace_report_settings_valid(p_settings)
  else private.workspace_list_settings_permitted(p_org,p_kind,p_settings) end,false)
$$;

create function public.workspace_presets(p_org uuid,p_kind text,p_operation text,p_id uuid default null,p_value jsonb default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); me record; can_share boolean; source record; target uuid; audience text; new_id uuid; n text;
begin
 if actor is null or p_kind is null or p_kind not in ('leads','contacts','companies','products','deals','dashboard','reports')
  or private.crm_allowed(p_org,p_kind,p_kind||'.read',false) is not true then perform private.forbid(); end if;
 select m.team_id,m.role_id into me from public.organization_memberships m
  where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full';
 if not found then perform private.forbid(); end if;
 can_share:=coalesce((select auth.jwt())->>'aal','')='aal2' and private.crm_allowed(p_org,'settings','settings.manage',true) is true;

 if p_operation='list' then
  return jsonb_build_object('can_share',can_share,
   'own',(select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'available',private.workspace_preset_usable(p_org,p_kind,o.settings),
      'is_default',coalesce(c.is_default,false),'is_pinned',coalesce(c.is_pinned,false)) order by o.slot),'[]'::jsonb)
     from (select v.id,v.name,v.settings,v.slot from private.workspace_named_list_views v where v.organization_id=p_org and v.user_id=actor and v.entity=p_kind
       union all select l.id,l.name,l.layout,l.slot from private.workspace_named_dashboard_layouts l where p_kind='dashboard' and l.organization_id=p_org and l.user_id=actor) o
     left join private.workspace_preset_choices c on c.organization_id=p_org and c.user_id=actor and c.kind=p_kind and c.preset_id=o.id),
   'shared',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'available',private.workspace_preset_usable(p_org,p_kind,s.settings),
      'audience',case when s.team_id is not null then 'team' when s.role_id is not null then 'role' else 'organization' end,'audience_name',coalesce(t.name,r.name),
      'settings',case when p_kind='reports' then s.settings end,
      'is_default',coalesce(c.is_default,false),'is_pinned',coalesce(c.is_pinned,false)) order by lower(s.name),s.id),'[]'::jsonb)
     from private.workspace_shared_presets s left join public.teams t on t.organization_id=p_org and t.id=s.team_id
      left join public.organization_roles r on r.organization_id=p_org and r.id=s.role_id
      left join private.workspace_preset_choices c on c.organization_id=p_org and c.user_id=actor and c.kind=p_kind and c.preset_id=s.id
     where s.organization_id=p_org and s.kind=p_kind and (can_share or ((s.team_id is null or s.team_id=me.team_id) and (s.role_id is null or s.role_id=me.role_id)))),
   'teams',case when can_share then (select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.name) order by t.name),'[]'::jsonb) from public.teams t where t.organization_id=p_org and t.archived_at is null) end,
   'roles',case when can_share then (select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',r.name) order by r.name),'[]'::jsonb) from public.organization_roles r where r.organization_id=p_org) end);
 end if;

 if p_operation='share' then
  if not can_share then perform private.forbid(); end if;
  audience:=p_value->>'audience';
  if audience is null or audience not in ('organization','team','role') then perform private.fail('Choose who can use this.'); end if;
  if audience<>'organization' then
   target:=(p_value->>'target')::uuid;
   if not exists(select 1 from public.teams t where audience='team' and t.organization_id=p_org and t.id=target and t.archived_at is null
     union all select 1 from public.organization_roles r where audience='role' and r.organization_id=p_org and r.id=target) then perform private.fail('Choose who can use this.'); end if;
  end if;
  if p_kind='reports' then
   n:=regexp_replace(btrim(coalesce(p_value->>'name','')),'\s+',' ','g');
   if char_length(n) not between 1 and 40 then return '{"status":"name"}'::jsonb; end if;
   select n name,p_value->'settings' settings into source;
  else
   select o.name,o.settings into source from (
    select v.name,v.settings from private.workspace_named_list_views v where v.organization_id=p_org and v.user_id=actor and v.entity=p_kind and v.id=p_id
    union all select l.name,l.layout from private.workspace_named_dashboard_layouts l where p_kind='dashboard' and l.organization_id=p_org and l.user_id=actor and l.id=p_id) o;
   if not found then return '{"status":"unavailable"}'::jsonb; end if;
  end if;
  if not private.workspace_preset_usable(p_org,p_kind,source.settings) then return '{"status":"unavailable"}'::jsonb; end if;
  perform pg_advisory_xact_lock(hashtextextended('presets:'||p_org::text||p_kind,0));
  if exists(select 1 from private.workspace_shared_presets s where s.organization_id=p_org and s.kind=p_kind and lower(s.name)=lower(source.name)) then return '{"status":"duplicate"}'::jsonb; end if;
  if (select count(*) from private.workspace_shared_presets s where s.organization_id=p_org and s.kind=p_kind)>=20 then return '{"status":"limit"}'::jsonb; end if;
  insert into private.workspace_shared_presets(organization_id,kind,name,settings,team_id,role_id,created_by)
   values(p_org,p_kind,source.name,source.settings,case when audience='team' then target end,case when audience='role' then target end,actor) returning id into new_id;
  perform private.log_audit('organization',p_org,'workspace.preset.shared','workspace_shared_presets',new_id,null,jsonb_build_object('kind',p_kind,'audience',audience));
  return '{"status":"ok"}'::jsonb;
 end if;

 if p_operation='unshare' then
  if not can_share then perform private.forbid(); end if;
  delete from private.workspace_shared_presets s where s.organization_id=p_org and s.kind=p_kind and s.id=p_id;
  if not found then return '{"status":"unavailable"}'::jsonb; end if;
  perform private.log_audit('organization',p_org,'workspace.preset.unshared','workspace_shared_presets',p_id,null,jsonb_build_object('kind',p_kind));
  return '{"status":"ok"}'::jsonb;
 end if;

 if p_operation='clear_default' then
  delete from private.workspace_preset_choices c where c.organization_id=p_org and c.user_id=actor and c.kind=p_kind and c.is_default and not c.is_pinned;
  update private.workspace_preset_choices c set is_default=false where c.organization_id=p_org and c.user_id=actor and c.kind=p_kind and c.is_default;
  return '{"status":"ok"}'::jsonb;
 end if;

 if p_operation='load_default' then
  select c.preset_id into p_id from private.workspace_preset_choices c where c.organization_id=p_org and c.user_id=actor and c.kind=p_kind and c.is_default;
  if not found then return '{"status":"none"}'::jsonb; end if;
 elsif p_operation is null or p_operation not in ('load','default','pin','unpin') then perform private.forbid(); end if;

 select o.origin,o.settings into source from (
  select 'view' origin,v.settings from private.workspace_named_list_views v where v.organization_id=p_org and v.user_id=actor and v.entity=p_kind and v.id=p_id
  union all select 'layout',l.layout from private.workspace_named_dashboard_layouts l where p_kind='dashboard' and l.organization_id=p_org and l.user_id=actor and l.id=p_id
  union all select 'shared',s.settings from private.workspace_shared_presets s where s.organization_id=p_org and s.kind=p_kind and s.id=p_id
   and (can_share or ((s.team_id is null or s.team_id=me.team_id) and (s.role_id is null or s.role_id=me.role_id)))) o;
 if not found then return '{"status":"unavailable"}'::jsonb; end if;
 if p_operation='unpin' then
  delete from private.workspace_preset_choices c where c.organization_id=p_org and c.user_id=actor and c.kind=p_kind and c.preset_id=p_id and not c.is_default;
  update private.workspace_preset_choices c set is_pinned=false where c.organization_id=p_org and c.user_id=actor and c.kind=p_kind and c.preset_id=p_id;
  return '{"status":"ok"}'::jsonb;
 end if;
 if not private.workspace_preset_usable(p_org,p_kind,source.settings) then return '{"status":"unavailable"}'::jsonb; end if;
 if p_operation in ('load','load_default') then
  return jsonb_build_object('status','ok','view',case when p_kind='dashboard'
   then private.workspace_dashboard_layout_projection(source.settings,private.workspace_dashboard_widget_ids(p_org)) else source.settings end);
 end if;
 perform pg_advisory_xact_lock(hashtextextended('choice:'||p_org::text||actor::text||p_kind,0));
 if p_operation='default' then perform public.workspace_presets(p_org,p_kind,'clear_default'); end if;
 insert into private.workspace_preset_choices as c(organization_id,user_id,kind,view_id,layout_id,shared_id,is_default,is_pinned)
  values(p_org,actor,p_kind,case when source.origin='view' then p_id end,case when source.origin='layout' then p_id end,case when source.origin='shared' then p_id end,
   p_operation='default',p_operation='pin')
  on conflict(organization_id,user_id,kind,preset_id) do update set is_default=c.is_default or excluded.is_default,is_pinned=c.is_pinned or excluded.is_pinned;
 return '{"status":"ok"}'::jsonb;
end; $$;
revoke all on function private.workspace_report_settings_valid(jsonb),private.workspace_preset_usable(uuid,text,jsonb),
 public.workspace_presets(uuid,text,text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_presets(uuid,text,text,uuid,jsonb) to authenticated;
