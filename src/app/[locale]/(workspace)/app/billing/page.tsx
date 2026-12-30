import { WorkspaceInvoiceView } from "@/features/billing/workspace-invoice-view";
import { WorkspaceBillingSummary } from "@/features/billing/workspace-billing-summary";
import { billingBalanceLimit } from "@/features/billing/workspace-billing-summary-model";
import { WorkspaceBillingReminders } from "@/features/billing/workspace-billing-reminders";
import { reminderDate, reminderStatuses, reminderThrough } from "@/features/billing/workspace-billing-reminders-model";
import { BillingContactCard } from "@/features/billing/billing-contact-card";
import { getTranslations } from "next-intl/server";
import { AdminListPagination, AdminListToolbar } from "@/components/platform/admin-list-controls";
import { OptimusTable } from "@/components/platform/optimus-table";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/feedback";
import { issuedInvoiceStatuses, workspaceInvoiceFilters } from "@/features/billing/workspace-invoices-model";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { buildQueryString, escapeSearch, parseListParams, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";

const path = "/app/billing";
const columns =
  "id,invoice_number,status,currency,issue_date,due_date,total,amount_paid,credit_total,balance_due" as const;

export async function generateMetadata() {
  const t = await getTranslations("workspaceInvoices");
  return { title: t("title") };
}

export default async function WorkspaceBilling({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const ctx = await requirePermission("settings.manage");
  const { locale } = await params,
    sp = await searchParams;
  const c = await getTranslations("workspaceInvoices"),
    admin = await getTranslations("admin"),
    common = await getTranslations("common"),
    quotes = await getTranslations("quotations");
  const parsed = workspaceInvoiceFilters(sp);
  const list = parseListParams(sp, { sortable: [], defaultSort: "issue_date" });
  if (parsed.invoice || parsed.invalidInvoice)
    return (
      <WorkspaceInvoiceView
        ctx={ctx}
        locale={locale}
        id={parsed.invoice || null}
        closeHref={path + buildQueryString(sp, { invoice: null })}
      />
    );
  const db = await createClient();
  const base = () =>
    db
      .from("billing_invoices")
      .select(columns, { count: "exact" })
      .eq("organization_id", ctx.organization.id)
      .neq("status", "draft")
      .not("issued_at", "is", null);
  const today = reminderDate(new Date());
  const reminders = await base()
    .in("status", [...reminderStatuses])
    .gt("balance_due", 0)
    .lte("due_date", reminderThrough(today))
    .order("due_date")
    .order("id")
    .limit(10);
  const outstanding = () =>
    base()
      .in("status", [...reminderStatuses])
      .gt("balance_due", 0);
  const [balances, overdueCount, upcomingCount] = await Promise.all([
    outstanding().order("id").limit(billingBalanceLimit),
    outstanding().lt("due_date", today).limit(1),
    outstanding().gte("due_date", today).limit(1),
  ]);
  const balanceCounts =
    balances.error || overdueCount.error || upcomingCount.error
      ? null
      : { outstanding: balances.count, overdue: overdueCount.count, upcoming: upcomingCount.count };
  let q = base();
  if (parsed.status) q = q.eq("status", parsed.status);
  if (parsed.from) q = q.gte("issue_date", parsed.from);
  if (parsed.to) q = q.lte("issue_date", parsed.to);
  if (list.q) q = q.ilike("invoice_number", "%" + escapeSearch(list.q) + "%");
  const invoices = parsed.invalidDate
    ? null
    : await q.order("issue_date", { ascending: false }).order("id").range(list.from, list.to);
  const money = (v: number | string, code: string) => formatCurrency(v, code, locale);
  const day = (v: string | null) => formatDate(v, locale);
  const status = (v: string) => admin(`invoiceStatus.${v}` as "invoiceStatus.issued");
  const toolbar = (
    <AdminListToolbar
      searchPlaceholder={c("search")}
      filters={[
        {
          key: "status",
          label: common("status"),
          options: issuedInvoiceStatuses.map((value) => ({ value, label: status(value) })),
        },
        { key: "from", type: "date", label: c("from") },
        { key: "to", type: "date", label: c("to") },
      ]}
    />
  );
  return (
    <OptimusCreateFrame
      title={c("title")}
      description={c("description")}
      actions={
        <div className="flex flex-wrap gap-2">
          {canWrite(ctx, "settings.manage") ? (
            <Link href="/app/support?category=billing&new=billing" className={buttonClass("outline", "sm")}>
              {c("billingSupport")}
            </Link>
          ) : null}
          <Link href="/app/settings/subscription" className={buttonClass("outline", "sm")}>
            {c("subscription")}
          </Link>
        </div>
      }
    >
      <WorkspaceBillingSummary
        raw={balances.error ? null : balances.data}
        today={today}
        locale={locale}
        exactCounts={balanceCounts}
      />
      <div className="grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0">
          {invoices?.error || parsed.invalidDate ? (
            <Card>
              {toolbar}
              <ErrorState title={c(parsed.invalidDate ? "badDates" : "loadError")} />
            </Card>
          ) : (
            <OptimusTable
              adjustable
              id="workspace-issued-invoices"
              toolbar={toolbar}
              columns={[
                { key: "number", label: c("invoice"), required: true },
                { key: "status", label: common("status") },
                { key: "issue", label: quotes("issueDate") },
                { key: "due", label: admin("dueDate") },
                { key: "total", label: quotes("grandTotal") },
                { key: "balance", label: admin("balanceDue") },
              ]}
              labels={{ columns: c("columns"), reset: c("reset"), empty: c("empty") }}
              rows={(invoices?.data ?? []).map((i) => ({
                key: i.id,
                cells: {
                  number: (
                    <Link
                      className="font-medium whitespace-nowrap text-primary hover:underline"
                      href={path + buildQueryString(sp, { invoice: i.id })}
                    >
                      {i.invoice_number}
                    </Link>
                  ),
                  status: <StatusBadge status={i.status} label={status(i.status)} />,
                  issue: <span className="whitespace-nowrap">{day(i.issue_date)}</span>,
                  due: <span className="whitespace-nowrap">{day(i.due_date)}</span>,
                  total: money(i.total, i.currency),
                  balance: money(i.balance_due, i.currency),
                },
              }))}
              footer={
                (invoices?.count ?? 0) > 0 ? (
                  <AdminListPagination page={list.page} pageSize={list.pageSize} total={invoices?.count ?? 0} />
                ) : undefined
              }
            />
          )}
        </div>
        <div className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-1">
          <WorkspaceBillingReminders
            raw={reminders.error ? null : reminders.data}
            today={today}
            locale={locale}
            exactCount={reminders.count}
          />
          <BillingContactCard org={ctx.organization.id} editable={canWrite(ctx, "settings.manage")} />
        </div>
      </div>
    </OptimusCreateFrame>
  );
}
