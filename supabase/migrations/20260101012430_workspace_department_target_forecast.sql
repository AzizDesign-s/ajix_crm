-- Explicit department forecast keeps the existing organization-wide All gates.
-- Membership of a department or its manager never grants record access.
create or replace function public.workspace_department_sales_targets(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  base record; data jsonb; can_set boolean; forecast_allowed boolean;
  v_now timestamptz:=statement_timestamp(); v_today date; next_month date;
begin
  if not exists(select 1 from private.workspace_sales_target_departments(p_org)) then perform private.forbid(); end if;
  select * into base from private.workspace_sales_target_period(p_org);
  if not found then perform private.forbid(); end if;
  v_today:=(v_now at time zone base.timezone)::date;
  next_month:=(base.month_start+interval '1 month')::date;
  can_set:=coalesce((select auth.jwt())->>'aal','')='aal2'
    and private.crm_allowed(p_org,'settings','settings.manage',true)
    and private.crm_allowed(p_org,'team','team.manage',true);
  select coalesce(r.is_superuser or not exists(
      select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=r.id and f.entity='deal'
        and f.field in ('probability','stage_id','pipeline_id','expected_close_date') and f.access='hidden'),false)
    into forecast_allowed
    from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;

  with departments as (
    select candidate.id,candidate.name,not exists(
      select 1 from public.organization_memberships member
      where member.organization_id=p_org and member.department_id=candidate.id and member.status='active'
        and (not coalesce(private.crm_can(p_org,'deals','deals.read',member.user_id,false),false)
          or not coalesce(private.crm_can(p_org,'reports','reports.read',member.user_id,false),false))
    ) as complete
    from (select * from private.workspace_sales_target_departments(p_org) order by name,id limit 50) candidate
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',t.id,'name',t.name,'target',s.target::text,
    'won',case when t.complete then a.won::text end,
    'percentage',case when t.complete and s.target>0 then round(a.won*100/s.target,1)::text end,
    'forecast',case when t.complete and forecast_allowed then jsonb_build_object(
      'month',base.month_start,'today',v_today,'timezone',base.timezone,'currency',base.currency,
      'target',s.target::text,'booked',a.won::text,'weighted',f.weighted::text,'open_count',f.open_count,
      'projected',(a.won+f.weighted)::text,
      'variance',case when s.target is not null then (a.won+f.weighted-s.target)::text end) end
  ) order by t.name,t.id),'[]') into data
  from departments t
  left join private.workspace_department_sales_targets s on s.organization_id=p_org and s.department_id=t.id
    and s.month_start=base.month_start and s.currency=base.currency
  cross join lateral (
    select coalesce(sum(d.value),0) won
      from public.deals d join public.organization_memberships m
        on m.organization_id=d.organization_id and m.user_id=d.owner_id and m.status='active' and m.department_id=t.id
      where t.complete and d.organization_id=p_org and d.status='won' and d.deleted_at is null and d.currency=base.currency
        and d.won_at>=base.month_start::timestamp at time zone base.timezone and d.won_at<=v_now
        and private.crm_can(p_org,'deals','deals.read',d.owner_id,false)
        and private.crm_can(p_org,'reports','reports.read',d.owner_id,false)
  ) a
  cross join lateral (
    select coalesce(round(sum(d.value*coalesce(d.probability,stage.probability)/100.0),
      case when base.currency in ('BHD','KWD','OMR') then 3 else 2 end),0) weighted,count(*) open_count
      from public.deals d join public.organization_memberships m
        on m.organization_id=d.organization_id and m.user_id=d.owner_id and m.status='active' and m.department_id=t.id
      join public.pipeline_stages stage
        on stage.organization_id=d.organization_id and stage.pipeline_id=d.pipeline_id and stage.id=d.stage_id
      where t.complete and forecast_allowed and d.organization_id=p_org and d.status='open'
        and d.deleted_at is null and d.currency=base.currency
        and d.expected_close_date>=v_today and d.expected_close_date<next_month
        and private.crm_can(p_org,'deals','deals.read',d.owner_id,false)
        and private.crm_can(p_org,'reports','reports.read',d.owner_id,false)
  ) f;
  return jsonb_build_object('month',base.month_start,'currency',base.currency,'timezone',base.timezone,
    'can_set',can_set,'rows',data,'more',(select count(*)>50 from private.workspace_sales_target_departments(p_org)));
end; $$;
revoke all on function public.workspace_department_sales_targets(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_department_sales_targets(uuid) to authenticated;
