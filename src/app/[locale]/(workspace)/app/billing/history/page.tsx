import { ReceiptText } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { AdminListPagination } from "@/components/platform/admin-list-controls";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { OptimusTable } from "@/components/platform/optimus-table";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { BILLING_HISTORY_PAGE, billingHistory, historyPage } from "@/features/billing/billing-contact-model";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("billingHistory");
  return { title: t("title") };
}

export default async function BillingHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const ctx = await requirePermission("settings.manage");
  const { locale } = await params;
  const page = historyPage(first((await searchParams).page));
  const t = await getTranslations("billingHistory");
  const c = await getTranslations("workspaceInvoices");
  const tc = await getTranslations("common");
  const result = await (
    await createClient()
  ).rpc("workspace_billing_history", { p_org: ctx.organization.id, p_offset: (page - 1) * BILLING_HISTORY_PAGE });
  const data = billingHistory.safeParse(result.error ? null : result.data);
  return (
    <OptimusCreateFrame
      title={t("title")}
      description={t("description")}
      icon={<ReceiptText />}
      actions={
        <Link href="/app/billing" className={buttonClass("outline", "sm")}>
          {c("title")}
        </Link>
      }
    >
      {!data.success ? (
        <Card>
          <ErrorState title={c("loadError")} />
        </Card>
      ) : (
        <OptimusTable
          adjustable
          id="workspace-billing-history"
          columns={[
            { key: "date", label: tc("date"), required: true },
            { key: "event", label: t("event") },
            { key: "invoice", label: c("invoice") },
            { key: "amount", label: t("amount") },
          ]}
          labels={{ columns: c("columns"), reset: c("reset"), empty: t("empty") }}
          rows={data.data.rows.map((row) => ({
            key: row.kind + row.ref,
            cells: {
              date: <time dateTime={row.on_date}>{formatDate(row.on_date, locale)}</time>,
              event: t(`kinds.${row.kind}`),
              invoice: (
                <Link className="font-medium hover:underline" href={`/app/billing?invoice=${row.invoice}`}>
                  {row.number}
                </Link>
              ),
              amount: formatCurrency(row.amount, row.currency, locale),
            },
          }))}
          footer={
            data.data.total > BILLING_HISTORY_PAGE ? (
              <AdminListPagination page={page} pageSize={BILLING_HISTORY_PAGE} total={data.data.total} />
            ) : undefined
          }
        />
      )}
    </OptimusCreateFrame>
  );
}
