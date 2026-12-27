-- Lead, conversion, won-deal and revenue goals for a month, fiscal quarter or fiscal year.
-- Monthly revenue targets for the workspace, departments, teams and employees keep their existing tables;
-- so do quarterly and yearly workspace revenue targets. This table refuses those combinations.
create table private.workspace_goals(
 organization_id uuid not null references public.organizations(id) on delete cascade,
 id uuid not null default gen_random_uuid(),
 metric text not null check(metric in ('leads','conversions','deals_won','revenue')),
 period text not null check(period in ('month','quarter','year')),
 starts_on date not null, ends_on date not null check(ends_on>starts_on),
 department_id uuid, team_id uuid, membership_id uuid, pipeline_id uuid,
 target numeric(14,2) not null check(target>0), currency text check(currency ~ '^[A-Z]{3}$'),
 configured_by uuid references auth.users(id) on delete set null, configured_at timestamptz not null default now(),
 primary key(organization_id,id), check(num_nonnulls(department_id,team_id,membership_id,pipeline_id)<=1),
 check((metric='revenue')=(currency is not null)), check(metric='revenue' or target=trunc(target)),
 check(metric<>'revenue' or pipeline_id is not null or (period<>'month' and num_nonnulls(department_id,team_id,membership_id)=1)),
 check(pipeline_id is null or metric in ('deals_won','revenue')),
 foreign key(organization_id,department_id) references public.departments(organization_id,id) on delete cascade,
 foreign key(organization_id,team_id) references public.teams(organization_id,id) on delete cascade,
 foreign key(organization_id,membership_id) references public.organization_memberships(organization_id,id) on delete cascade,
 foreign key(organization_id,pipeline_id) references public.pipelines(organization_id,id) on delete cascade
);
create unique index workspace_goals_once_idx on private.workspace_goals(organization_id,metric,period,starts_on,
 coalesce(department_id,team_id,membership_id,pipeline_id,organization_id),coalesce(currency,''));
alter table private.workspace_goals enable row level security;
revoke all on private.workspace_goals from public,anon,authenticated,service_role;

create function private.workspace_goal_period(p_org uuid,p_period text,p_next boolean)
returns table(starts_on date,ends_on date,currency text,timezone text) language plpgsql stable security definer set search_path='' as $$
begin
 if p_period='month' then
  return query select (b.month_start+case when p_next then interval '1 month' else interval '0' end)::date,
   (b.month_start+case when p_next then interval '2 months' else interval '1 month' end)::date,b.currency,b.timezone from private.workspace_sales_target_period(p_org) b;
 else
  return query select (case when p_next then f.period_end else f.period_start end)::date,
   (case when p_next then f.period_end+case p_period when 'quarter' then interval '3 months' else interval '1 year' end else f.period_end end)::date,
   f.currency::text,f.timezone::text from private.workspace_fiscal_sales_target_period(p_org,p_period) f;
 end if;
end; $$;

create function private.workspace_goal_manager(p_org uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select auth.jwt())->>'aal','')='aal2' and private.has_full_workspace_membership(p_org) is true
  and private.crm_allowed(p_org,'settings','settings.manage',true) is true and private.crm_allowed(p_org,'team','team.manage',true) is true
  and private.crm_allowed(p_org,'reports','reports.read',false) is true
$$;

create function public.workspace_goals(p_org uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); me record; manager boolean; tz text; today date; out_rows jsonb; g record; ok boolean; done numeric; module text;
 rows jsonb:='[]'::jsonb; lead_fields boolean; convert_fields boolean; deal_fields boolean; value_fields boolean; report boolean; pipeline_fields boolean; list_all boolean;
