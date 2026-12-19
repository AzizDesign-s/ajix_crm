-- Match editable offers in the wizard and preserve invoice organization boundaries.
begin;

create or replace function public.provision_organization(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_admin_role uuid;
  v_pv public.package_versions%rowtype;
  v_sub uuid;
  v_mode text := coalesce(p #>> '{subscription,mode}', 'trial');
  v_cycle text := coalesce(p #>> '{subscription,billing_cycle}', 'monthly');
  v_months int := coalesce((p #>> '{subscription,period_months}')::int, case when v_cycle = 'annual' then 12 else 1 end);
  v_price numeric;
  v_token text;
  v_module text;
begin
  if not private.has_platform_permission('organizations.manage') then
    perform private.forbid();
  end if;
  select pv.* into v_pv from public.package_versions pv
    join public.packages pk on pk.id = pv.package_id and pk.current_version_id = pv.id
    where pv.id = (p ->> 'package_version_id')::uuid and pv.is_published and pk.is_available
    for share of pk;
  if not found then perform private.fail('Select the current published version of an available package.'); end if;
  if (v_cycle = 'monthly' and v_pv.monthly_price is null) or (v_cycle = 'annual' and v_pv.annual_price is null) then
    perform private.fail('This package does not offer the selected billing cycle.');
  end if;
  if coalesce(p #>> '{owner,email}', '') !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    perform private.fail('A valid organization administrator email is required.');
  end if;

  insert into public.organizations (name, slug, industry, contact_name, contact_email, contact_phone, website, country, city, address,
    tax_registration_number, timezone, currency, default_locale, created_by)
  values (
    btrim(p ->> 'name'), lower(btrim(p ->> 'slug')), p ->> 'industry', p ->> 'contact_name', nullif(p ->> 'contact_email', ''),
    p ->> 'contact_phone', p ->> 'website', coalesce(nullif(p ->> 'country', ''), 'AE'), p ->> 'city', p ->> 'address',
    p ->> 'tax_registration_number', coalesce(nullif(p ->> 'timezone', ''), 'Asia/Dubai'),
    coalesce(nullif(p ->> 'currency', ''), 'AED'), coalesce(nullif(p ->> 'default_locale', ''), 'en'), (select auth.uid())
  )
  returning id into v_org;

  perform private.seed_organization_defaults(v_org);
  v_admin_role := private.seed_default_roles(v_org);

  v_price := coalesce((p #>> '{subscription,price}')::numeric,
    case when v_cycle = 'annual' then v_pv.annual_price else v_pv.monthly_price end, 0);

  insert into public.subscriptions (organization_id, package_version_id, status, billing_cycle, price, currency, user_limit, storage_limit_mb,
    feature_limits, trial_ends_at, current_period_start, current_period_end, grace_period_days, created_by)
  values (
    v_org, v_pv.id, case when v_mode = 'active' then 'active'::public.subscription_status else 'trialing'::public.subscription_status end,
    v_cycle, v_price, v_pv.currency,
    coalesce((p #>> '{subscription,user_limit}')::int, v_pv.user_limit),
    coalesce((p #>> '{subscription,storage_limit_mb}')::int, v_pv.storage_limit_mb),
    v_pv.feature_limits,
    case when v_mode = 'active' then null else now() + make_interval(days => v_pv.trial_days) end,
    now(),
    case when v_mode = 'active' then now() + make_interval(months => v_months) else now() + make_interval(days => v_pv.trial_days) end,
    coalesce((p #>> '{subscription,grace_period_days}')::int, 7),
    (select auth.uid())
  )
  returning id into v_sub;

  insert into public.subscription_history (subscription_id, organization_id, event, to_status, details, actor_id)
  values (v_sub, v_org, case when v_mode = 'active' then 'activated' else 'trial_started' end,
          case when v_mode = 'active' then 'active'::public.subscription_status else 'trialing'::public.subscription_status end,
          jsonb_build_object('package_version_id', v_pv.id, 'price', v_price, 'billing_cycle', v_cycle), (select auth.uid()));

  for v_module in select jsonb_array_elements_text(coalesce(p -> 'extra_modules', '[]'::jsonb)) loop
    if exists (select 1 from public.package_version_modules pvm where pvm.package_version_id = v_pv.id and pvm.module_key = v_module and pvm.inclusion = 'optional') then
      insert into public.organization_module_entitlements (organization_id, module_key, grant_type, reason, created_by)
      values (v_org, v_module, 'grant', 'Optional module selected at provisioning', (select auth.uid()));
    end if;
  end loop;

  perform private.ensure_module_activations(v_org);
  v_token := private.create_invitation_row('organization', v_org, p #>> '{owner,email}', p #>> '{owner,full_name}', v_admin_role, null, null);
  update public.organizations set contact_email = coalesce(contact_email, (p #>> '{owner,email}')::extensions.citext) where id = v_org;

  perform private.log_audit('platform', v_org, 'organization.provisioned', 'organizations', v_org, btrim(p ->> 'name'),
    jsonb_build_object('package_version_id', v_pv.id, 'mode', v_mode));
  return jsonb_build_object('organization_id', v_org, 'subscription_id', v_sub, 'invitation_token', v_token);
end;
$$;

create or replace function public.save_invoice(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := (p ->> 'id')::uuid;
  v_status text;
  v_org uuid := (p ->> 'organization_id')::uuid;
  v_subscription uuid := (p ->> 'subscription_id')::uuid;
  v_existing_org uuid;
  v_existing_subscription uuid;
  v_item jsonb;
  v_i int := 0;
  v_sub numeric;
  v_tax numeric;
begin
  if not private.has_platform_permission('billing.manage') then perform private.forbid(); end if;
  if v_id is not null then
    select i.status, i.organization_id, i.subscription_id into v_status, v_existing_org, v_existing_subscription
      from public.billing_invoices i where i.id = v_id for update;
    if not found then perform private.fail('Invoice not found.'); end if;
    if v_status <> 'draft' then perform private.fail('Only draft invoices can be edited.'); end if;
    if v_org is distinct from v_existing_org then perform private.fail('The invoice organization cannot be changed.'); end if;
    if not (p ? 'subscription_id') then v_subscription := v_existing_subscription; end if;
  end if;
  if v_org is null then perform private.fail('Select an organization.'); end if;
  if v_subscription is not null and not exists (
    select 1 from public.subscriptions s where s.id = v_subscription and s.organization_id = v_org
  ) then perform private.fail('The subscription must belong to the invoice organization.'); end if;
  if v_id is null then
    insert into public.billing_invoices (organization_id, subscription_id, invoice_number, currency, issue_date, due_date, notes, created_by)
    values (v_org, v_subscription,
            private.next_document_number('platform', 'invoice', 'AJX-INV'),
            coalesce(p ->> 'currency', 'AED'), coalesce((p ->> 'issue_date')::date, current_date),
            coalesce((p ->> 'due_date')::date, current_date + 14), p ->> 'notes', (select auth.uid()))
    returning id into v_id;
  else
    update public.billing_invoices set subscription_id = v_subscription, currency = coalesce(p ->> 'currency', currency),
      issue_date = coalesce((p ->> 'issue_date')::date, issue_date), due_date = coalesce((p ->> 'due_date')::date, due_date),
      notes = p ->> 'notes'
    where id = v_id;
    delete from public.billing_invoice_items where invoice_id = v_id;
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p -> 'items', '[]'::jsonb)) loop
    v_i := v_i + 1;
    v_sub := round((v_item ->> 'quantity')::numeric * (v_item ->> 'unit_price')::numeric, 2);
    v_tax := round((v_sub - coalesce((v_item ->> 'discount_amount')::numeric, 0)) * coalesce((v_item ->> 'tax_rate')::numeric, 0) / 100, 2);
    insert into public.billing_invoice_items (invoice_id, description, quantity, unit_price, discount_amount, tax_rate, line_subtotal, line_tax, line_total, sort_order)
    values (v_id, v_item ->> 'description', (v_item ->> 'quantity')::numeric, (v_item ->> 'unit_price')::numeric,
            coalesce((v_item ->> 'discount_amount')::numeric, 0), coalesce((v_item ->> 'tax_rate')::numeric, 0),
            v_sub, v_tax, v_sub - coalesce((v_item ->> 'discount_amount')::numeric, 0) + v_tax, v_i);
  end loop;
  if v_i = 0 then perform private.fail('Add at least one invoice line.'); end if;

  perform private.refresh_invoice(v_id);
  if coalesce((p ->> 'issue')::boolean, false) then
    update public.billing_invoices set status = 'issued', issued_at = now() where id = v_id;
    perform private.refresh_invoice(v_id);
  end if;
  perform private.log_audit('platform', v_org, 'invoice.saved', 'billing_invoices', v_id, null, null);
  return v_id;
end;
$$;

commit;
