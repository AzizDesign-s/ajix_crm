-- Explicit Data API privileges for the platform commercial screens.
-- Keep all existing row-level policies and organization boundaries in force.
do $$
declare target text;
begin
  foreach target in array array[
    'packages', 'package_versions', 'package_version_modules',
    'modules', 'module_dependencies', 'organization_module_activations',
    'organizations', 'subscriptions', 'subscription_history',
    'billing_invoices', 'billing_invoice_items', 'billing_payments', 'billing_credit_adjustments'
  ] loop
    if not coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.' || target)), false) then
      raise exception 'Expected row-level security on public.%', target;
    end if;
  end loop;
end $$;

grant select on public.packages, public.package_versions, public.package_version_modules,
  public.modules, public.module_dependencies, public.organization_module_activations,
  public.organizations, public.subscriptions, public.subscription_history,
  public.billing_invoices, public.billing_invoice_items, public.billing_payments,
  public.billing_credit_adjustments to authenticated;
grant insert, update on public.packages, public.package_versions to authenticated;
grant insert, delete on public.package_version_modules to authenticated;
grant update (is_available, description) on public.modules to authenticated;
