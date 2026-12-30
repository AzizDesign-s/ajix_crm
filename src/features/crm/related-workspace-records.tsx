import "server-only";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { StatusBadge } from "@/components/ui/badge";
import { Plus } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { quotationPricingEditable, quotationTitleEditable } from "@/features/quotations/pdf-model";
import { Link } from "@/i18n/navigation";
import { canWrite, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";
import { RelatedSalesInvoices } from "@/features/sales-invoices/related";
import { CompanyCommercialHistory } from "./company-commercial-history";
import { RelatedConversionLeads } from "./related-conversion-leads";
import { DirectoryDuplicateReview } from "./directory-duplicate-review";
import { ProfileCustomFields } from "./profile-custom-fields";
import { WorkspaceDirectoryTags } from "./workspace-directory-tags";

const row = z.object({
  id: z.string().uuid(),
  full_name: z.string().nullish(),
  archived: z.boolean().nullish(),
  name: z.string().nullish(),
  quote_number: z.string().nullish(),
  internal_status: z.enum(["draft", "pending_approval", "approved", "rejected", "changes_requested"]).nullish(),
  status: z.enum(["open", "won", "lost"]).nullish(),
  value: z.number().nullish(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullish(),
});

const related = z.object({
  contacts: z.array(row).max(6).optional(),
  deals: z.array(row).max(6).optional(),
  quotations: z.array(row).max(6).optional(),
});

export async function RelatedWorkspaceRecords({
  ctx,
  parent,
  id,
  locale,
  contactArchived = false,
  companyArchived = false,
}: {
  ctx: WorkspaceContext;
  parent: "contacts" | "companies";
  id: string;
  locale: string;
  contactArchived?: boolean;
  companyArchived?: boolean;
}) {
  const [t, nav, quotations, db, archive] = await Promise.all([
    getTranslations("relatedWorkspaceRecords"),
    getTranslations("nav"),
    getTranslations("quotations"),
    createClient(),
    getTranslations("contactArchive"),
  ]);
  const { data, error } = await db.rpc("workspace_related_records", {
    p_org: ctx.organization.id,
    p_parent: parent,
    p_record: id,
  });
  const result = related.safeParse(data);
  const tags = (
    <>
      <ProfileCustomFields ctx={ctx} entity={parent === "contacts" ? "contact" : "company"} id={id} locale={locale} />
      <WorkspaceDirectoryTags ctx={ctx} entity={parent === "contacts" ? "contact" : "company"} id={id} />
      <DirectoryDuplicateReview ctx={ctx} entity={parent === "contacts" ? "contact" : "company"} id={id} />
      {parent === "companies" ? <CompanyCommercialHistory ctx={ctx} id={id} locale={locale} /> : null}
    </>
  );
  const open = parent === "companies" ? !companyArchived : !contactArchived;
  const canAdd = {
    contacts: open && parent === "companies" && canWrite(ctx, "contacts.create"),
    deals: open && canWrite(ctx, "deals.create"),
    quotations:
      open && canWrite(ctx, "quotations.create") && quotationPricingEditable(ctx) && quotationTitleEditable(ctx),
  };
  if (error || !result.success)
    return (
      <>
        {tags}
        <Card>
          <CardHeader title={t("title")} />
          <ErrorState title={t("unavailable")} />
        </Card>
      </>
    );
  return (
    <>
      {tags}
      <RelatedConversionLeads ctx={ctx} parent={parent} id={id} />
      {(["contacts", "deals", "quotations"] as const).map((kind) => {
        const rows = result.data[kind];
        if (!rows) return null;
        return (
          <Card key={kind}>
            <CardHeader
              title={t("group", { records: nav(kind) })}
              actions={
                canAdd[kind] ? (
                  <Link
                    className={buttonClass("outline", "sm")}
                    href={`/app/${kind}/new?${parent === "companies" ? "company" : "contact"}=${id}`}
                  >
                    <Plus aria-hidden />
                    {t(`new.${kind}`)}
                  </Link>
                ) : undefined
              }
            />
            {rows.length === 0 ? (
              <EmptyState compact className="px-5 py-4" title={t("empty")} />
            ) : (
              <ul className="divide-y divide-border">
                {rows.slice(0, 5).map((r) => (
                  <li className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-5 py-2.5" key={r.id}>
                    <Link className="min-w-0 text-sm break-words hover:text-primary" href={`/app/${kind}/${r.id}`}>
                      <bdi>{r.full_name || r.name || r.quote_number || t("view")}</bdi>
                    </Link>
                    {kind === "contacts" && r.archived ? (
                      <span className="text-xs text-muted">{archive("archived")}</span>
                    ) : null}
                    {kind === "deals" && r.status ? <StatusBadge status={r.status} label={t(r.status)} /> : null}
                    {kind === "quotations" && r.internal_status ? (
                      <StatusBadge status={r.internal_status} label={quotations(`internal.${r.internal_status}`)} />
                    ) : null}
                    {kind === "deals" && r.value != null && r.currency ? (
                      <span className="text-xs tabular-nums">{formatCurrency(r.value, r.currency, locale)}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {rows.length > 5 ? (
              <p className="border-t border-border px-5 py-3 text-xs text-muted">{t("limited")}</p>
            ) : null}
          </Card>
        );
      })}
      <RelatedSalesInvoices
        ctx={ctx}
        by={parent === "companies" ? "company" : "contact"}
        id={id}
        locale={locale}
        canAdd={open}
      />
    </>
  );
}
