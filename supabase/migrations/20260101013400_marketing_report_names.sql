-- The marketing report used the same names for its settings and its columns, so PostgreSQL refused to run it.
create or replace function public.workspace_marketing_report(p_org uuid,p_dimension text,p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare zone text; money text; show_qualified boolean; show_converted boolean; show_won boolean; show_amount boolean; needed text[];
begin
 if private.has_full_workspace_membership(p_org) is not true
  or private.crm_allowed(p_org,'marketing','marketing.read',false) is not true
  or private.crm_allowed(p_org,'leads','leads.read',false) is not true then perform private.forbid(); end if;
 needed:=case p_dimension when 'source' then array['source_id'] when 'campaign' then array['campaign_id'] when 'channel' then array['campaign_id']
  when 'utm' then array['utm','utm_source'] when 'month' then array[]::text[] end;
 if needed is null or p_from is null or p_to is null or p_to-p_from not between 0 and 365 then
  raise exception 'Invalid marketing report' using errcode='22023'; end if;
 if exists(select 1 from unnest(needed||array['created_at']) f(field) where private.workspace_field_visible(p_org,'lead',f.field) is not true) 
  or (p_dimension='source' and private.workspace_lead_source_visible(p_org) is not true) then perform private.forbid(); end if;
 show_qualified:=private.workspace_field_visible(p_org,'lead','qualified_at') is true;
 show_converted:=private.workspace_field_visible(p_org,'lead','converted_at') is true;
 show_won:=coalesce(private.crm_allowed(p_org,'deals','deals.read',false),false)
  and not exists(select 1 from unnest(array['status','won_at','lead_id']) f(field) where private.workspace_field_visible(p_org,'deal',f.field) is not true);
 show_amount:=show_won and private.workspace_field_visible(p_org,'deal','value') is true and private.workspace_field_visible(p_org,'deal','currency') is true;
 select o.timezone,o.currency into zone,money from public.organizations o where o.id=p_org;
 return (with chosen as (
   select l.id,l.qualified_at,l.converted_at,
    case p_dimension when 'source' then s.name when 'campaign' then c.name when 'channel' then c.channel
     when 'month' then to_char(l.created_at at time zone zone,'YYYY-MM')
     else case when u.src is null then null when u.src in ('facebook','fb') then 'facebook' when u.src in ('instagram','ig') then 'instagram'
      when u.src in ('meta','google','bing','linkedin','tiktok','newsletter','direct','referral') then u.src else 'other' end end label
   from public.leads l
    left join public.lead_sources s on s.organization_id=l.organization_id and s.id=l.source_id
    left join public.campaigns c on c.organization_id=l.organization_id and c.id=l.campaign_id
    cross join lateral (select coalesce(nullif(lower(btrim(left(l.utm->>'utm_source',64))),''),nullif(lower(btrim(left(l.utm->>'source',64))),'')) src) u
   where l.organization_id=p_org and l.deleted_at is null
    and l.created_at>=(p_from::timestamp at time zone zone) and l.created_at<((p_to+1)::timestamp at time zone zone)
    and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
  ), wins as (
   select h.id,count(*) n,coalesce(sum(d.value) filter(where d.currency=money),0) total,count(*) filter(where d.currency is distinct from money) other
   from chosen h join public.deals d on d.organization_id=p_org and d.lead_id=h.id and d.status='won' and d.deleted_at is null
   where show_won and private.crm_can(p_org,'deals','deals.read',d.owner_id,false) group by h.id
  ), grouped as (
   select h.label,count(*) leads,count(*) filter(where h.qualified_at is not null) qualified,count(*) filter(where h.converted_at is not null) converted,
    coalesce(sum(w.n),0) won,coalesce(sum(w.total),0) won_value,coalesce(sum(w.other),0) other
   from chosen h left join wins w on w.id=h.id group by h.label
  )
  select jsonb_build_object('currency',money,'groups',(select count(*) from grouped),
   'other_currency',case when show_amount then coalesce((select sum(g.other) from grouped g),0) else 0 end,
   'rows',coalesce((select jsonb_agg(jsonb_build_object('label',g.label,'leads',g.leads,'qualified',case when show_qualified then g.qualified end,
     'converted',case when show_converted then g.converted end,'won',case when show_won then g.won end,'won_value',case when show_amount then g.won_value::text end)
     order by case when p_dimension='month' then g.label end,g.leads desc,g.label) from (select * from grouped order by leads desc,label limit 100) g),'[]')));
end; $$;

revoke all on function public.workspace_marketing_report(uuid,text,date,date) from public,anon,authenticated,service_role;
grant execute on function public.workspace_marketing_report(uuid,text,date,date) to authenticated;
