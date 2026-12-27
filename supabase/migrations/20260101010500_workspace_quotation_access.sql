-- Raw quote content is appropriate only when the active organization role may see pricing.
create function private.quotation_raw_visible(p_org uuid)
returns boolean language sql stable security definer set search_path=''
as $$
  select not exists (
    select 1 from public.organization_memberships m
    join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
    join public.field_permissions f on f.organization_id=m.organization_id and f.role_id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
      and not r.is_superuser and f.access='hidden'
      and ((f.entity='deal' and f.field='value')
        or (f.entity='product' and f.field in ('unit_price','max_discount_percent')))
  );
$$;
revoke execute on function private.quotation_raw_visible(uuid) from public, anon;
grant execute on function private.quotation_raw_visible(uuid) to authenticated;

do $$
declare table_name text;
begin
  foreach table_name in array array['quotations','quotation_versions','quotation_items','quotation_approvals','quotation_responses'] loop
    execute format('grant select on public.%I to authenticated', table_name);
    execute format('create policy quotation_financial_scope on public.%I as restrictive for select to authenticated using (private.quotation_raw_visible(organization_id))',table_name);
  end loop;
end $$;

-- Deliberately no linked labels, free-form titles, price, notes, metadata or content.
create function public.workspace_quotation_summary(p_org uuid,p_offset int default 0,p_limit int default 25,p_number text default '',p_internal text default null,p_customer text default null,p_owner uuid default null,p_sort text default 'created_at',p_ascending boolean default false)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare result jsonb; n text := lower(left(btrim(coalesce(p_number,'')),100));
begin
  if not (private.crm_allowed(p_org,'quotations','quotations.read',false)
    or private.crm_allowed(p_org,'quotations','quotations.approve',false)) then
    perform private.forbid();
  end if;
  with visible as (
    select q.id,q.quote_number,q.internal_status,q.customer_status,q.latest_version_no,q.created_at,q.updated_at
    from public.quotations q
    where q.organization_id=p_org and q.deleted_at is null
      and (private.crm_can(p_org,'quotations','quotations.read',q.owner_id,false)
        or private.crm_can(p_org,'quotations','quotations.approve',q.owner_id,false))
      and (p_internal is null or q.internal_status=p_internal)
      and (p_customer is null or q.customer_status=p_customer)
      and (p_owner is null or q.owner_id=p_owner)
      and (n='' or strpos(lower(q.quote_number),n)>0)
  ), ordered as (
    select v.*,row_number() over (order by
      case when p_sort='quote_number' and p_ascending then quote_number end asc,
      case when p_sort='quote_number' and not p_ascending then quote_number end desc,
      case when p_sort='updated_at' and p_ascending then updated_at end asc,
      case when p_sort='updated_at' and not p_ascending then updated_at end desc,
      case when p_sort='created_at' and p_ascending then created_at end asc,
      created_at desc,id) as seq
    from visible v
  ), page as (
    select * from ordered order by seq offset greatest(0,least(10000,coalesce(p_offset,0)))
      limit greatest(1,least(100,coalesce(p_limit,25)))
  )
  select jsonb_build_object('total',(select count(*) from visible),'rows',
    coalesce((select jsonb_agg(to_jsonb(r)-'seq' order by r.seq) from page r),'[]'::jsonb)) into result;
  return result;
end;
$$;
revoke all on function public.workspace_quotation_summary(uuid,int,int,text,text,text,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.workspace_quotation_summary(uuid,int,int,text,text,text,uuid,text,boolean) to authenticated;

