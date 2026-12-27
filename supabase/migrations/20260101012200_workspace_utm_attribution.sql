-- Observed CRM UTM values are arbitrarily authored strings. Only fixed categories leave this RPC.
create function public.workspace_utm_attribution_summary(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $utm$
declare from_day date:=(statement_timestamp() at time zone 'UTC')::date-29;
        to_day date:=(statement_timestamp() at time zone 'UTC')::date;
begin
  if not coalesce(private.crm_allowed(p_org,'marketing','marketing.read',false)
    and private.crm_allowed(p_org,'leads','leads.read',false),false)
    or not coalesce(private.workspace_field_visible(p_org,'lead','utm'),false)
    or not coalesce(private.workspace_field_visible(p_org,'lead','utm_source'),false)
    or not coalesce(private.workspace_field_visible(p_org,'lead','utm_medium'),false)
    or not coalesce(private.workspace_field_visible(p_org,'lead','created_at'),false) then perform private.forbid(); end if;
  return (with observed as (
     select coalesce(nullif(lower(btrim(left(l.utm->>'utm_source',64))),''),nullif(lower(btrim(left(l.utm->>'source',64))),'')) as src,
            coalesce(nullif(lower(btrim(left(l.utm->>'utm_medium',64))),''),nullif(lower(btrim(left(l.utm->>'medium',64))),'')) as med
     from public.leads l
     where l.organization_id=p_org and l.deleted_at is null
       and l.created_at>=(from_day::timestamp at time zone 'UTC')
       and l.created_at<((to_day+1)::timestamp at time zone 'UTC')
       and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
   ), classified as (
     select case
       when src is null then 'unattributed'
       when src in ('facebook','fb') then 'facebook'
       when src in ('instagram','ig') then 'instagram'
       when src='meta' then 'meta'
       when src in ('google','bing','linkedin','tiktok','newsletter','direct','referral') then src
       else 'other' end as source,
     case
       when med is null then 'unattributed'
       when med in ('cpc','ppc','paid_click') then 'paid_click'
       when med in ('paid_social','social_paid') then 'paid_social'
       when med in ('paid_search','search_paid') then 'paid_search'
       when med in ('organic','organic_search') then med
       when med in ('social','organic_social') then 'organic_social'
       when med in ('email','referral','direct') then med
       else 'other' end as medium
     from observed
   ), grouped as (select source,medium,count(*) as count from classified group by source,medium)
   select jsonb_build_object('from_day',from_day,'to_day',to_day,'truncated',(select count(*)>25 from grouped),
     'rows',coalesce((select jsonb_agg(to_jsonb(q) order by q.count desc,q.source,q.medium)
       from (select source,medium,count from grouped order by count desc,source,medium limit 25) q),'[]'::jsonb)));
end;
$utm$;
revoke all on function public.workspace_utm_attribution_summary(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_utm_attribution_summary(uuid) to authenticated;
