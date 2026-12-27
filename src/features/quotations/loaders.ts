import "server-only";
import type { Option } from "@/components/ui/select";
import { companyOptions, contactOptions } from "@/features/crm/lookups";
import { createClient } from "@/lib/supabase/server";
import type { CatalogueItem } from "./builder";

export async function loadBuilderLookups(
  orgId: string,
  currentContactId?: string | null,
  currentCompanyId?: string | null,
  historical = true,
) {
  const supabase = await createClient();
  const [contacts, companies, { data: deals }, { data: products }] = await Promise.all([
    contactOptions(orgId, currentContactId, historical),
    companyOptions(orgId, currentCompanyId, historical),
    supabase
      .from("deals")
      .select("id, name")
      .eq("organization_id", orgId)
      .eq("status", "open")
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(300),
    supabase
      .from("products")
      .select(
        "id, name, item_type, unit_price, currency, tax_rate, tax_category, unit, description, max_discount_percent",
      )
      .eq("organization_id", orgId)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("name")
      .limit(500),
  ]);
  return {
    contacts,
    companies,
    deals: (deals ?? []).map((d) => ({ value: d.id, label: d.name })) as Option[],
    catalogue: (products ?? []).map((p) => ({
      ...p,
      unit_price: Number(p.unit_price),
      tax_rate: Number(p.tax_rate),
      max_discount_percent: p.max_discount_percent === null ? null : Number(p.max_discount_percent),
    })) as CatalogueItem[],
  };
}
