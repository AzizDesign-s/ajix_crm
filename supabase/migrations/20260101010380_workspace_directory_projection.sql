-- Fixed, bounded directory summaries. Existing table grants remain unchanged.
create or replace function private.workspace_remove_hidden_projection(
  p_org uuid,p_role uuid,p_entity text,p_superuser boolean,p_value jsonb
)
returns jsonb language sql stable security definer set search_path = '' as $$
  with hidden as (
    select f.field from public.field_permissions f where f.organization_id=p_org
      and f.role_id=p_role and f.entity=p_entity and f.access='hidden'
  )
  select case when p_superuser then p_value else p_value - array(
    select field from hidden
    union
    select unnest(array['full_name','first_name','last_name'])
      where p_entity in ('lead','contact') and exists (select 1 from hidden where field in ('full_name','first_name','last_name'))
    union
    -- Contact identifiers can be represented in multiple equivalent columns.
    select unnest(array['phone','phones','phone_normalized','whatsapp'])
      where p_entity='contact' and exists (select 1 from hidden where field in ('phone','phones','phone_normalized','whatsapp'))
    union
    select unnest(array['email','emails','email_normalized'])
      where p_entity='contact' and exists (select 1 from hidden where field in ('email','emails','email_normalized'))
  ) end;
$$;

create function public.workspace_directory_projection(
  p_org uuid,p_entity text,p_record uuid default null,p_offset int default 0,p_limit int default 25
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_role uuid; v_super boolean; v_field_entity text; v_result jsonb;
  v_limit int := case when p_record is not null then 1 else greatest(1,least(100,coalesce(p_limit,25))) end;
  v_offset int := case when p_record is not null then 0 else greatest(0,least(20000,coalesce(p_offset,0))) end;
begin
  v_field_entity := case p_entity when 'contacts' then 'contact' when 'companies' then 'company'
    when 'deals' then 'deal' when 'products' then 'product' end;
  if v_field_entity is null or (select auth.uid()) is null or not private.crm_allowed(p_org,p_entity,p_entity||'.read',false)
    then perform private.forbid(); end if;
  select r.id,r.is_superuser into v_role,v_super from public.organization_memberships m join public.organization_roles r
    on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;

  -- No normalized identifiers, contact arrays, weighted amounts, free text,
  -- arbitrary JSON, joined record labels or caller-specified sort/search.
  with candidate as materialized (
    (select r.id,jsonb_build_object('id',r.id,'first_name',r.first_name,'last_name',r.last_name,'full_name',r.full_name,'email',r.email,'phone',r.phone,'whatsapp',r.whatsapp,'job_title',r.job_title,'department',r.department,'preferred_channel',r.preferred_channel,'do_not_contact',r.do_not_contact,'owner_id',r.owner_id,'created_at',r.created_at,'updated_at',r.updated_at) payload
     from public.contacts r where p_entity='contacts' and r.organization_id=p_org and r.deleted_at is null
       and (p_record is null or r.id=p_record)
       and private.crm_can(r.organization_id,'contacts','contacts.read',r.owner_id,false)
     order by r.id offset v_offset limit (v_limit+1))
    union all
    (select r.id,jsonb_build_object('id',r.id,'name',r.name,'legal_name',r.legal_name,'industry',r.industry,'website',r.website,'email',r.email,'phone',r.phone,'size_range',r.size_range,'segment',r.segment,'annual_revenue',r.annual_revenue,'tax_registration_number',r.tax_registration_number,'owner_id',r.owner_id,'created_at',r.created_at,'updated_at',r.updated_at) payload
     from public.companies r where p_entity='companies' and r.organization_id=p_org and r.deleted_at is null
       and (p_record is null or r.id=p_record)
       and private.crm_can(r.organization_id,'companies','companies.read',r.owner_id,false)
     order by r.id offset v_offset limit (v_limit+1))
    union all
    (select r.id,jsonb_build_object('id',r.id,'name',r.name,'pipeline_id',r.pipeline_id,'stage_id',r.stage_id,'status',r.status,'value',r.value,'currency',r.currency,'probability',r.probability,'expected_close_date',r.expected_close_date,'won_at',r.won_at,'lost_at',r.lost_at,'owner_id',r.owner_id,'created_at',r.created_at,'updated_at',r.updated_at) payload
     from public.deals r where p_entity='deals' and r.organization_id=p_org and r.deleted_at is null
       and (p_record is null or r.id=p_record)
       and private.crm_can(r.organization_id,'deals','deals.read',r.owner_id,false)
     order by r.id offset v_offset limit (v_limit+1))
    union all
    (select r.id,jsonb_build_object('id',r.id,'item_type',r.item_type,'name',r.name,'sku',r.sku,'category_id',r.category_id,'unit_price',r.unit_price,'currency',r.currency,'tax_rate',r.tax_rate,'tax_category',r.tax_category,'unit',r.unit,'max_discount_percent',r.max_discount_percent,'status',r.status,'owner_id',r.owner_id,'created_at',r.created_at,'updated_at',r.updated_at) payload
     from public.products r where p_entity='products' and r.organization_id=p_org and r.deleted_at is null
       and (p_record is null or r.id=p_record)
       and private.crm_can(r.organization_id,'products','products.read',r.owner_id,false)
     order by r.id offset v_offset limit (v_limit+1))
  ), page as (
    select c.id,private.workspace_remove_hidden_projection(p_org,v_role,v_field_entity,v_super,c.payload) payload
    from candidate c order by c.id limit v_limit
  )
  select jsonb_build_object(
    'rows',coalesce((select jsonb_agg(page.payload order by page.id) from page),'[]'::jsonb),
    'hasMore',(select count(*)>v_limit from candidate)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.workspace_directory_projection(uuid,text,uuid,int,int) from public,anon,authenticated,service_role;
grant execute on function public.workspace_directory_projection(uuid,text,uuid,int,int) to authenticated;

