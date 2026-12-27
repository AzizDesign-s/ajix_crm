-- Campaign performance reads stored CRM attribution; it does not model provider spend.
create index workspace_campaign_leads_idx on public.leads (organization_id,campaign_id,owner_id)
  where campaign_id is not null and deleted_at is null;

create function public.workspace_campaign_performance(p_org uuid,p_offset int default 0,p_limit int default 25)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare payload jsonb; attributed boolean; qualified boolean; converted boolean; budget_visible boolean;
begin
  if not coalesce(private.crm_allowed(p_org,'marketing','marketing.read',false),false)
    or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
      and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full')
  then perform private.forbid(); end if;
  attributed := coalesce(private.crm_allowed(p_org,'leads','leads.read',false)
    and private.workspace_field_visible(p_org,'lead','campaign_id'),false);
  qualified := attributed and coalesce(private.workspace_field_visible(p_org,'lead','qualified_at')
    and private.workspace_field_visible(p_org,'lead','status_id')
    and private.workspace_field_visible(p_org,'lead','status'),false);
  converted := attributed and coalesce(private.workspace_field_visible(p_org,'lead','converted_at')
    and private.workspace_field_visible(p_org,'lead','status_id')
    and private.workspace_field_visible(p_org,'lead','status'),false);
  budget_visible := coalesce(private.crm_allowed(p_org,'marketing','marketing.manage',false),false);
  with page as (
    select c.id,c.name,c.channel,c.status,c.utm_campaign,c.created_at,
      case when budget_visible then c.budget end as planned_budget,
      case when budget_visible and c.budget is not null then c.currency end as budget_currency
    from public.campaigns c where c.organization_id=p_org
    order by c.created_at desc,c.id desc
    offset greatest(0,least(20000,coalesce(p_offset,0))) limit greatest(1,least(100,coalesce(p_limit,25)))
  ), counts as (
    select p.*,
      case when attributed then tally.visible_leads end as visible_leads,
      case when qualified then tally.qualified_leads end as qualified_leads,
      case when converted then tally.converted_leads end as converted_leads
    from page p
    cross join lateral (
      select count(*) as visible_leads,
        count(*) filter(where l.qualified_at is not null) as qualified_leads,
        count(*) filter(where l.converted_at is not null) as converted_leads
      from public.leads l
      where attributed and l.organization_id=p_org and l.campaign_id=p.id and l.deleted_at is null
        and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
    ) tally
  )
  select jsonb_build_object(
    'total',(select count(*) from public.campaigns c where c.organization_id=p_org),
    'counts_available',attributed,'budget_visible',budget_visible,
    'rows',coalesce((select jsonb_agg(to_jsonb(r)-'created_at' order by r.created_at desc,r.id desc) from counts r),'[]'::jsonb)
  ) into payload;
  return payload;
end;
$$;
revoke all on function public.workspace_campaign_performance(uuid,int,int) from public,anon,authenticated,service_role;
grant execute on function public.workspace_campaign_performance(uuid,int,int) to authenticated;

-- Existing pickers can still read campaign identifiers and activity state. Financial
-- fields now come only from the authorized projection, not the Data API table.
revoke select on public.campaigns from public,anon,authenticated;
revoke select (budget,currency) on public.campaigns from public,anon,authenticated;
grant select (id,organization_id,name,channel,status,starts_on,ends_on,utm_campaign,created_at,updated_at) on public.campaigns to authenticated;
