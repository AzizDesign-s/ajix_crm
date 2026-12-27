-- A nullable, admin-only internal unit cost; never placed on the products row.
create table private.workspace_product_costs (
  organization_id uuid not null,
  product_id uuid not null,
  currency text not null check (currency in ('AED','SAR','USD','EUR','GBP','INR','QAR','KWD','BHD','OMR')),
  unit_cost numeric(15,3) not null check (unit_cost >= 0),
  revision uuid not null default gen_random_uuid(),
  primary key (organization_id,product_id),
  foreign key (organization_id,product_id) references public.products(organization_id,id) on delete cascade
);
alter table private.workspace_product_costs enable row level security;
revoke all on table private.workspace_product_costs from public,anon,authenticated,service_role;

create function private.workspace_product_cost_allowed(p_org uuid,p_owner uuid,p_write boolean)
returns boolean language sql stable security definer set search_path='' as $$
  select (select auth.uid()) is not null
    and exists (select 1 from public.organization_memberships m
      join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
        and m.license_key='full' and r.is_superuser)
    and private.crm_can(p_org,'products','products.read',p_owner,false) is true
    and (not p_write or (
      coalesce((select auth.jwt())->>'aal','')='aal2'
      and private.crm_can(p_org,'products','products.update',p_owner,true) is true
    ));
$$;
revoke all on function private.workspace_product_cost_allowed(uuid,uuid,boolean) from public,anon,authenticated,service_role;

create function public.workspace_product_cost(p_org uuid,p_product uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p public.products%rowtype; c private.workspace_product_costs%rowtype;
begin
  select * into p from public.products where organization_id=p_org and id=p_product and deleted_at is null;
  if not found or private.workspace_product_cost_allowed(p_org,p.owner_id,false) is not true then return null; end if;
  select * into c from private.workspace_product_costs where organization_id=p_org and product_id=p_product;
  return jsonb_build_object('unitCost',c.unit_cost::text,'costCurrency',c.currency,'productCurrency',p.currency,
    'revision',c.revision,'canEdit',private.workspace_product_cost_allowed(p_org,p.owner_id,true));
end; $$;
revoke all on function public.workspace_product_cost(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_product_cost(uuid,uuid) to authenticated;

create function public.update_workspace_product_cost(p_org uuid,p_product uuid,p_currency text,p_revision uuid,p_cost text)
returns text language plpgsql security definer set search_path='' as $$
declare p public.products%rowtype; c private.workspace_product_costs%rowtype; n numeric(15,3); digits int;
begin
  select owner_id into p.owner_id from public.products where organization_id=p_org and id=p_product and deleted_at is null;
  if not found or private.workspace_product_cost_allowed(p_org,p.owner_id,true) is not true
  then perform private.forbid(); end if;
  -- Only an authorized caller reaches row locks. Parent first serializes initial writes.
  select * into p from public.products where organization_id=p_org and id=p_product and deleted_at is null for update;
  if not found or private.workspace_product_cost_allowed(p_org,p.owner_id,true) is not true
  then perform private.forbid(); end if;
  select * into c from private.workspace_product_costs where organization_id=p_org and product_id=p_product for update;
  if p_currency is distinct from p.currency or p_revision is distinct from c.revision then return 'conflict'; end if;
  digits:=case when p.currency in ('KWD','BHD','OMR') then 3 else 2 end;
  if p_cost is null or p_cost !~ '^[0-9]{1,12}([.][0-9]{1,3})?$'
    or char_length(split_part(p_cost,'.',2))>digits then return 'invalid'; end if;
  n:=p_cost::numeric;
  if c.currency=p.currency and c.unit_cost=n then return 'unchanged'; end if;
  insert into private.workspace_product_costs(organization_id,product_id,currency,unit_cost)
  values(p_org,p_product,p.currency,n)
  on conflict(organization_id,product_id) do update
    set currency=excluded.currency,unit_cost=excluded.unit_cost,revision=excluded.revision;
  perform private.log_audit('organization',p_org,'product.internal_cost_saved','product',p_product,null,null);
  return 'saved';
end; $$;
revoke all on function public.update_workspace_product_cost(uuid,uuid,text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.update_workspace_product_cost(uuid,uuid,text,uuid,text) to authenticated;
