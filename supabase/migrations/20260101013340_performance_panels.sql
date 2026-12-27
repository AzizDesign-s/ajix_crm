-- Batch 15 (local first; hosted application needs separate approval):
-- optional performance panels, a comparison setting, and room for the larger layouts.

-- 1. The panels a person may place: today's panels plus the optional performance panels.
alter function private.workspace_dashboard_widget_ids(uuid) rename to workspace_dashboard_core_widget_ids;
create function private.workspace_dashboard_widget_ids(p_org uuid)
returns text[] language sql stable security definer set search_path='' as $$
  with core as (select private.workspace_dashboard_core_widget_ids(p_org) ids)
  select core.ids||array(select w.id from (values
    -- The same people, deal and name checks as the leaderboard.
    (1,'employee-performance','leaderboard'=any(core.ids)),
    (2,'team-performance','leaderboard'=any(core.ids)),
    (3,'department-performance','leaderboard'=any(core.ids)),
    (4,'branch-performance','leaderboard'=any(core.ids) and private.crm_allowed(p_org,'team','team.read',false) is true),
    (5,'campaign-performance','lead-metrics'=any(core.ids)
      and private.crm_allowed(p_org,'marketing','marketing.read',false) is true
      and private.workspace_field_visible(p_org,'lead','campaign_id') is true
      and private.workspace_field_visible(p_org,'lead','created_at') is true
      and private.workspace_field_visible(p_org,'lead','converted_at') is true)
  ) w(priority,id,allowed) where w.allowed order by w.priority)
  from core
$$;
revoke all on function private.workspace_dashboard_widget_ids(uuid),private.workspace_dashboard_core_widget_ids(uuid)
  from public,anon,authenticated,service_role;

create or replace function private.workspace_dashboard_all_widget_ids()
returns text[] language sql immutable set search_path='' as $$
  select array['lead-metrics','deal-metrics','quote-metrics','activity-metrics','pipeline','agenda','lead-status','lead-sources','leaderboard','won-trend','recent','directory-metrics','subscription-capacity','monthly-target','approvals','notifications','lead-conversion','employee-performance','team-performance','department-performance','branch-performance','campaign-performance']::text[];
$$;
create or replace function private.workspace_dashboard_panel_ids(p_ids text[]) returns text[]
language sql immutable set search_path='' as $$
  select coalesce(p_ids,'{}')||array(select id||'~2' from unnest(p_ids) id where id in ('pipeline','lead-status','lead-sources','won-trend','lead-conversion','employee-performance','team-performance','department-performance','branch-performance','campaign-performance'))
$$;

