-- Customer price books are independent records; no quote or product price is rewritten.
create table private.workspace_price_lists (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  currency text not null check (currency in ('AED','SAR','USD','EUR','GBP','INR','QAR','KWD','BHD','OMR')),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique(organization_id,id)
);
create unique index workspace_price_list_active_name on private.workspace_price_lists(organization_id,lower(name)) where archived_at is null;
create table private.workspace_price_list_entries (
  organization_id uuid not null,
  list_id uuid not null,
  product_id uuid not null,
  price numeric(15,3) not null check (price >= 0),
  primary key(list_id,product_id),
  foreign key(organization_id,list_id) references private.workspace_price_lists(organization_id,id) on delete cascade,
  foreign key(organization_id,product_id) references public.products(organization_id,id) on delete cascade
);
alter table private.workspace_price_lists enable row level security;
alter table private.workspace_price_list_entries enable row level security;
revoke all on private.workspace_price_lists,private.workspace_price_list_entries from public,anon,authenticated,service_role;

create function private.require_workspace_price_list(p_org uuid,p_write boolean)
returns void language plpgsql stable security definer set search_path=''
as $$
begin
 if not private.crm_can(p_org,'products','products.read',null,false) or
  (p_write and not private.crm_can(p_org,'products','products.update',null,true)) then perform private.forbid(); end if;
 if exists(select 1 from public.organization_memberships m
   join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
   join public.field_permissions f on f.role_id=r.id and f.organization_id=r.organization_id
   where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and not r.is_superuser and f.entity='product'
    and ((f.field in ('unit_price','max_discount_percent','name') and f.access='hidden')
      or (p_write and f.field='unit_price' and f.access='read')))
 then perform private.forbid(); end if;
end;
$$;
revoke all on function private.require_workspace_price_list(uuid,boolean) from public,anon,authenticated,service_role;

create function public.workspace_price_list_read(p_org uuid,p_list uuid default null)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare target private.workspace_price_lists%rowtype;
begin
 perform private.require_workspace_price_list(p_org,false);
 if p_list is not null then
   select * into target from private.workspace_price_lists where organization_id=p_org and id=p_list;
   if not found then return null; end if;
 end if;
 return jsonb_build_object(
   'lists',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'currency',currency,'archived_at',archived_at) order by archived_at nulls first,name,id)
       from private.workspace_price_lists where organization_id=p_org),'[]'::jsonb),
   'entries',coalesce((select jsonb_agg(jsonb_build_object('product_id',p.id,'name',p.name,'price',e.price::text) order by p.name,p.id)
      from private.workspace_price_list_entries e join public.products p on p.id=e.product_id and p.organization_id=e.organization_id
      where e.organization_id=p_org and e.list_id=p_list and p.deleted_at is null),'[]'::jsonb),
   'products',coalesce((select jsonb_agg(to_jsonb(p) order by p.name,p.id) from (
     select id,name from public.products where organization_id=p_org and currency=target.currency and deleted_at is null
        and status='active' and target.archived_at is null
     order by name,id limit 100) p),'[]'::jsonb)
 );
end;
$$;

create function public.workspace_price_list_edit(p_org uuid,p_list uuid,p_intent text,p_name text,p_currency text,p_product uuid,p_price text,p_confirm boolean)
returns uuid language plpgsql security definer set search_path=''
as $$
declare target private.workspace_price_lists%rowtype; affected uuid; precision_limit int;
begin
 perform private.require_workspace_price_list(p_org,true);
 if p_intent='create' then
  perform 1 from public.organizations where id=p_org for update;
  if (select count(*) from private.workspace_price_lists where organization_id=p_org)>=30 then
   raise exception 'Price list limit reached' using errcode='22023';
  end if;
  insert into private.workspace_price_lists(organization_id,name,currency) values(p_org,btrim(p_name),p_currency) returning id into affected;
 else
  select * into target from private.workspace_price_lists where organization_id=p_org and id=p_list and archived_at is null for update;
  if not found then raise exception 'Price list unavailable' using errcode='22023'; end if;
  affected:=target.id;
  if p_intent='rename' then
   update private.workspace_price_lists set name=btrim(p_name) where id=target.id;
  elsif p_intent='archive' and p_confirm is true then
   update private.workspace_price_lists set archived_at=statement_timestamp() where id=target.id;
  elsif p_intent='entry' then
   if not exists(select 1 from public.products p where p.organization_id=p_org and p.id=p_product
      and p.currency=target.currency and p.status='active' and p.deleted_at is null
      and private.crm_can(p_org,'products','products.update',p.owner_id,true)) then
    perform private.forbid();
   end if;
   precision_limit:=case when target.currency in ('KWD','BHD','OMR') then 3 else 2 end;
   if p_price is null or p_price !~ '^[0-9]{1,12}(\.[0-9]{1,3})?$' or char_length(split_part(p_price,'.',2))>precision_limit then
    raise exception 'Invalid price' using errcode='22023';
   end if;
   if not exists(select 1 from private.workspace_price_list_entries where list_id=target.id and product_id=p_product)
     and (select count(*) from private.workspace_price_list_entries where list_id=target.id)>=100 then
    raise exception 'Price list entry limit reached' using errcode='22023';
   end if;
   insert into private.workspace_price_list_entries values(p_org,target.id,p_product,p_price::numeric)
      on conflict(list_id,product_id) do update set price=excluded.price;
  else
   raise exception 'Invalid price list action' using errcode='22023';
  end if;
 end if;
 perform private.log_audit('organization',p_org,'product.price_list.'||p_intent,'price_list',affected,null,null);
 return affected;
end;
$$;
revoke all on function public.workspace_price_list_read(uuid,uuid),public.workspace_price_list_edit(uuid,uuid,text,text,text,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.workspace_price_list_read(uuid,uuid),public.workspace_price_list_edit(uuid,uuid,text,text,text,uuid,text,boolean) to authenticated;
