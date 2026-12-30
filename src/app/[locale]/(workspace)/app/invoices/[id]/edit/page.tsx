import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { siteConfig } from "@/config/site";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import type { BuilderItem } from "@/features/quotations/line-items";
import { loadBuilderLookups } from "@/features/quotations/loaders";
import { quotationPricingEditable, quotationTitleEditable } from "@/features/quotations/pdf-model";
import { SalesInvoiceForm } from "@/features/sales-invoices/form";
import { salesInvoiceRights } from "@/features/sales-invoices/model";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("salesInvoices");
  return { title: t("title") };
}

export default async function EditInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requirePermission("quotations.update", { write: true });
  if (!quotationPricingEditable(ctx) || !quotationTitleEditable(ctx)) notFound();
  const [t, tc, db] = await Promise.all([getTranslations("salesInvoices"), getTranslations("common"), createClient()]);
  const org = ctx.organization.id;
  const { data: inv } = await db
    .from("sales_invoices")
    .select(
      "id,invoice_number,title,currency,company_id,contact_id,deal_id,issue_date,due_date,terms,customer_notes,payment_details",
    )
    .eq("organization_id", org)
    .eq("id", id)
    .maybeSingle();
  if (!inv) notFound();
  const [items, rights, lookups, deal] = await Promise.all([
    db.from("sales_invoice_items").select("*").eq("organization_id", org).eq("invoice_id", id).order("sort_order"),
    db.rpc("sales_invoice_rights", { p_invoice: id }),
    loadBuilderLookups(org, inv.contact_id, inv.company_id),
    inv.deal_id
      ? db.from("deals").select("id,name").eq("organization_id", org).eq("id", inv.deal_id).maybeSingle()
      : null,
  ]);
  if (items.error) throw new Error("Invoice lines unavailable");
  if (deal?.data && !lookups.deals.some((option) => option.value === deal.data?.id))
    lookups.deals.unshift({ value: deal.data.id, label: deal.data.name });
  const name = inv.invoice_number ?? inv.title;
  return (
    <div className="mx-auto max-w-6xl min-w-0 space-y-4">
      <PageHeader
        title={`${name} · ${tc("edit")}`}
        breadcrumbs={[
          { label: t("title"), href: "/app/invoices" },
          { label: name, href: `/app/invoices/${id}` },
          { label: tc("edit") },
        ]}
      />
      {!salesInvoiceRights.safeParse(rights.data).data?.edit ? (
        <Alert
          tone="warning"
          action={
            <Link href={`/app/invoices/${id}`} className={buttonClass("outline")}>
              {t("openInvoice")}
            </Link>
          }
        >
          {t("locked")}
        </Alert>
      ) : (
        <SalesInvoiceForm
          invoiceId={id}
          initial={{
            title: inv.title,
            currency: inv.currency,
            company_id: inv.company_id ?? "",
            contact_id: inv.contact_id ?? "",
            deal_id: inv.deal_id ?? "",
            issue_date: inv.issue_date ?? "",
            due_date: inv.due_date ?? "",
            terms: inv.terms ?? "",
            customer_notes: inv.customer_notes ?? "",
            payment_details: inv.payment_details ?? "",
          }}
          initialItems={items.data.map((i): BuilderItem => ({
            key: i.id,
            product_id: i.product_id,
            item_type: i.item_type,
            name: i.name,
            description: i.description ?? "",
            quantity: String(Number(i.quantity)),
            unit: i.unit,
            unit_price: String(i.unit_price),
            copiedPriceCurrency: i.product_id ? inv.currency : undefined,
            discount_percent: String(Number(i.discount_percent)),
            tax_rate: String(Number(i.tax_rate)),
            tax_category: i.tax_category,
            max_discount: lookups.catalogue.find((c) => c.id === i.product_id)?.max_discount_percent ?? null,
          }))}
          catalogue={lookups.catalogue}
          contacts={lookups.contacts}
          companies={lookups.companies}
          deals={lookups.deals}
          defaultVat={Number(ctx.settings.tax_settings?.default_rate ?? siteConfig.defaultVatRate)}
          canAddCompany={canWrite(ctx, "companies.create") && !needsSafeDirectory(ctx)}
          canAddContact={canWrite(ctx, "contacts.create") && !needsSafeDirectory(ctx)}
        />
      )}
    </div>
  );
}
