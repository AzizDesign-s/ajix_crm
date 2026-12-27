-- Organization-wide target comparison, separate from the user's rolling forecast horizon.
create index deals_workspace_open_forecast_month_idx on public.deals(organization_id,currency,expected_close_date)
  where deleted_at is null and status='open' and expected_close_date is not null;

create function public.workspace_monthly_target_forecast(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_role uuid; v_super boolean; base record;
  v_now timestamptz:=statement_timestamp(); v_today date; next_month date;
  v_target numeric; wins numeric; forecast numeric; open_count bigint;
begin
  perform private.require_workspace_full_sales_metrics(p_org);
  select r.id,r.is_superuser into v_role,v_super
    from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;
  if not v_super and exists(select 1 from public.field_permissions f
    where f.organization_id=p_org and f.role_id=v_role and f.entity='deal' and f.access='hidden'
      and f.field in ('status','value','currency','probability','expected_close_date','won_at','stage_id','pipeline_id'))
    then perform private.forbid(); end if;
  select * into base from private.workspace_sales_target_period(p_org);
  if not found then return null; end if;
  v_today:=(v_now at time zone base.timezone)::date;
  next_month:=(base.month_start+interval '1 month')::date;
  select t.target into v_target from private.workspace_monthly_sales_targets t
    where t.organization_id=p_org and t.month_start=base.month_start and t.currency=base.currency;
  select coalesce(sum(d.value),0) into wins from public.deals d
    where d.organization_id=p_org and d.currency=base.currency and d.deleted_at is null and d.status='won'
      and d.won_at>=base.month_start::timestamp at time zone base.timezone and d.won_at<=v_now
      and private.crm_can(p_org,'deals','deals.read',d.owner_id,false);
  select coalesce(round(sum(d.value*coalesce(d.probability,s.probability)/100.0), case when base.currency in ('BHD','KWD','OMR') then 3 else 2 end),0),count(*)
    into forecast,open_count
    from public.deals d join public.pipeline_stages s on s.organization_id=d.organization_id and s.pipeline_id=d.pipeline_id and s.id=d.stage_id
    where d.organization_id=p_org and d.currency=base.currency and d.deleted_at is null and d.status='open'
      and d.expected_close_date>=v_today and d.expected_close_date<next_month
      and private.crm_can(p_org,'deals','deals.read',d.owner_id,false);
  return jsonb_build_object('month',base.month_start,'today',v_today,'timezone',base.timezone,'currency',base.currency,
    'target',v_target::text,'booked',wins::text,'weighted',forecast::text,'open_count',open_count,'projected',(wins+forecast)::text,
    'variance',case when v_target is not null then (wins+forecast-v_target)::text end);
end; $$;
revoke all on function public.workspace_monthly_target_forecast(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_monthly_target_forecast(uuid) to authenticated;

