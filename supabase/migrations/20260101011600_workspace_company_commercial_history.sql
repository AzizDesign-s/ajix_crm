-- Company commercial activity is not collected or invoiced revenue.
create index deals_company_won_history_idx on public.deals(organization_id,company_id,won_at)
  where status='won' and deleted_at is null;
create index quotations_company_history_idx on public.quotations(organization_id,company_id,created_at)
  where deleted_at is null;

create function public.workspace_company_commercial_history(p_org uuid,p_company uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_role uuid; v_super boolean; v_owner uuid;
  v_utc_now timestamp:=now() at time zone 'UTC';
  v_start timestamp:=date_trunc('month',v_utc_now)-interval '5 months';
  v_result jsonb:='{}'::jsonb; v_rows jsonb;
begin
  select r.id,r.is_superuser into v_role,v_super from public.organization_memberships m join public.organization_roles r
    on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then return null; end if;
  select owner_id into v_owner from public.companies where organization_id=p_org and id=p_company and deleted_at is null;
  if not found or not private.crm_can(p_org,'companies','companies.read',v_owner,false) then return null; end if;
  if not v_super and exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role
    and f.entity='company' and f.field='id' and f.access='hidden') then return null; end if;
  if private.crm_allowed(p_org,'deals','deals.read',false) and
     (v_super or not exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role
       and f.entity='deal' and f.field in ('id','company_id','status','value','currency','won_at') and f.access='hidden')) then
    select coalesce(jsonb_agg(jsonb_build_object('month',g.month_key,'currency',g.currency,'count',g.count,'amount',g.amount)
      order by g.month_key desc,g.currency),'[]'::jsonb)
    into v_rows
    from (
      select to_char(d.won_at at time zone 'UTC','YYYY-MM') as month_key,d.currency,count(*) count,sum(d.value)::text amount
      from public.deals d where d.organization_id=p_org and d.company_id=p_company and d.deleted_at is null
        and d.status='won' and d.won_at>=v_start at time zone 'UTC' and d.won_at<=v_utc_now at time zone 'UTC'
        and d.currency in ('AED','SAR','USD','EUR','GBP','INR','QAR','KWD','BHD','OMR')
        and private.crm_can(p_org,'deals','deals.read',d.owner_id,false)
      group by 1,2
    ) g;
    v_result:=v_result||jsonb_build_object('won',v_rows);
  end if;
  if private.crm_allowed(p_org,'quotations','quotations.read',false)
     and private.quotation_pricing_allowed(p_org,false) and
     (v_super or not exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role
       and f.entity='quotation' and f.field in ('id','company_id','customer_status','created_at') and f.access='hidden')) then
    select coalesce(jsonb_agg(jsonb_build_object('status',g.status,'count',g.count) order by g.status),'[]'::jsonb)
    into v_rows
    from (
      select q.customer_status status,count(*) count from public.quotations q
      where q.organization_id=p_org and q.company_id=p_company and q.deleted_at is null
        and q.created_at>=v_start at time zone 'UTC' and q.created_at<=v_utc_now at time zone 'UTC'
        and private.crm_can(p_org,'quotations','quotations.read',q.owner_id,false)
      group by q.customer_status
    ) g;
    v_result:=v_result||jsonb_build_object('quotes',v_rows);
  end if;
  return v_result;
end; $$;
revoke all on function public.workspace_company_commercial_history(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_company_commercial_history(uuid,uuid) to authenticated;


