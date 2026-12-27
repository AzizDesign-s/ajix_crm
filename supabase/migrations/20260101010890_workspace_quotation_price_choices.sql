-- Point-in-time price lookup only; no quotation or product data is changed.
create function public.workspace_quotation_list_prices(p_org uuid,p_quote uuid,p_product uuid,p_currency text)
returns table(list_id uuid,list_name text,amount text)
language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_workspace_price_list(p_org,false);
  if not private.quotation_pricing_allowed(p_org,true) then perform private.forbid(); end if;
  if p_quote is null then
    if not coalesce(private.crm_can(p_org,'quotations','quotations.create',(select auth.uid()),true),false)
      then perform private.forbid(); end if;
  elsif not exists(
    select 1 from public.quotations q
    join public.quotation_versions v on v.id=q.current_version_id
    where q.organization_id=p_org and q.id=p_quote and q.deleted_at is null
      and not v.is_locked and v.status in ('draft','changes_requested')
      and private.crm_can(p_org,'quotations','quotations.update',q.owner_id,true)
  ) then perform private.forbid(); end if;
  return query
    select l.id,l.name,round(e.price,2)::text
    from private.workspace_price_list_entries e
    join private.workspace_price_lists l on l.id=e.list_id and l.organization_id=e.organization_id
    join public.products p on p.id=e.product_id and p.organization_id=e.organization_id
    where e.organization_id=p_org and e.product_id=p_product
      and l.archived_at is null and l.currency=p_currency and p.currency=p_currency
      and p.status='active' and p.deleted_at is null
      and private.crm_can(p_org,'products','products.read',p.owner_id,false)
      and e.price=round(e.price,2)
    order by l.name,l.id;
end;
$$;
revoke all on function public.workspace_quotation_list_prices(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_quotation_list_prices(uuid,uuid,uuid,text) to authenticated;
