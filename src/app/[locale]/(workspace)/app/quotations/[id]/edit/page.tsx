import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { PageHeader } from "@/components/ui/page-header";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
import { siteConfig } from "@/config/site";
import { priceListAccess } from "@/features/products/price-list-model";
import {
  quotationContentVisible,
  quotationPricingEditable,
  quotationTitleEditable,
} from "@/features/quotations/pdf-model";
import { quotationInternalNote, quotationVersionPublicColumns } from "@/features/quotations/internal-note-model";
import { QuotationBuilder, type BuilderItem } from "@/features/quotations/builder";
import { loadBuilderLookups } from "@/features/quotations/loaders";
import { canWrite, fieldAccess } from "@/lib/permissions";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("quotations") };
}

export default async function EditQuotationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requirePermission("quotations.update", { write: true });
  if (!quotationContentVisible(ctx) || !quotationPricingEditable(ctx)) notFound();
  const t = await getTranslations("quotations");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const { data: q } = await supabase
    .from("quotations")
    .select("*")
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!q || !q.current_version_id) notFound();
  const [{ data: version }, { data: items }, lookups, noteResult] = await Promise.all([
    supabase
      .from("quotation_versions")
      .select(quotationVersionPublicColumns)
      .eq("organization_id", ctx.organization.id)
      .eq("quotation_id", id)
      .eq("id", q.current_version_id)
      .maybeSingle(),
    supabase.from("quotation_items").select("*").eq("version_id", q.current_version_id).order("sort_order"),
    loadBuilderLookups(
      ctx.organization.id,
      fieldAccess(ctx, "quotation", "contact_id") === "hidden" ? null : q.contact_id,
      fieldAccess(ctx, "quotation", "company_id") === "hidden" ? null : q.company_id,
    ),
    supabase.rpc("workspace_quotation_internal_note", {
      p_org: ctx.organization.id,
      p_quote: id,
      p_version: q.current_version_id,
    }),
  ]);
  if (!version) notFound();
  const note = noteResult.error ? null : (quotationInternalNote.safeParse(noteResult.data).data ?? null);
  const editable = !version.is_locked && ["draft", "changes_requested"].includes(version.status);
  return (
    <div className="mx-auto max-w-6xl min-w-0 space-y-4">
      <PageHeader
        title={`${q.quote_number} · ${tc("edit")}`}
        breadcrumbs={[
          { label: tn("quotations"), href: "/app/quotations" },
          { label: q.quote_number, href: `/app/quotations/${id}` },
          { label: tc("edit") },
        ]}
      />
      {!editable ? (
        <Alert
          tone="warning"
          action={
            <Link href={"/app/quotations/" + id} className={buttonClass("outline")}>
              {t("openQuotation")}
            </Link>
          }
        >
          {t("locked")}
        </Alert>
      ) : (
        <QuotationBuilder
          priceListsAvailable={priceListAccess(ctx).view}
          quotationId={id}
          titleReadOnly={!quotationTitleEditable(ctx)}
          internalNotesAccess={note ? (note.canEdit ? "edit" : "read") : "hidden"}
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
            internal_notes: note?.note ?? "",
            items: (items ?? []).map((i): BuilderItem => ({
              key: i.id,
              product_id: i.product_id,
              item_type: i.item_type,
              name: i.name,
              description: i.description ?? "",
              quantity: String(Number(i.quantity)),
              unit: i.unit,
              unit_price: String(i.unit_price),
              copiedPriceCurrency: i.product_id ? q.currency : undefined,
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
          canAddCompany={canWrite(ctx, "companies.create") && !needsSafeDirectory(ctx)}
          canAddContact={canWrite(ctx, "contacts.create") && !needsSafeDirectory(ctx)}
          defaultVat={Number(ctx.settings.tax_settings?.default_rate ?? siteConfig.defaultVatRate)}
          approvalRequired={q.approval_required}
        />
      )}
    </div>
  );
}
