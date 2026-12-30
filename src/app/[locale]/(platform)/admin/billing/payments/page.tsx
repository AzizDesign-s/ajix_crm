import { PageHeader } from "@/components/ui/page-header";
import { AdminListPagination, AdminListToolbar, AdminRowAction } from "@/components/platform/admin-list-controls";
import { OptimusTable } from "@/components/platform/optimus-table";
import { buttonClass } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/feedback";
import { commercialTableLabels } from "@/features/platform/optimus-commercial-ui";
import { commercialCopy } from "@/features/platform/commercial-copy";
import { operationsCopy } from "@/features/platform/operations-copy";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { buildQueryString, escapeSearch, parseListParams, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";
import { redirect } from "next/navigation";

const methods = ["bank_transfer", "card", "cash", "cheque", "other"] as const;
const path = "/admin/billing/payments";
type Payment = {
  id: string;
  invoice_id: string;
  amount: number;
  method: (typeof methods)[number];
  paid_on: string;
  billing_invoices: { invoice_number: string; currency: string } | null;
};

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: (await params).locale === "ar" ? "المدفوعات" : "Payments" };
}

export default async function PaymentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  await requirePlatform("billing.read");
  const c = commercialCopy(locale);
  const paymentLabels = operationsCopy(locale);
  const copy =
    locale === "ar"
      ? {
          title: "سجل الدفعات",
          intro: "الدفعات المسجلة على الفواتير. لا يمثل هذا السجل تسوية مصرفية.",
          invoice: "الفاتورة",
          paidOn: "تاريخ الدفع",
          method: "طريقة الدفع",
          amount: "المبلغ",
          empty: "لا توجد دفعات مطابقة.",
          back: "الفواتير",
        }
      : {
          title: "Payment register",
          intro: "Payments recorded against invoices. This does not verify bank settlement.",
          invoice: "Invoice",
          paidOn: "Payment date",
          method: "Payment method",
          amount: "Amount",
          empty: "No matching payments.",
          back: "Invoices",
        };
  const raw = await searchParams;
  const list = parseListParams(raw, { sortable: ["paid_on"], defaultSort: "paid_on", filters: ["method"] });
  const method = methods.find((m) => m === list.filters.method);
  const db = await createClient();
  const invoice = list.q
    ? "billing_invoices!inner(invoice_number,currency)"
    : "billing_invoices(invoice_number,currency)";
  let query = db
    .from("billing_payments")
    .select("id,invoice_id,amount,method,paid_on," + invoice, { count: "exact" })
    .order("paid_on", { ascending: false })
    .order("id")
    .range(list.from, list.to);
  if (method) query = query.eq("method", method);
  if (list.q) query = query.ilike("billing_invoices.invoice_number", "%" + escapeSearch(list.q) + "%");
  const { data, count, error } = await query;
  if (list.page > 1 && (error?.code === "PGRST103" || (!error && !data?.length))) {
    redirect("/" + locale + path + buildQueryString(raw, { page: null }));
  }
  const rows = (data ?? []) as unknown as Payment[];
  return (
    <>
      <PageHeader
        title={copy.title}
        description={copy.intro}
        actions={
          <>
            <Link href="/admin/billing/payments/reconcile" className={buttonClass("outline")}>
              {locale === "ar" ? "معاينة المطابقة" : "Reconciliation preview"}
            </Link>
            <Link href="/admin/billing" className={buttonClass("outline")}>
              {copy.back}
            </Link>
          </>
        }
      />
      {error ? (
        <ErrorState
          title={c.loadFailed}
          body={c.loadHelp}
          action={
            <Link href={path + buildQueryString(raw, {})} className={buttonClass("outline")}>
              {c.retry}
            </Link>
          }
        />
      ) : (
        <OptimusTable
          id="billing-payments"
          labels={commercialTableLabels(locale, copy.empty)}
          columns={[
            { key: "invoice", label: copy.invoice, required: true },
            { key: "paidOn", label: copy.paidOn },
            { key: "method", label: copy.method },
            { key: "amount", label: copy.amount },
            { key: "action", label: c.actions, required: true },
          ]}
          toolbar={
            <AdminListToolbar
              searchPlaceholder={copy.invoice}
              filters={[
                {
                  key: "method",
                  label: copy.method,
                  options: methods.map((value) => ({ value, label: paymentLabels[value] })),
                },
              ]}
            />
          }
          rows={rows.map((p) => ({
            key: p.id,
            cells: {
              invoice: p.billing_invoices?.invoice_number ?? "—",
              paidOn: <time dateTime={p.paid_on}>{formatDate(p.paid_on, locale)}</time>,
              method: paymentLabels[p.method] ?? p.method,
              amount: p.billing_invoices?.currency
                ? formatCurrency(p.amount, p.billing_invoices.currency, locale)
                : "—",
              action: p.billing_invoices ? (
                <AdminRowAction href={"/admin/billing/" + p.invoice_id} label={copy.invoice} kind="view" />
              ) : (
                "—"
              ),
            },
          }))}
          footer={<AdminListPagination page={list.page} pageSize={list.pageSize} total={count ?? 0} />}
        />
      )}
    </>
  );
}