begin
 if actor is null then perform private.forbid(); end if;
 select m.id,m.team_id into me from public.organization_memberships m where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full';
 if not found or private.org_can_read(p_org) is not true then perform private.forbid(); end if;
 manager:=private.workspace_goal_manager(p_org);
 report:=private.crm_allowed(p_org,'reports','reports.read',false) is true;
 list_all:=manager or (report and private.permission_scope(p_org,'reports.read')='all');
 select b.timezone into tz from private.workspace_sales_target_period(p_org) b;
 today:=(statement_timestamp() at time zone tz)::date;
 lead_fields:=private.workspace_field_visible(p_org,'lead','created_at') and private.workspace_field_visible(p_org,'lead','owner_id');
 convert_fields:=private.workspace_field_visible(p_org,'lead','converted_at') and private.workspace_field_visible(p_org,'lead','owner_id') and private.workspace_field_visible(p_org,'lead','status_id');
 deal_fields:=private.workspace_field_visible(p_org,'deal','status') and private.workspace_field_visible(p_org,'deal','won_at') and private.workspace_field_visible(p_org,'deal','owner_id');
 value_fields:=private.workspace_field_visible(p_org,'deal','value') and private.workspace_field_visible(p_org,'deal','currency');
 pipeline_fields:=private.workspace_field_visible(p_org,'deal','pipeline_id');
 for g in
  select w.*,coalesce(d.name,t.name,nullif(btrim(pr.full_name),''),p.name) label,m.user_id member_user,
   case when w.department_id is not null then 'department' when w.team_id is not null then 'team' when w.membership_id is not null then 'employee'
    when w.pipeline_id is not null then 'pipeline' else 'organization' end scope
  from private.workspace_goals w left join public.departments d on d.organization_id=p_org and d.id=w.department_id
   left join public.teams t on t.organization_id=p_org and t.id=w.team_id
   left join public.organization_memberships m on m.organization_id=p_org and m.id=w.membership_id left join public.profiles pr on pr.id=m.user_id
   left join public.pipelines p on p.organization_id=p_org and p.id=w.pipeline_id
  where w.organization_id=p_org and w.ends_on>today-93 and (list_all or w.membership_id=me.id or (report and w.team_id is not null and w.team_id=me.team_id))
  order by w.ends_on desc,w.period,w.metric,w.id limit 200
 loop
  module:=case when g.metric in ('leads','conversions') then 'leads' else 'deals' end;
  -- Progress appears only when every counted record is one this person may read.
  ok:=case g.metric when 'leads' then lead_fields when 'conversions' then convert_fields when 'deals_won' then deal_fields else deal_fields and value_fields end
   and private.crm_allowed(p_org,module,module||'.read',false) is true and (g.pipeline_id is null or pipeline_fields);
  if g.membership_id is not null then ok:=ok and private.crm_can(p_org,module,module||'.read',g.member_user,false) is true;
  elsif g.team_id is not null or g.department_id is not null then
   ok:=ok and not exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.status='active'
    and (m.team_id=g.team_id or m.department_id=g.department_id) and private.crm_can(p_org,module,module||'.read',m.user_id,false) is not true);
  else ok:=ok and private.permission_scope(p_org,module||'.read')='all'; end if;
  done:=null;
  if ok and module='leads' then
   select count(*) into done from public.leads l where l.organization_id=p_org and l.deleted_at is null
    and case when g.metric='leads' then l.created_at else l.converted_at end>=g.starts_on::timestamp at time zone tz
    and case when g.metric='leads' then l.created_at else l.converted_at end<least(g.ends_on::timestamp at time zone tz,statement_timestamp())
    and (g.scope='organization' or l.owner_id=g.member_user or exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=l.owner_id
      and m.status='active' and (m.team_id=g.team_id or m.department_id=g.department_id)));
  elsif ok then
   select case when g.metric='revenue' then coalesce(sum(x.value) filter(where x.currency=g.currency),0) else count(*) end into done from public.deals x
    where x.organization_id=p_org and x.deleted_at is null and x.status='won' and x.won_at>=g.starts_on::timestamp at time zone tz
    and x.won_at<least(g.ends_on::timestamp at time zone tz,statement_timestamp())
    and (g.scope='organization' or x.pipeline_id=g.pipeline_id or x.owner_id=g.member_user or exists(select 1 from public.organization_memberships m
      where m.organization_id=p_org and m.user_id=x.owner_id and m.status='active' and (m.team_id=g.team_id or m.department_id=g.department_id)));
  end if;
  rows:=rows||jsonb_build_object('id',g.id,'metric',g.metric,'period',g.period,'starts_on',g.starts_on,'ends_on',g.ends_on-1,'scope',g.scope,'name',g.label,
   'target',g.target::text,'currency',g.currency,'achieved',done::text,'percentage',case when done is not null then round(done*100/g.target,1)::text end,'mine',g.membership_id is not null and g.membership_id=me.id,
   'state',case when g.starts_on>today then 'upcoming' when g.ends_on<=today then 'ended' else 'current' end);
 end loop;
 out_rows:=jsonb_build_object('can_set',manager,'rows',rows);
 if manager then
  out_rows:=out_rows||jsonb_build_object('options',jsonb_build_object(
   'department',(select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',d.name) order by d.name),'[]'::jsonb) from public.departments d where d.organization_id=p_org and d.archived_at is null),
   'team',(select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.name) order by t.name),'[]'::jsonb) from public.teams t where t.organization_id=p_org and t.archived_at is null),
   'employee',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',x.name) order by x.name,x.id),'[]'::jsonb) from (
     select m.id,coalesce(nullif(btrim(p.full_name),''),'—') name from public.organization_memberships m left join public.profiles p on p.id=m.user_id
     where m.organization_id=p_org and m.status='active' and m.license_key='full' order by 2,1 limit 300) x),
   'pipeline',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name) order by p.name),'[]'::jsonb) from public.pipelines p where p.organization_id=p_org)));
 end if;
 return out_rows;
