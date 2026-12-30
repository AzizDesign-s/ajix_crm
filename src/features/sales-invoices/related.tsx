import "server-only";
import { Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import {
  quotationContentVisible,
  quotationPricingEditable,
  quotationTitleEditable,
} from "@/features/quotations/pdf-model";
import { Link } from "@/i18n/navigation";
import { can, canWrite, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";
import { salesInvoiceState, workspaceToday } from "./model";

export function canCreateSalesInvoice(ctx: WorkspaceContext) {
  return canWrite(ctx, "quotations.create") && quotationPricingEditable(ctx) && quotationTitleEditable(ctx);
}

/** The newest invoices of one company, contact or deal. */
export async function RelatedSalesInvoices({
  ctx,
  by,
  id,
  locale,
  canAdd = true,
}: {
  ctx: WorkspaceContext;
  by: "company" | "contact" | "deal";
  id: string;
  locale: string;
  canAdd?: boolean;
}) {
  if (!can(ctx, "quotations.read") || !quotationContentVisible(ctx)) return null;
  const [t, related, db] = await Promise.all([
    getTranslations("salesInvoices"),
    getTranslations("relatedWorkspaceRecords"),
    createClient(),
  ]);
  const { data, error } = await db
    .from("sales_invoices")
    .select("id,invoice_number,title,status,due_date,currency,total")
    .eq("organization_id", ctx.organization.id)
    .eq(`${by}_id`, id)
    .order("created_at", { ascending: false })
    .limit(6);
  const today = workspaceToday(ctx.organization.timezone);
  return (
    <Card>
      <CardHeader
        title={related("group", { records: t("title") })}
        actions={
          canAdd && canCreateSalesInvoice(ctx) ? (
            <Link className={buttonClass("outline", "sm")} href={`/app/invoices/new?${by}=${id}`}>
              <Plus aria-hidden />
              {t("new")}
            </Link>
          ) : undefined
        }
      />
      {error ? (
        <ErrorState title={t("loadError")} />
      ) : !data.length ? (
        <EmptyState compact className="px-5 py-4" title={related("empty")} />
      ) : (
        <ul className="divide-y divide-border">
          {data.slice(0, 5).map((row) => {
            const state = salesInvoiceState(row.status, row.due_date, today);
            return (
              <li key={row.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-5 py-2.5">
                <Link className="min-w-0 text-sm break-words hover:text-primary" href={`/app/invoices/${row.id}`}>
                  <bdi>{row.invoice_number ?? row.title}</bdi>
                </Link>
                <StatusBadge status={state} label={t(`states.${state}`)} />
                <span className="text-xs tabular-nums">{formatCurrency(row.total, row.currency, locale)}</span>
              </li>
            );
          })}
        </ul>
      )}
      {data && data.length > 5 ? (
        <p className="border-t border-border px-5 py-3 text-xs text-muted">{related("limited")}</p>
      ) : null}
    </Card>
  );
}
