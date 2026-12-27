create function public.workspace_duplicate_quotation_draft(p_org uuid,p_quotation uuid,p_version uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare q public.quotations%rowtype; v public.quotation_versions%rowtype; lines jsonb; created uuid;
begin
  select * into q from public.quotations
    where organization_id=p_org and id=p_quotation and deleted_at is null for update;
  if not found or not private.quotation_pricing_allowed(p_org,true)
    or not coalesce(private.crm_can(p_org,'quotations','quotations.read',q.owner_id,false),false)
    or not coalesce(private.crm_can(p_org,'quotations','quotations.create',(select auth.uid()),true),false)
    then perform private.forbid(); end if;
  if p_version is null or p_version is distinct from q.current_version_id
    then perform private.fail('The source quotation changed. Refresh and try again.'); end if;
  select * into v from public.quotation_versions where organization_id=p_org and quotation_id=q.id and id=p_version;
  if not found then perform private.forbid(); end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'product_id',product_id,'item_type',item_type,'name',name,'description',description,
    'quantity',quantity,'unit',unit,'unit_price',unit_price,'discount_percent',discount_percent,
    'tax_rate',tax_rate,'tax_category',tax_category) order by sort_order,id),'[]'::jsonb) into lines
    from public.quotation_items where organization_id=p_org and version_id=v.id;
  created:=public.create_quotation(p_org,jsonb_build_object(
    'title',q.title,'currency',q.currency,'items',lines));
  perform private.log_audit('organization',p_org,'quotation.duplicated','quotations',created,null,
    jsonb_build_object('source_quotation_id',q.id,'source_version_id',v.id));
  return created;
end;
$$;
revoke all on function public.workspace_duplicate_quotation_draft(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_duplicate_quotation_draft(uuid,uuid,uuid) to authenticated;

-- Keep the previous API available with the same safe-copy policy.
create or replace function public.duplicate_quotation(p_quotation_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare scope_org uuid; source_version uuid;
begin
  select organization_id,current_version_id into scope_org,source_version
    from public.quotations where id=p_quotation_id and deleted_at is null;
  if not found then perform private.forbid(); end if;
  return public.workspace_duplicate_quotation_draft(scope_org,p_quotation_id,source_version);
end;
$$;