-- 2. Layouts may hold the comparison choice, and up to 6 KB now that there are more panels.
create or replace function private.workspace_dashboard_panel_option_valid(p_option jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
begin
  if jsonb_typeof(p_option) is distinct from 'object' then return false; end if;
  if p_option-array['title','chart','legend','metric','days','who','target','warn','compare']<>'{}'::jsonb then return false; end if;
  if p_option ? 'title' and (jsonb_typeof(p_option->'title')<>'string' or char_length(p_option->>'title') not between 1 and 60) then return false; end if;
  if p_option ? 'chart' and coalesce(p_option->>'chart','') not in ('bar','stacked','line','donut','funnel','table') then return false; end if;
  if p_option ? 'legend' and jsonb_typeof(p_option->'legend')<>'boolean' then return false; end if;
  if p_option ? 'compare' and jsonb_typeof(p_option->'compare')<>'boolean' then return false; end if;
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
create or replace function private.workspace_dashboard_layout_shape_valid(p_layout jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
begin
  if p_layout is null or octet_length(p_layout::text)>6144 or jsonb_typeof(p_layout)<>'object' then return false; end if;
  return (p_layout-array['order','hidden','wide','options'])='{}'::jsonb
    and (p_layout ?& array['order','hidden'])
    and jsonb_typeof(p_layout->'order')='array' and jsonb_typeof(p_layout->'hidden')='array'
    and (not(p_layout ? 'wide') or jsonb_typeof(p_layout->'wide')='array')
    and (not(p_layout ? 'options') or jsonb_typeof(p_layout->'options')='object');
end; $$;
alter table private.workspace_named_dashboard_layouts drop constraint workspace_named_dashboard_layouts_layout_check;
alter table private.workspace_named_dashboard_layouts add constraint workspace_named_dashboard_layouts_layout_check
  check(jsonb_typeof(layout)='object' and octet_length(layout::text)<=6144);
alter table private.workspace_shared_presets drop constraint workspace_shared_presets_settings_check;
alter table private.workspace_shared_presets add constraint workspace_shared_presets_settings_check
  check(jsonb_typeof(settings)='object' and octet_length(settings::text)<=6144);

-- 3. Deals won by person, team, department or branch, and new leads by campaign.
-- Records count for the unit their owner belongs to today. Only records the reader may see are counted.
create function public.workspace_dashboard_performance_panel(p_org uuid,p_panel text,p_from timestamptz,p_to timestamptz,p_who text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_kind text; v_id uuid; v_people uuid[]; v_found boolean; v_currency text; v_result jsonb;
  v_entity text:=case when p_panel='campaign-performance' then 'lead' else 'deal' end;
begin
  if (select auth.uid()) is null or private.has_full_workspace_membership(p_org) is not true
    or p_panel is null or p_panel not in ('employee-performance','team-performance','department-performance','branch-performance','campaign-performance')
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
    select coalesce(array_agg(m.user_id),'{}') into v_people from public.organization_memberships m
      where m.organization_id=p_org and case v_kind when 'owner' then m.user_id=v_id when 'team' then m.team_id=v_id else m.department_id=v_id end;
  end if;
  select btrim(o.currency) into v_currency from public.organizations o where o.id=p_org;

  with grouped as (
    select c.id,c.name,count(*) n,0::numeric total,count(*) filter(where l.converted_at is not null) converted
    from public.leads l join public.campaigns c on c.organization_id=l.organization_id and c.id=l.campaign_id
    where p_panel='campaign-performance' and l.organization_id=p_org and l.deleted_at is null and l.created_at between p_from and p_to
      and (v_people is null or l.owner_id=any(v_people)) and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
    group by c.id,c.name
    union all
    select u.id,u.name,count(*),coalesce(sum(d.value) filter(where d.currency=v_currency),0),0
    from public.deals d
    left join public.organization_memberships m on m.organization_id=d.organization_id and m.user_id=d.owner_id
    left join lateral (
      select pr.id,pr.full_name as name from public.profiles pr where p_panel='employee-performance' and pr.id=m.user_id
      union all select x.id,x.name from public.teams x where p_panel='team-performance' and x.organization_id=p_org and x.id=m.team_id
      union all select x.id,x.name from public.departments x where p_panel='department-performance' and x.organization_id=p_org and x.id=m.department_id
      union all select x.id,x.name from public.workspace_branches x where p_panel='branch-performance' and x.organization_id=p_org and x.id=m.branch_id
    ) u on true
    where p_panel<>'campaign-performance' and d.organization_id=p_org and d.deleted_at is null and d.status='won'
      and d.won_at between p_from and p_to
      and (v_people is null or d.owner_id=any(v_people)) and private.crm_can(p_org,'deals','deals.read',d.owner_id,false)
    group by u.id,u.name
  ), ranked as (
    select g.*,row_number() over(order by g.total desc,g.n desc,g.name,g.id) place from grouped g
  ), shown as (
    -- A long tail is added together, so the totals stay right.
    select case when place<50 then coalesce(nullif(btrim(name),''),'Unspecified') else 'Other' end as name,
      min(place) place,sum(n) n,sum(total) total,sum(converted) converted
    from ranked group by least(place,50),1
  )
  select coalesce(jsonb_agg(jsonb_build_object('name',s.name,'count',s.n,'value',s.total,'converted',s.converted) order by s.place),'[]')
    into v_result from shown s;
  return jsonb_build_object('rows',v_result);
end; $$;
revoke all on function public.workspace_dashboard_performance_panel(uuid,text,timestamptz,timestamptz,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_dashboard_performance_panel(uuid,text,timestamptz,timestamptz,text) to authenticated;
