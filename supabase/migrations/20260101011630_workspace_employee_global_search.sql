-- Employee search is limited to the same manager/MFA/rank boundary as employee detail; no email or contact info.
-- Extend the permission-safe search to Products and Task checklists (same limits and tenant policy).
-- Search predicates and result summaries obey the same hidden-field projection.
-- Existing raw table grants remain unchanged; this secures the global search RPC.
create or replace function public.global_search(p_org uuid,p_query text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_role uuid;
  v_super boolean;
  v_pattern text;
  v_lead jsonb;
  v_contact jsonb;
  v_company jsonb;
  v_deal jsonb;
  v_quote jsonb;
  v_product jsonb;
  v_task jsonb;
  v_role_rank int;
  v_team_search boolean;
  v_result jsonb;
begin
  if p_query is null or char_length(btrim(p_query)) < 2 then return null; end if;
  if private.org_access_level(p_org) not in ('read','write') then perform private.forbid(); end if;
  select r.id,r.is_superuser,r.rank into v_role,v_super,v_role_rank from public.organization_memberships m
  join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
  where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;
  v_pattern := '%' || replace(replace(replace(left(btrim(p_query),80),'\','\\'),'%','\%'),'_','\_') || '%';
  v_lead := private.workspace_remove_hidden_projection(p_org,v_role,'lead',v_super,'{"full_name":true,"company_name":true,"email":true,"phone":true}');
  v_contact := private.workspace_remove_hidden_projection(p_org,v_role,'contact',v_super,'{"full_name":true,"email":true,"phone":true}');
  v_company := private.workspace_remove_hidden_projection(p_org,v_role,'company',v_super,'{"name":true,"industry":true}');
  v_deal := private.workspace_remove_hidden_projection(p_org,v_role,'deal',v_super,'{"name":true,"status":true}');
  v_quote := private.workspace_remove_hidden_projection(p_org,v_role,'quotation',v_super,'{"quote_number":true,"title":true}');
  v_product := private.workspace_remove_hidden_projection(p_org,v_role,'product',v_super,'{"name":true,"sku":true}');
  v_task := private.workspace_remove_hidden_projection(p_org,v_role,'activity',v_super,'{"subject":true,"type":true,"status":true}');
  v_team_search := coalesce((select auth.jwt())->>'aal','')='aal2'
    and private.crm_allowed(p_org,'team','team.read',false)
    and private.crm_allowed(p_org,'team','team.manage',true)
    and exists(select 1 from public.organizations o where o.id=p_org and o.status='active');
  select jsonb_build_object(
    'leads',coalesce((select jsonb_agg(x) from (
      select l.id,l.full_name as label,coalesce(case when v_lead?'company_name' then l.company_name end,case when v_lead?'email' then l.email::text end,case when v_lead?'phone' then l.phone end) as sublabel
      from public.leads l where l.organization_id=p_org and l.deleted_at is null and v_lead?'full_name'
      and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
      and (l.full_name ilike v_pattern or (v_lead?'email' and l.email::text ilike v_pattern) or (v_lead?'phone' and l.phone ilike v_pattern) or (v_lead?'company_name' and l.company_name ilike v_pattern))
      order by l.updated_at desc,l.id limit 5) x),'[]'::jsonb),
    'contacts',coalesce((select jsonb_agg(x) from (
      select c.id,c.full_name as label,coalesce(case when v_contact?'email' then c.email::text end,case when v_contact?'phone' then c.phone end) as sublabel
      from public.contacts c where c.organization_id=p_org and c.deleted_at is null and v_contact?'full_name'
      and private.crm_can(p_org,'contacts','contacts.read',c.owner_id,false)
      and (c.full_name ilike v_pattern or (v_contact?'email' and c.email::text ilike v_pattern) or (v_contact?'phone' and c.phone ilike v_pattern))
      order by c.updated_at desc,c.id limit 5) x),'[]'::jsonb),
    'companies',coalesce((select jsonb_agg(x) from (
      select c.id,c.name as label,case when v_company?'industry' then c.industry end as sublabel
      from public.companies c where c.organization_id=p_org and c.deleted_at is null and v_company?'name'
      and private.crm_can(p_org,'companies','companies.read',c.owner_id,false) and c.name ilike v_pattern
      order by c.updated_at desc,c.id limit 5) x),'[]'::jsonb),
    'deals',coalesce((select jsonb_agg(x) from (
      select d.id,d.name as label,case when v_deal?'status' then d.status end as sublabel
      from public.deals d where d.organization_id=p_org and d.deleted_at is null and v_deal?'name'
      and private.crm_can(p_org,'deals','deals.read',d.owner_id,false) and d.name ilike v_pattern
      order by d.updated_at desc,d.id limit 5) x),'[]'::jsonb),
    'quotations',coalesce((select jsonb_agg(x) from (
      select qq.id,qq.quote_number as label,case when v_quote?'title' then qq.title end as sublabel
      from public.quotations qq where qq.organization_id=p_org and qq.deleted_at is null and v_quote?'quote_number'
      and (private.crm_can(p_org,'quotations','quotations.read',qq.owner_id,false) or private.crm_can(p_org,'quotations','quotations.approve',qq.owner_id,false))
      and (qq.quote_number ilike v_pattern or (v_quote?'title' and qq.title ilike v_pattern))
      order by qq.updated_at desc,qq.id limit 5) x),'[]'::jsonb),
    'products',coalesce((select jsonb_agg(x) from (
      select p.id,p.name as label,case when v_product?'sku' then p.sku end as sublabel
      from public.products p where p.organization_id=p_org and p.deleted_at is null and v_product?'name'
      and private.crm_can(p_org,'products','products.read',p.owner_id,false)
      and (p.name ilike v_pattern or (v_product?'sku' and p.sku ilike v_pattern))
      order by p.updated_at desc,p.id limit 5) x),'[]'::jsonb),
    'tasks',coalesce((select jsonb_agg(x) from (
      select a.id,a.subject as label,case when v_task?'status' then a.status end as sublabel
      from public.activities a where a.organization_id=p_org and a.deleted_at is null and a.type='task'
      and v_task?'subject' and v_task?'type'
      and private.crm_can(p_org,'activities','activities.read',a.owner_id,false)
      and a.subject ilike v_pattern
      order by a.updated_at desc,a.id limit 5) x),'[]'::jsonb),
    'employees',coalesce((select jsonb_agg(x) from (
      select m.id,left(p.full_name,200) as label,null::text as sublabel
      from public.organization_memberships m
      join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
      join public.profiles p on p.id=m.user_id
      where v_team_search and m.organization_id=p_org and m.status='active'
        and p.full_name ilike v_pattern and nullif(btrim(p.full_name),'') is not null
        and (m.user_id=(select auth.uid()) or ((v_super or (not r.is_superuser and r.rank<v_role_rank))
          and private.crm_can(p_org,'team','team.manage',m.user_id,true)))
      order by p.full_name,m.id limit 5) x),'[]'::jsonb)
  ) into v_result;
  return v_result;
end; $$;
revoke all on function public.global_search(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.global_search(uuid,text) to authenticated;
