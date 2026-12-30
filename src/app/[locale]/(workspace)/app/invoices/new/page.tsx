import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/ui/page-header";
import { siteConfig } from "@/config/site";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { loadBuilderLookups } from "@/features/quotations/loaders";
import { SalesInvoiceForm } from "@/features/sales-invoices/form";
import { addDays, salesInvoiceSettings, workspaceToday } from "@/features/sales-invoices/model";
import { canCreateSalesInvoice } from "@/features/sales-invoices/related";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("salesInvoices");
  return { title: t("new") };
}

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("quotations.create", { write: true });
  if (!canCreateSalesInvoice(ctx)) notFound();
  const [t, params, db] = await Promise.all([getTranslations("salesInvoices"), searchParams, createClient()]);
  const org = ctx.organization.id;
  const asked = (key: string) => z.uuid().safeParse(first(params[key])).data ?? null;
  const dealId = asked("deal");
  const [saved, found] = await Promise.all([
    db.from("organization_settings").select("invoice_settings").eq("organization_id", org).maybeSingle(),
    dealId
      ? db
          .from("deals")
          .select("id,name,contact_id,company_id,currency")
          .eq("organization_id", org)
          .eq("id", dealId)
          .is("deleted_at", null)
          .maybeSingle()
      : null,
  ]);
  const deal = found?.data ?? null;
  const wantedContact = deal ? deal.contact_id : asked("contact");
  const wantedCompany = deal ? deal.company_id : asked("company");
  const lookups = await loadBuilderLookups(org, wantedContact, wantedCompany, false);
  // A won deal is closed, so it is missing from the open deals.
  if (deal && !lookups.deals.some((option) => option.value === deal.id))
    lookups.deals.unshift({ value: deal.id, label: deal.name });
  const contact = lookups.contacts.find((option) => option.value === wantedContact);
  const company = lookups.companies.find((option) => option.value === (wantedCompany ?? contact?.company_id));
  const settings = salesInvoiceSettings(saved.data?.invoice_settings);
  const today = workspaceToday(ctx.organization.timezone);
  return (
    <div className="mx-auto max-w-6xl min-w-0 space-y-4">
      <PageHeader title={t("new")} breadcrumbs={[{ label: t("title"), href: "/app/invoices" }, { label: t("new") }]} />
      <SalesInvoiceForm
        initial={{
          title: deal?.name ?? "",
          currency: deal?.currency ?? ctx.organization.currency,
          company_id: company?.value ?? "",
          contact_id: contact?.value ?? "",
          deal_id: deal?.id ?? "",
          issue_date: today,
          due_date: addDays(today, settings.due_days),
          terms: settings.terms,
          customer_notes: "",
          payment_details: settings.payment_details,
        }}
        initialItems={[]}
        catalogue={lookups.catalogue}
        contacts={lookups.contacts}
        companies={lookups.companies}
        deals={lookups.deals}
        defaultVat={Number(ctx.settings.tax_settings?.default_rate ?? siteConfig.defaultVatRate)}
        canAddCompany={canWrite(ctx, "companies.create") && !needsSafeDirectory(ctx)}
        canAddContact={canWrite(ctx, "contacts.create") && !needsSafeDirectory(ctx)}
      />
    </div>
  );
}
