create table private.platform_payment_reconciliations (
  payment_id uuid primary key references public.billing_payments(id) on delete restrict,
  source_account text not null check (source_account ~ '^[a-z0-9][a-z0-9._:-]{2,63}$'),
  statement_line text not null check (statement_line ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$'),
  reviewed_by uuid not null,
  reviewed_at timestamptz not null default statement_timestamp(),
  unique (source_account, statement_line)
);
alter table private.platform_payment_reconciliations enable row level security;
revoke all on private.platform_payment_reconciliations from public, anon, authenticated;

create function public.confirm_platform_payment_reconciliation(
  p_invoice text, p_currency text, p_amount numeric, p_paid_on date, p_source text, p_line text
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  candidates uuid[];
  payment uuid;
begin
  if not private.has_platform_permission('billing.read')
     or not private.has_platform_permission('billing.manage')
     or coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2'
     or (select auth.uid()) is null then
    perform private.forbid();
  end if;

  if p_invoice is null or char_length(trim(p_invoice)) not between 1 and 120
     or p_currency is null or p_currency not in ('AED','SAR','USD','EUR','GBP','INR','QAR','KWD','BHD','OMR')
     or p_amount is null or p_amount <= 0 or p_amount >= 1000000000000 or p_amount <> trunc(p_amount, 2)
     or p_paid_on is null or not isfinite(p_paid_on)
     or p_source is null or p_source !~ '^[a-z0-9][a-z0-9._:-]{2,63}$'
     or p_line is null or p_line !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$' then
    return 'invalid';
  end if;

  -- Keep the exact-match decision stable against concurrent changes and new
  -- candidate rows until the marker commits. Writes are not performed here.
  lock table public.billing_invoices, public.billing_payments in share mode;
  select array_agg(id) into candidates from (
    select p.id from public.billing_payments p
    join public.billing_invoices i on i.id = p.invoice_id and i.organization_id = p.organization_id
    where i.invoice_number = trim(p_invoice) and i.currency = p_currency
      and p.amount = p_amount and p.paid_on = p_paid_on
    limit 2
  ) matched;
  if candidates is null then return 'none'; end if;
  if cardinality(candidates) > 1 then return 'ambiguous'; end if;
  payment := candidates[1];

  insert into private.platform_payment_reconciliations(payment_id, source_account, statement_line, reviewed_by)
  values (payment, p_source, p_line, (select auth.uid()))
  on conflict do nothing;
  if not found then
    if exists (
      select 1 from private.platform_payment_reconciliations r
      where r.payment_id = payment and r.source_account = p_source and r.statement_line = p_line
    ) then return 'already_confirmed'; end if;
    return 'conflict';
  end if;

  -- Audit the payment link, without including the source alias or line identifier.
  insert into public.audit_logs (scope, actor_id, actor_type, action, entity_type, entity_id)
  values ('platform', (select auth.uid()), 'platform', 'payment.reconciliation.confirm', 'billing_payment', payment);
  return 'confirmed';
end;
$$;
revoke execute on function public.confirm_platform_payment_reconciliation(text,text,numeric,date,text,text) from public, anon;
grant execute on function public.confirm_platform_payment_reconciliation(text,text,numeric,date,text,text) to authenticated;
