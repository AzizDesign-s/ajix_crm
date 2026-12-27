import "server-only";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { RecordQuickEditButton } from "@/components/shared/record-quick-edit";
import { Avatar } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { can, fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatNumber } from "@/lib/utils";
import type { QuickEditTable } from "./quick-edit-model";
import { SUMMARY_DEAL_LIMIT, summarizeDeals, type SummaryDeal } from "./record-summary-model";

export type SummaryItem = { label: string; value: ReactNode };

/** Deal figures for a contact or company, limited to deals and fields the reader may see. */
export async function linkedDealItems(
  ctx: WorkspaceContext,
  column: "contact_id" | "company_id",
  id: string,
  locale: string,
): Promise<SummaryItem[]> {
  if (
    !can(ctx, "deals.read") ||
    [column, "status", "value", "currency"].some((field) => fieldAccess(ctx, "deal", field) === "hidden")
  )
    return [];
  const [t, client] = await Promise.all([getTranslations("recordSummary"), createClient()]);
  const { data, error } = await client
    .from("deals")
    .select("status, value, currency")
    .eq("organization_id", ctx.organization.id)
    .eq(column, id)
    .is("deleted_at", null)
    .limit(SUMMARY_DEAL_LIMIT + 1);
  if (error) return [{ label: t("openDeals"), value: t("unavailable") }];
  const { currency } = ctx.organization;
  const totals = summarizeDeals((data ?? []) as SummaryDeal[], currency);
  if (!totals.complete) return [{ label: t("openDeals"), value: t("many", { count: SUMMARY_DEAL_LIMIT }) }];
  return [
    { label: t("openDeals"), value: formatNumber(totals.open, locale) },
    { label: t("openValue"), value: formatCurrency(totals.openValue, currency, locale) },
    { label: t("wonValue"), value: formatCurrency(totals.wonValue, currency, locale) },
  ];
}

/** The same identity strip on every record page: who or what it is, its ID, its owner and key figures. */
export async function RecordSummary({
  table,
  id,
  name,
  owner,
  items = [],
  canEdit,
}: {
  table: QuickEditTable;
  id: string;
  name: string;
  /** Undefined when the reader may not see the owner. */
  owner?: string | null;
  items?: SummaryItem[];
  canEdit: boolean;
}) {
  const t = await getTranslations("recordSummary");
  return (
    <Card className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={name} size="lg" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p className="text-xs text-muted">
            {t("id")}{" "}
            <bdi dir="ltr" className="font-mono select-all" title={id}>
              {id.slice(0, 8)}
            </bdi>
          </p>
        </div>
      </div>
      <dl className="flex min-w-0 flex-1 basis-56 flex-wrap gap-x-6 gap-y-3">
        {[...(owner === undefined ? [] : [{ label: t("owner"), value: owner ?? t("unassigned") }]), ...items].map(
          (item) => (
            <div key={item.label} className="min-w-0">
              <dt className="text-xs text-muted">{item.label}</dt>
              <dd className="tabular text-sm font-medium">{item.value ?? "—"}</dd>
            </div>
          ),
        )}
      </dl>
      {canEdit ? <RecordQuickEditButton table={table} id={id} /> : null}
    </Card>
  );
}
