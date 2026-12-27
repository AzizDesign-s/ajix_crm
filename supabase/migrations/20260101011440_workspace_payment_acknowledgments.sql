-- An acknowledgment reflects an existing CRM payment with a manual reconciliation marker.
-- Never expose the marker's source account, statement line, reviewer, or internal payment reference.
create function private.require_workspace_payment_acknowledgment(p_org uuid)
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or not private.is_org_member(p_org)
    or not private.crm_allowed(p_org,'settings','settings.manage',false) then perform private.forbid(); end if;
end;
$$;

create function public.workspace_reconciled_payment_ids(p_org uuid,p_invoice uuid,p_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_workspace_payment_acknowledgment(p_org);
  if p_ids is null or cardinality(p_ids)>100 then raise exception 'Invalid payment list' using errcode='22023'; end if;
  return coalesce((select jsonb_agg(p.id order by p.paid_on desc,p.id)
    from public.billing_payments p
    join private.platform_payment_reconciliations r on r.payment_id=p.id
    join public.billing_invoices i on i.id=p.invoice_id and i.organization_id=p.organization_id
    where p.organization_id=p_org and i.id=p_invoice and p.id=any(p_ids)
      and i.issued_at is not null and i.status in ('issued','partially_paid','paid','overdue')
      and p.amount>0 and isfinite(p.paid_on)),'[]'::jsonb);
end;
$$;

create function public.workspace_payment_acknowledgment(p_org uuid,p_payment uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_workspace_payment_acknowledgment(p_org);
  return (select jsonb_build_object('organization',o.name,'invoice_number',i.invoice_number,
      'currency',i.currency,'amount',p.amount::text,'paid_on',p.paid_on)
    from public.billing_payments p
    join private.platform_payment_reconciliations r on r.payment_id=p.id
    join public.billing_invoices i on i.id=p.invoice_id and i.organization_id=p.organization_id
    join public.organizations o on o.id=i.organization_id
    where p.id=p_payment and p.organization_id=p_org
      and i.issued_at is not null and i.status in ('issued','partially_paid','paid','overdue')
      and p.amount>0 and isfinite(p.paid_on));
end;
$$;

revoke all on function private.require_workspace_payment_acknowledgment(uuid),
  public.workspace_reconciled_payment_ids(uuid,uuid,uuid[]),
  public.workspace_payment_acknowledgment(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_reconciled_payment_ids(uuid,uuid,uuid[]),
  public.workspace_payment_acknowledgment(uuid,uuid) to authenticated;
