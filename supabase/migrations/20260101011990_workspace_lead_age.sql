-- Actual age since creation, never a proxy for time spent in status.
create function public.workspace_lead_age(p_org uuid,p_min_days integer,p_only_unassigned boolean,p_page integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare data jsonb;
begin
 if p_min_days is null or p_min_days not in (7,14,30) or p_page is null or p_page not between 1 and 1000
    or p_only_unassigned is null
    or not coalesce(private.crm_allowed(p_org,'leads','leads.read',false),false)
    or not coalesce(private.workspace_field_visible(p_org,'lead','created_at'),false)
    or not coalesce(private.workspace_field_visible(p_org,'lead','full_name'),false)
    or not coalesce(private.workspace_field_visible(p_org,'lead','status_id'),false)
    or (p_only_unassigned and not coalesce(private.workspace_field_visible(p_org,'lead','owner_id'),false))
 then perform private.forbid(); end if;
 with slice as (
    select l.id,l.full_name,l.created_at,
      floor(extract(epoch from(statement_timestamp()-l.created_at))/86400)::integer as age_days
    from public.leads l join public.lead_statuses s on s.organization_id=l.organization_id and s.id=l.status_id
    where l.organization_id=p_org and l.deleted_at is null and l.archived_at is null and l.converted_at is null
      and s.category not in ('converted','unqualified') and isfinite(l.created_at)
      and l.created_at<=statement_timestamp()-make_interval(hours=>p_min_days*24)
      and (not p_only_unassigned or l.owner_id is null)
      and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
    order by l.created_at,l.id offset (p_page-1)*50 limit 51
 ), page as (select * from slice order by created_at,id limit 50)
 select jsonb_build_object('more',(select count(*)>50 from slice),
   'rows',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',full_name,'age_days',age_days) order by created_at,id) from page),'[]'))
 into data;
 return data;
end;
$$;
revoke all on function public.workspace_lead_age(uuid,integer,boolean,integer) from public,anon,authenticated,service_role;
grant execute on function public.workspace_lead_age(uuid,integer,boolean,integer) to authenticated;
