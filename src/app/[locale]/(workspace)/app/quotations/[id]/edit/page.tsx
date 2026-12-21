import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Alert } from "@/components/ui/feedback";
import { OptimusCommercialHeader } from "@/features/platform/optimus-commercial-ui";
import { siteConfig } from "@/config/site";
import { QuotationBuilder, type BuilderItem } from "@/features/quotations/builder";
import { loadBuilderLookups } from "@/features/quotations/loaders";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

export default async function EditQuotationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("quotations.update", { write: true });
  const t = await getTranslations("quotations");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const { data: q } = await supabase.from("quotations").select("*").eq("id", id).is("deleted_at", null).maybeSingle();
  if (!q) notFound();
  const [{ data: version }, { data: items }, lookups] = await Promise.all([
    supabase.from("quotation_versions").select("*").eq("id", q.current_version_id).maybeSingle(),
    supabase.from("quotation_items").select("*").eq("version_id", q.current_version_id).order("sort_order"),
    loadBuilderLookups(ctx.organization.id),
  ]);
  if (!version) notFound();
  const editable = !version.is_locked && ["draft", "changes_requested"].includes(version.status);
  return (
    <div className="mx-auto max-w-6xl min-w-0 space-y-4">
      <OptimusCommercialHeader
        area="billing"
        title={`${q.quote_number} · ${tc("edit")}`}
        breadcrumbs={[
          { label: tn("quotations"), href: "/app/quotations" },
          { label: q.quote_number, href: `/app/quotations/${id}` },
          { label: tc("edit") },
        ]}
      />
      {!editable ? (
        <Alert tone="warning">{t("locked")}</Alert>
      ) : (
        <QuotationBuilder
          quotationId={id}
          initial={{
            title: q.title,
            currency: q.currency,
            contact_id: q.contact_id ?? "",
            company_id: q.company_id ?? "",
            deal_id: q.deal_id ?? "",
            issue_date: version.issue_date ?? "",
            valid_until: version.valid_until ?? "",
            terms: version.terms ?? "",
            customer_notes: version.customer_notes ?? "",
            internal_notes: version.internal_notes ?? "",
            items: (items ?? []).map((i): BuilderItem => ({
              key: i.id,
              product_id: i.product_id,
              item_type: i.item_type,
              name: i.name,
              description: i.description ?? "",
              quantity: String(Number(i.quantity)),
              unit: i.unit,
              unit_price: String(i.unit_price),
              discount_percent: String(Number(i.discount_percent)),
              tax_rate: String(Number(i.tax_rate)),
              tax_category: i.tax_category,
              max_discount: lookups.catalogue.find((c) => c.id === i.product_id)?.max_discount_percent ?? null,
            })),
          }}
          catalogue={lookups.catalogue}
          contacts={lookups.contacts}
          companies={lookups.companies}
          deals={lookups.deals}
          defaultVat={Number(ctx.settings.tax_settings?.default_rate ?? siteConfig.defaultVatRate)}
          approvalRequired={q.approval_required}
        />
      )}
    </div>
  );
}
