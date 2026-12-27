-- Non-financial stage aging and velocity; durations require matching real history.
create function public.workspace_pipeline_stage_timing(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not coalesce(private.crm_allowed(p_org,'reports','reports.read',false),false)
   or not coalesce(private.crm_allowed(p_org,'deals','deals.read',false),false)
   or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
      and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full')
   or not coalesce(private.workspace_field_visible(p_org,'deal','stage_id'),false)
   or not coalesce(private.workspace_field_visible(p_org,'deal','pipeline_id'),false)
   or not coalesce(private.workspace_field_visible(p_org,'deal','status'),false)
  then perform private.forbid(); end if;
 with deals_visible as materialized (
   select d.id,d.stage_id,d.pipeline_id,d.status
   from public.deals d where d.organization_id=p_org and d.deleted_at is null
     and private.workspace_report_row_visible(p_org,'deals','deals.read',d.owner_id)
 ), aging as (
   select d.stage_id, count(*) open_count,
    count(*) filter(where h.id is null or h.to_stage_id<>d.stage_id or h.to_status<>d.status) missing_count,
    round(avg(extract(epoch from (statement_timestamp()-h.changed_at)))
      filter(where h.to_stage_id=d.stage_id and h.to_status=d.status)) open_average_seconds
   from deals_visible d
   left join lateral (
     select v.id,v.to_stage_id,v.to_status,v.changed_at from public.deal_stage_history v
     where v.organization_id=p_org and v.deal_id=d.id and v.changed_at<=statement_timestamp()
     order by v.changed_at desc,v.id desc limit 1
   ) h on true
   where d.status='open' group by d.stage_id
 ), velocity as (
   select h.from_stage_id stage_id,count(*) exits_count,
    count(*) filter(where entry.id is null or entry.to_stage_id<>h.from_stage_id or entry.to_status<>'open') missing_exit_count,
    round(avg(extract(epoch from (h.changed_at-entry.changed_at)))
      filter(where entry.to_stage_id=h.from_stage_id and entry.to_status='open')) exit_average_seconds
   from public.deal_stage_history h join deals_visible d on d.id=h.deal_id
   left join lateral (
     select v.id,v.to_stage_id,v.to_status,v.changed_at from public.deal_stage_history v
     where v.organization_id=p_org and v.deal_id=h.deal_id and v.changed_at<h.changed_at
     order by v.changed_at desc,v.id desc limit 1
   ) entry on true
   where h.organization_id=p_org and h.from_stage_id is not null and h.from_status='open'
      and h.to_stage_id<>h.from_stage_id and h.changed_at>=statement_timestamp()-interval '30 days'
      and h.changed_at<=statement_timestamp()
   group by h.from_stage_id
 ), bounded as (
   select s.id,s.name,s.name_ar,p.name pipeline,coalesce(a.open_count,0) open_count,
     coalesce(a.missing_count,0) missing_count,a.open_average_seconds,
     coalesce(v.exits_count,0) exits_count,coalesce(v.missing_exit_count,0) missing_exit_count,v.exit_average_seconds
   from public.pipeline_stages s join public.pipelines p on p.organization_id=s.organization_id and p.id=s.pipeline_id
   left join aging a on a.stage_id=s.id left join velocity v on v.stage_id=s.id
   where s.organization_id=p_org and (a.stage_id is not null or v.stage_id is not null)
   order by p.name,s.sort_order,s.id limit 101
 ), page as (
   select * from bounded limit 100
 )
 select jsonb_build_object('more',(select count(*)>100 from bounded),
   'rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]')) into result;
 return result;
end;
$$;
revoke all on function public.workspace_pipeline_stage_timing(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_pipeline_stage_timing(uuid) to authenticated;
