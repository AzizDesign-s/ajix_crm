create table private.workspace_team_sales_targets(
 organization_id uuid not null, team_id uuid not null,
 month_start date not null check(extract(day from month_start)=1),
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 target numeric(14,2) not null check(target>0),
 configured_by uuid references auth.users(id) on delete set null,
 primary key(organization_id,team_id,month_start,currency),
 foreign key(organization_id,team_id) references public.teams(organization_id,id) on delete cascade
);
alter table private.workspace_team_sales_targets enable row level security;
revoke all on private.workspace_team_sales_targets from public,anon,authenticated,service_role;

create function private.workspace_sales_target_teams(p_org uuid)
returns table(id uuid,name text)
language sql stable security definer set search_path='' as $$
 select t.id,t.name
 from public.organization_memberships m
 join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
 join public.teams t on t.organization_id=m.organization_id
 where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
  and private.crm_allowed(p_org,'reports','reports.read',false)
  and private.crm_allowed(p_org,'deals','deals.read',false)
  and private.permission_scope(p_org,'reports.read') in ('team','all')
  and private.permission_scope(p_org,'deals.read') in ('team','all')
  and (r.is_superuser or not exists(
   select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=r.id and f.entity='deal'
    and f.field in ('value','currency','owner_id','status','won_at') and f.access='hidden'))
  and (
    (private.crm_allowed(p_org,'team','team.manage',false)
      and private.permission_scope(p_org,'reports.read')='all' and private.permission_scope(p_org,'deals.read')='all')
    or (m.team_id=t.id and (t.leader_id=m.user_id or private.crm_allowed(p_org,'team','team.manage',false)))
  );
$$;
revoke all on function private.workspace_sales_target_teams(uuid) from public,anon,authenticated,service_role;

create function public.workspace_team_sales_targets(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare period record; data jsonb; can_set boolean;
begin
 if not exists(select 1 from private.workspace_sales_target_teams(p_org)) then perform private.forbid(); end if;
 select * into period from private.workspace_sales_target_period(p_org);
 can_set:=coalesce((select auth.jwt())->>'aal','')='aal2'
  and private.crm_allowed(p_org,'settings','settings.manage',true)
  and private.crm_allowed(p_org,'team','team.manage',true);
 select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'target',s.target::text,
  'won',a.won::text,'percentage',case when s.target>0 then round(a.won*100/s.target,1)::text end) order by t.name,t.id),'[]')
 into data
 from (select * from private.workspace_sales_target_teams(p_org) order by name,id limit 50) t
 left join private.workspace_team_sales_targets s on s.organization_id=p_org and s.team_id=t.id
   and s.month_start=period.month_start and s.currency=period.currency
 cross join lateral (
   select coalesce(sum(d.value),0) won from public.deals d
   join public.organization_memberships m on m.organization_id=d.organization_id and m.user_id=d.owner_id
      and m.status='active' and m.team_id=t.id
   where d.organization_id=p_org and d.status='won' and d.deleted_at is null and d.currency=period.currency
     and d.won_at>=period.month_start::timestamp at time zone period.timezone
     and d.won_at<least(((period.month_start+interval '1 month') at time zone period.timezone),statement_timestamp())
     and private.crm_can(p_org,'deals','deals.read',d.owner_id,false)
 ) a;
 return jsonb_build_object('month',period.month_start,'currency',period.currency,'timezone',period.timezone,
   'can_set',can_set,'rows',data,'more',(select count(*)>50 from private.workspace_sales_target_teams(p_org)));
end;
$$;

create function public.set_workspace_team_sales_target(p_org uuid,p_team uuid,p_month date,p_currency text,p_target numeric)
returns text language plpgsql security definer set search_path='' as $$
declare period record;
begin
 if coalesce((select auth.jwt())->>'aal','')<>'aal2'
   or not coalesce(private.crm_allowed(p_org,'settings','settings.manage',true),false)
   or not coalesce(private.crm_allowed(p_org,'team','team.manage',true),false)
   or not exists(select 1 from private.workspace_sales_target_teams(p_org) where id=p_team)
  then perform private.forbid(); end if;
 if p_target is null or p_target<=0 or p_target>=1000000000000 or p_target<>trunc(p_target,2)
   then perform private.fail('Invalid team sales target.'); end if;
 select * into period from private.workspace_sales_target_period(p_org);
 if p_month is distinct from period.month_start or p_currency is distinct from period.currency then return 'stale'; end if;
 insert into private.workspace_team_sales_targets as prev(organization_id,team_id,month_start,currency,target,configured_by)
 values(p_org,p_team,p_month,p_currency,p_target,(select auth.uid()))
 on conflict(organization_id,team_id,month_start,currency)
 do update set target=excluded.target,configured_by=excluded.configured_by where prev.target is distinct from excluded.target;
 if not found then return 'unchanged'; end if;
 perform private.log_audit('organization',p_org,'team_sales_target.configured','teams',p_team,null,
   jsonb_build_object('month',p_month,'currency',p_currency,'target',p_target));
 return 'saved';
end;
$$;
revoke all on function public.workspace_team_sales_targets(uuid),public.set_workspace_team_sales_target(uuid,uuid,date,text,numeric)
from public,anon,authenticated,service_role;
grant execute on function public.workspace_team_sales_targets(uuid),public.set_workspace_team_sales_target(uuid,uuid,date,text,numeric)
to authenticated;
