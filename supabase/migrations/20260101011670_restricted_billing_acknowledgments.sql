-- Same eligibility as the existing Billing-only portal; no new generic workspace grants.
create function private.require_restricted_billing_acknowledgment(p_org uuid,p_subscription uuid)
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt())->>'aal','')<>'aal2'
    or not exists(
      select 1 from public.organization_memberships m
      join private.workspace_billing_reader_grants g on g.membership_id=m.id
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='billing'
        and private.restricted_assignment_current(m.id,p_subscription,'billing')
    ) then perform private.forbid(); end if;
end;
$$;

create function public.restricted_billing_acknowledgment_list(p_org uuid,p_subscription uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_restricted_billing_acknowledgment(p_org,p_subscription);
  return coalesce((select jsonb_agg(to_jsonb(q) order by q.paid_on desc,q.payment_id)
    from (select p.id as payment_id,i.id as invoice_id,i.invoice_number,i.currency,p.amount::text as amount,p.paid_on
      from public.billing_invoices i join public.billing_payments p on p.invoice_id=i.id and p.organization_id=i.organization_id
      join private.platform_payment_reconciliations r on r.payment_id=p.id
      where i.organization_id=p_org and i.subscription_id=p_subscription and i.issued_at is not null
        and i.status in ('issued','partially_paid','paid','overdue') and p.amount>0 and isfinite(p.paid_on)
      order by p.paid_on desc,p.id limit 25) q),'[]'::jsonb);
end;
$$;
create function public.restricted_billing_payment_acknowledgment(p_org uuid,p_subscription uuid,p_invoice uuid,p_payment uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_restricted_billing_acknowledgment(p_org,p_subscription);
  return (select jsonb_build_object('organization',o.name,'invoice_number',i.invoice_number,
    'currency',i.currency,'amount',p.amount::text,'paid_on',p.paid_on)
    from public.billing_invoices i join public.billing_payments p on p.invoice_id=i.id and p.organization_id=i.organization_id
    join private.platform_payment_reconciliations r on r.payment_id=p.id
    join public.organizations o on o.id=i.organization_id
    where i.organization_id=p_org and i.subscription_id=p_subscription and i.id=p_invoice and p.id=p_payment
      and i.issued_at is not null and i.status in ('issued','partially_paid','paid','overdue') and p.amount>0 and isfinite(p.paid_on));
end;
$$;
revoke all on function private.require_restricted_billing_acknowledgment(uuid,uuid),
  public.restricted_billing_acknowledgment_list(uuid,uuid),public.restricted_billing_payment_acknowledgment(uuid,uuid,uuid,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.restricted_billing_acknowledgment_list(uuid,uuid),
  public.restricted_billing_payment_acknowledgment(uuid,uuid,uuid,uuid) to authenticated;
