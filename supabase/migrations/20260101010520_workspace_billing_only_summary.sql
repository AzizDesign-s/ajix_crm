-- Dormant Billing-only read boundary. Existing Full-only activation checks are unchanged.
-- Grants are explicitly provisioned by a future reviewed activation workflow, never by tenants.
create table private.workspace_billing_reader_grants(
 membership_id uuid primary key references public.organization_memberships(id) on delete cascade,
 granted_by uuid not null,
 granted_at timestamptz not null default statement_timestamp()
);
alter table private.workspace_billing_reader_grants enable row level security;
revoke all on private.workspace_billing_reader_grants from public,anon,authenticated,service_role;

create function public.workspace_billing_only_summary(p_org uuid,p_subscription uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare sub public.subscriptions%rowtype; plan_name text; plan_version int; invoices jsonb;
begin
 if coalesce((select auth.jwt())->>'aal','')<>'aal2' or not exists(
   select 1 from public.organization_memberships m
   join private.workspace_billing_reader_grants g on g.membership_id=m.id
   join public.organizations o on o.id=m.organization_id
   where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
     and m.license_key='billing' and o.status='active'
 ) then perform private.forbid(); end if;

 select * into sub from public.subscriptions s where s.id=p_subscription and s.organization_id=p_org
   and s.status in ('trialing','active','grace','suspended');
 if not found then return null; end if;

 select p.name,v.version into plan_name,plan_version from public.package_versions v
   join public.packages p on p.id=v.package_id where v.id=sub.package_version_id;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.issued_at desc,x.invoice_number),'[]'::jsonb) into invoices
 from (
   select i.invoice_number,i.status,i.issued_at,i.due_date,i.currency,i.total,i.balance_due
   from public.billing_invoices i
   where i.organization_id=p_org and i.subscription_id=sub.id
     and i.issued_at is not null and i.status in ('issued','partially_paid','paid','overdue','void')
   order by i.issued_at desc,i.invoice_number
   limit 25
 ) x;
 return jsonb_build_object(
   'subscription_id',sub.id,'status',sub.status,'billing_cycle',sub.billing_cycle,'currency',sub.currency,
   'plan_name',plan_name,'plan_version',plan_version,'current_period_end',sub.current_period_end,'trial_ends_at',sub.trial_ends_at,
   'legacy_full_seat_limit',sub.user_limit,'effective_full_seat_limit',private.workspace_effective_full_limit(p_org),
   'active_full_seats',(select count(*) from public.organization_memberships m
      where m.organization_id=p_org and m.status='active' and m.license_key='full'),
   'invoices',invoices
 );
end;
$$;
revoke all on function public.workspace_billing_only_summary(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_billing_only_summary(uuid,uuid) to authenticated;
