import { PageHeader } from "@/components/ui/page-header";
import { Alert } from "@/components/ui/feedback";
import { quoteTermsTemplate } from "@/features/quotations/terms-template-model";
import { notFound } from "next/navigation";
import { priceListAccess } from "@/features/products/price-list-model";
import { quotationPricingEditable, quotationTitleEditable } from "@/features/quotations/pdf-model";
import { getTranslations } from "next-intl/server";
import { siteConfig } from "@/config/site";
import { QuotationBuilder } from "@/features/quotations/builder";
import { loadBuilderLookups } from "@/features/quotations/loaders";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { z } from "zod";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { canWrite, fieldAccess } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { toIsoDate } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("quotations");
  return { title: t("new") };
}

export default async function NewQuotationPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("quotations.create", { write: true });
  if (!quotationPricingEditable(ctx) || !quotationTitleEditable(ctx)) notFound();
  const t = await getTranslations("quotations");
  const tn = await getTranslations("nav");
  const sp = await searchParams;
  const dealId = first(sp.deal);
  const asked = (raw: string | undefined) => z.uuid().safeParse(raw).data ?? null;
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
    loadBuilderLookups(
      ctx.organization.id,
      deal ? deal.contact_id : asked(first(sp.contact)),
      deal ? deal.company_id : asked(first(sp.company)),
      false,
    ),
    (await createClient()).rpc("workspace_quote_terms_templates", { p_org: ctx.organization.id }),
  ]);
  const templates = quoteTermsTemplate.array().max(10).safeParse(templateResponse.data);
  if (deal && !lookups.deals.some((o) => o.value === deal?.id))
    lookups.deals.unshift({ value: deal.id, label: deal.name });
  const wantedContact = deal ? deal.contact_id : asked(first(sp.contact));
  const contact = lookups.contacts.find((o) => o.value === wantedContact);
  const activeContact = contact?.value ?? null;
  // A quotation started from a contact is for that contact's company.
  const wantedCompany = deal ? deal.company_id : (asked(first(sp.company)) ?? contact?.company_id ?? null);
  const activeCompany = lookups.companies.some((o) => o.value === wantedCompany) ? wantedCompany : null;
  const qs = ctx.settings.quotation_settings ?? {};
  const vat = Number(ctx.settings.tax_settings?.default_rate ?? siteConfig.defaultVatRate);
  const today = new Date();
  const valid = new Date(today.getTime() + Number(qs.validity_days ?? 30) * 86400000);
  return (
    <div className="mx-auto max-w-6xl min-w-0 space-y-4">
      <PageHeader
        title={t("new")}
        breadcrumbs={[{ label: tn("quotations"), href: "/app/quotations" }, { label: t("new") }]}
      />
      {wantedContact && !activeContact ? (
        <Alert tone="warning">{(await getTranslations("contactArchive"))("unavailablePrefill")}</Alert>
      ) : null}
      {wantedCompany && !activeCompany ? (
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
        canAddCompany={canWrite(ctx, "companies.create") && !needsSafeDirectory(ctx)}
        canAddContact={canWrite(ctx, "contacts.create") && !needsSafeDirectory(ctx)}
        defaultVat={vat}
        approvalRequired={qs.approval_required !== false}
      />
    </div>
  );
}
