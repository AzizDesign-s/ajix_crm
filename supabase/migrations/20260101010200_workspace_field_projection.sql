-- Initial safe read path. Existing table grants are intentionally unchanged
-- pending coordinated cutover of all application and workflow consumers.
create function private.workspace_remove_hidden_projection(
  p_org uuid,p_role uuid,p_entity text,p_superuser boolean,p_value jsonb
)
returns jsonb language sql stable security definer set search_path = '' as $$
  with hidden as (
    select f.field from public.field_permissions f where f.organization_id = p_org
      and f.role_id = p_role and f.entity = p_entity and f.access = 'hidden'
  )
  select case when p_superuser then p_value else p_value - array(
    select field from hidden
    union
    -- A lead's generated name and its components disclose one another.
    select unnest(array['full_name','first_name','last_name'])
    where p_entity = 'lead' and exists (select 1 from hidden where field in ('full_name','first_name','last_name'))
  ) end;
$$;
revoke all on function private.workspace_remove_hidden_projection(uuid,uuid,text,boolean,jsonb)
  from public,anon,authenticated,service_role;

-- Returns { rows, hasMore }; one row at most when p_lead is set.
-- No caller-selected columns/search/sort. In particular, normalized contact
-- values, arbitrary custom JSON, free text and external payloads are excluded.
create function public.workspace_lead_projection(
  p_org uuid,p_lead uuid default null,p_offset int default 0,p_limit int default 25
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_role uuid;
  v_super boolean;
  v_limit int := case when p_lead is not null then 1 else greatest(1,least(100,coalesce(p_limit,25))) end;
  v_offset int := case when p_lead is not null then 0 else greatest(0,least(20000,coalesce(p_offset,0))) end;
  v_result jsonb;
begin
  if (select auth.uid()) is null or not private.crm_allowed(p_org,'leads','leads.read',false)
    then perform private.forbid(); end if;
  select r.id,r.is_superuser into v_role,v_super
  from public.organization_memberships m join public.organization_roles r
    on r.id=m.role_id and r.organization_id=m.organization_id
  where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;

  with candidate as materialized (
    select l.id,l.full_name,l.first_name,l.last_name,l.email::text as email,l.phone,l.whatsapp,l.company_name,
      l.job_title,l.website,l.status_id,l.source_id,l.priority,l.score,l.estimated_value,l.currency,
      l.next_follow_up_at,l.converted_at,l.archived_at,l.owner_id,l.created_at,l.updated_at
    from public.leads l
    where l.organization_id=p_org and l.deleted_at is null and (p_lead is null or l.id=p_lead)
      and private.crm_can(l.organization_id,'leads','leads.read',l.owner_id,false)
    order by l.id offset v_offset limit (v_limit+1)
  ), page as (
    select c.id,private.workspace_remove_hidden_projection(p_org,v_role,'lead',v_super,to_jsonb(c)) as payload
    from candidate c order by c.id limit v_limit
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(page.payload order by page.id) from page),'[]'::jsonb),
    'hasMore',(select count(*)>v_limit from candidate)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.workspace_lead_projection(uuid,uuid,int,int) from public,anon,authenticated,service_role;
grant execute on function public.workspace_lead_projection(uuid,uuid,int,int) to authenticated;
