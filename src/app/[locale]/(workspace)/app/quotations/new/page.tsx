import { Alert } from "@/components/ui/feedback";
import { quoteTermsTemplate } from "@/features/quotations/terms-template-model";
import { notFound } from "next/navigation";
import { priceListAccess } from "@/features/products/price-list-model";
import { quotationPricingEditable, quotationTitleEditable } from "@/features/quotations/pdf-model";
import { getTranslations } from "next-intl/server";
import { OptimusCommercialHeader } from "@/features/platform/optimus-commercial-ui";
import { siteConfig } from "@/config/site";
import { QuotationBuilder } from "@/features/quotations/builder";
import { loadBuilderLookups } from "@/features/quotations/loaders";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { fieldAccess } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { toIsoDate } from "@/lib/utils";

export default async function NewQuotationPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("quotations.create", { write: true });
  if (!quotationPricingEditable(ctx) || !quotationTitleEditable(ctx)) notFound();
  const t = await getTranslations("quotations");
  const tn = await getTranslations("nav");
  const dealId = first((await searchParams).deal);
  let deal: {
    id: string;
    name: string;
    contact_id: string | null;
    company_id: string | null;
    currency: string;
  } | null = null;
  if (dealId) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("deals")
      .select("id, name, contact_id, company_id, currency")
      .eq("organization_id", ctx.organization.id)
      .eq("id", dealId)
      .is("deleted_at", null)
      .eq("status", "open")
      .maybeSingle();
    deal = data;
  }
  const [lookups, templateResponse] = await Promise.all([
    loadBuilderLookups(ctx.organization.id, deal?.contact_id, deal?.company_id, false),
    (await createClient()).rpc("workspace_quote_terms_templates", { p_org: ctx.organization.id }),
  ]);
  const templates = quoteTermsTemplate.array().max(10).safeParse(templateResponse.data);
  if (deal && !lookups.deals.some((o) => o.value === deal?.id))
    lookups.deals.unshift({ value: deal.id, label: deal.name });
  const activeContact =
    deal?.contact_id && lookups.contacts.some((o) => o.value === deal?.contact_id) ? deal.contact_id : null;
  const activeCompany =
    deal?.company_id && lookups.companies.some((o) => o.value === deal?.company_id) ? deal.company_id : null;
  const qs = ctx.settings.quotation_settings ?? {};
  const vat = Number(ctx.settings.tax_settings?.default_rate ?? siteConfig.defaultVatRate);
  const today = new Date();
  const valid = new Date(today.getTime() + Number(qs.validity_days ?? 30) * 86400000);
  return (
    <div className="mx-auto max-w-6xl min-w-0 space-y-4">
      <OptimusCommercialHeader
        area="billing"
        title={t("new")}
        breadcrumbs={[{ label: tn("quotations"), href: "/app/quotations" }, { label: t("new") }]}
      />
      {deal?.contact_id && !activeContact ? (
        <Alert tone="warning">{(await getTranslations("contactArchive"))("unavailablePrefill")}</Alert>
      ) : null}
      {deal?.company_id && !activeCompany ? (
        <Alert tone="warning">{(await getTranslations("companyArchive"))("unavailablePrefill")}</Alert>
      ) : null}
      {dealId && !deal ? (
        <Alert tone="warning">{(await getTranslations("companyArchive"))("unavailableDealPrefill")}</Alert>
      ) : null}
      <QuotationBuilder
        internalNotesAccess={fieldAccess(ctx, "quotation", "internal_notes") === "edit" ? "edit" : "hidden"}
        priceListsAvailable={priceListAccess(ctx).view}
        termsTemplates={templates.success ? templates.data : undefined}
        initial={{
          title: deal?.name ?? "",
          currency: deal?.currency ?? ctx.organization.currency,
          contact_id: activeContact ?? "",
          company_id: activeCompany ?? "",
          deal_id: deal?.id ?? "",
          issue_date: toIsoDate(today),
          valid_until: toIsoDate(valid),
          terms: qs.default_terms ?? "",
          customer_notes: "",
          internal_notes: "",
          items: [],
        }}
        catalogue={lookups.catalogue}
        contacts={lookups.contacts}
        companies={lookups.companies}
        deals={lookups.deals}
        defaultVat={vat}
        approvalRequired={qs.approval_required !== false}
      />
    </div>
  );
}
