import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/page-header";
import { InvoiceBuilder } from "@/features/platform/components";
import { requirePlatform } from "@/lib/auth/platform";
import { first, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePlatform("billing.manage");
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const supabase = await createClient();
  const { data: orgs } = await supabase.from("organizations").select("id, name, currency").order("name").limit(1000);
  return (
    <>
      <PageHeader
        title={t("invoiceNew")}
        breadcrumbs={[{ label: tn("billing"), href: "/admin/billing" }, { label: t("invoiceNew") }]}
      />
      <InvoiceBuilder
        organizations={(orgs ?? []).map((o) => ({ value: o.id, label: o.name, currency: o.currency }))}
        defaultOrg={first((await searchParams).org)}
      />
    </>
  );
}