end; $$;

create function public.set_workspace_goal(p_org uuid,p_goal jsonb) returns text language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); v_metric text:=p_goal->>'metric'; v_period text:=p_goal->>'period'; v_scope text:=p_goal->>'scope'; v_ref uuid; v_target numeric; p record; new_id uuid;
begin
 if actor is null or private.workspace_goal_manager(p_org) is not true then perform private.forbid(); end if;
 if coalesce(v_metric,'') not in ('leads','conversions','deals_won','revenue') or coalesce(v_period,'') not in ('month','quarter','year')
  or coalesce(v_scope,'') not in ('organization','department','team','employee','pipeline') or coalesce(p_goal->>'target','') !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$'
  or (v_scope<>'organization' and coalesce(p_goal->>'ref','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') then perform private.fail('Enter a valid goal.'); end if;
 v_target:=(p_goal->>'target')::numeric;
 if v_scope<>'organization' then v_ref:=(p_goal->>'ref')::uuid; end if;
 if v_target<=0 or (v_metric<>'revenue' and v_target<>trunc(v_target)) then perform private.fail('Enter a valid goal.'); end if;
 if v_scope='pipeline' and v_metric not in ('deals_won','revenue') then perform private.fail('Pipeline goals count won deals or revenue.'); end if;
 if v_metric='revenue' and (v_scope='organization' or (v_period='month' and v_scope<>'pipeline')) then
  perform private.fail('Set this revenue target in the existing sales target panel.'); end if;
 if not exists(select 1 where v_scope='organization'
  union all select 1 from public.departments x where v_scope='department' and x.organization_id=p_org and x.id=v_ref and x.archived_at is null
  union all select 1 from public.teams x where v_scope='team' and x.organization_id=p_org and x.id=v_ref and x.archived_at is null
  union all select 1 from public.organization_memberships x where v_scope='employee' and x.organization_id=p_org and x.id=v_ref and x.status='active' and x.license_key='full'
  union all select 1 from public.pipelines x where v_scope='pipeline' and x.organization_id=p_org and x.id=v_ref) then perform private.forbid(); end if;
 select * into p from private.workspace_goal_period(p_org,v_period,coalesce((p_goal->>'next')::boolean,false));
 if not found then perform private.fail('Period unavailable.'); end if;
 insert into private.workspace_goals as g(organization_id,metric,period,starts_on,ends_on,department_id,team_id,membership_id,pipeline_id,target,currency,configured_by)
  values(p_org,v_metric,v_period,p.starts_on,p.ends_on,case when v_scope='department' then v_ref end,case when v_scope='team' then v_ref end,
   case when v_scope='employee' then v_ref end,case when v_scope='pipeline' then v_ref end,v_target,case when v_metric='revenue' then p.currency end,actor)
  on conflict(organization_id,metric,period,starts_on,coalesce(department_id,team_id,membership_id,pipeline_id,organization_id),coalesce(currency,''))
  do update set target=excluded.target,ends_on=excluded.ends_on,configured_by=actor,configured_at=now() where g.target is distinct from excluded.target
  returning id into new_id;
 if new_id is null then return 'unchanged'; end if;
 perform private.log_audit('organization',p_org,'workspace.goal.configured','workspace_goals',new_id,null,
  jsonb_build_object('metric',v_metric,'period',v_period,'scope',v_scope,'starts_on',p.starts_on,'target',v_target));
 return 'saved';
end; $$;

create function public.remove_workspace_goal(p_org uuid,p_id uuid) returns text language plpgsql volatile security definer set search_path='' as $$
declare gone record;
begin
 if (select auth.uid()) is null or private.workspace_goal_manager(p_org) is not true then perform private.forbid(); end if;
 delete from private.workspace_goals g where g.organization_id=p_org and g.id=p_id returning g.metric,g.period,g.starts_on into gone;
 if not found then return 'missing'; end if;
 perform private.log_audit('organization',p_org,'workspace.goal.removed','workspace_goals',p_id,null,jsonb_build_object('metric',gone.metric,'period',gone.period,'starts_on',gone.starts_on));
 return 'removed';
end; $$;

-- This month's revenue targets side by side, so a manager can see what is not yet allocated.
create function public.workspace_target_allocation(p_org uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare b record;
begin
 if (select auth.uid()) is null or private.has_full_workspace_membership(p_org) is not true
  or private.crm_allowed(p_org,'settings','settings.manage',false) is not true or private.crm_allowed(p_org,'team','team.manage',false) is not true
  or private.crm_allowed(p_org,'reports','reports.read',false) is not true or private.permission_scope(p_org,'deals.read') is distinct from 'all'
  or private.workspace_field_visible(p_org,'deal','value') is not true then perform private.forbid(); end if;
 select * into b from private.workspace_sales_target_period(p_org);
 return (with people as (
   select m.team_id,s.target from private.workspace_personal_sales_targets s join public.organization_memberships m on m.id=s.membership_id
   where m.organization_id=p_org and m.status='active' and s.month_start=b.month_start and s.currency=b.currency),
  teams as (
   select t.id,t.name,s.target,(select coalesce(sum(p.target),0) from people p where p.team_id=t.id) people from public.teams t
   left join private.workspace_team_sales_targets s on s.organization_id=p_org and s.team_id=t.id and s.month_start=b.month_start and s.currency=b.currency
   where t.organization_id=p_org and t.archived_at is null)
  select jsonb_build_object('month',b.month_start,'currency',b.currency,
   'organization',(select o.target::text from private.workspace_monthly_sales_targets o where o.organization_id=p_org and o.month_start=b.month_start and o.currency=b.currency),
   'departments',(select coalesce(sum(d.target),0)::text from private.workspace_department_sales_targets d join public.departments x on x.organization_id=p_org and x.id=d.department_id and x.archived_at is null
     where d.organization_id=p_org and d.month_start=b.month_start and d.currency=b.currency),
   'teams',(select coalesce(sum(target),0)::text from teams),'employees',(select coalesce(sum(target),0)::text from people),
   'rows',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'target',target::text,'employees',people::text) order by name,id),'[]'::jsonb) from teams where target is not null or people>0)));
end; $$;
revoke all on function private.workspace_goal_period(uuid,text,boolean),private.workspace_goal_manager(uuid),public.workspace_goals(uuid),
 public.set_workspace_goal(uuid,jsonb),public.remove_workspace_goal(uuid,uuid),public.workspace_target_allocation(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_goals(uuid),public.set_workspace_goal(uuid,jsonb),public.remove_workspace_goal(uuid,uuid),public.workspace_target_allocation(uuid) to authenticated;
