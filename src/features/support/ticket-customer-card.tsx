import "server-only";
import { Building2, CreditCard, Mail, Phone, ReceiptText } from "lucide-react";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import {
  customerState,
  customerStateLabel,
  subscriptionKeyDate,
  type CustomerState,
} from "@/features/platform/customer-state";
import { latestOrganizationSubscription } from "@/features/platform/organization-admin-model";
import { Link } from "@/i18n/navigation";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";

type Subscription = {
  id: string;
  created_at: string;
  status: string;
  current_period_end: string | null;
  trial_ends_at: string | null;
  grace_ends_at: string | null;
  suspended_at: string | null;
  cancelled_at: string | null;
  package_versions: { packages: { name: string } | null } | null;
};

/** Who is asking: the customer, their plan and what they owe, each one click away from the full page. */
export async function TicketCustomerCard({
  organization,
  access,
  locale,
}: {
  organization: string;
  access: Parameters<typeof canPlatform>[0];
  locale: string;
}) {
  if (!canPlatform(access, "organizations.read")) return null;
  const ar = locale === "ar";
  const db = await createClient();
  const canPlan = canPlatform(access, "subscriptions.read");
  const canBill = canPlatform(access, "billing.read");
  const [org, plans, invoices] = await Promise.all([
    db
      .from("organizations")
      .select("id,name,status,contact_name,contact_email,contact_phone")
      .eq("id", organization)
      .maybeSingle(),
    canPlan
      ? db
          .from("subscriptions")
          .select(
            "id,created_at,status,current_period_end,trial_ends_at,grace_ends_at,suspended_at,cancelled_at,package_versions(packages!package_versions_package_id_fkey(name))",
          )
          .eq("organization_id", organization)
      : null,
    canBill
      ? db
          .from("billing_invoices")
          .select("balance_due,currency", { count: "exact" })
          .eq("organization_id", organization)
          .in("status", ["issued", "partially_paid", "overdue"])
          .gt("balance_due", 0)
          .limit(100)
      : null,
  ]);
  if (org.error || !org.data) return null;
  const plan = latestOrganizationSubscription((plans?.data ?? []) as unknown as Subscription[]);
  const state: CustomerState =
    (org.data.status === "active" && plan ? customerState(plan.status) : customerState(org.data.status)) ?? "active";
  const date = plan ? subscriptionKeyDate(plan, locale) : null;
  const owed = new Map<string, number>();
  for (const row of invoices?.data ?? [])
    owed.set(row.currency, (owed.get(row.currency) ?? 0) + Number(row.balance_due));
  const base = "/admin/organizations/" + organization;
  const link = buttonClass("outline", "sm");
  return (
    <section
      aria-label={ar ? "العميل" : "Customer"}
      className="mb-4 grid gap-4 rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5 lg:grid-cols-[1fr_auto] lg:items-center"
    >
      <div className="grid min-w-0 gap-4 sm:grid-cols-3">
        <div className="min-w-0 space-y-1">
          <p className="flex flex-wrap items-center gap-2">
            <Link href={base} className="font-semibold break-words hover:underline">
              <bdi>{org.data.name}</bdi>
            </Link>
            <StatusBadge status={state} label={customerStateLabel(state, locale)} />
          </p>
          {org.data.contact_name ? <p className="text-13 text-muted">{org.data.contact_name}</p> : null}
          {org.data.contact_email ? (
            <a
              href={"mailto:" + org.data.contact_email}
              className="flex items-center gap-1.5 text-13 break-all text-primary hover:underline"
            >
              <Mail aria-hidden className="size-3.5 shrink-0" />
              <bdi>{org.data.contact_email}</bdi>
            </a>
          ) : null}
          {org.data.contact_phone ? (
            <a
              href={"tel:" + org.data.contact_phone.replace(/[^+\d]/g, "")}
              className="flex items-center gap-1.5 text-13 text-primary hover:underline"
            >
              <Phone aria-hidden className="size-3.5 shrink-0" />
              <bdi dir="ltr">{org.data.contact_phone}</bdi>
            </a>
          ) : null}
        </div>
        {canPlan ? (
          <div className="min-w-0 text-sm">
            <p className="text-xs text-muted">{ar ? "الاشتراك" : "Subscription"}</p>
            <p className="mt-1 font-medium">
              {plan?.package_versions?.packages?.name ?? (ar ? "لا يوجد اشتراك" : "No subscription")}
            </p>
            {date ? (
              <p className={date.ended ? "text-13 text-danger" : "text-13 text-muted"}>
                {date.label} {date.value}
              </p>
            ) : null}
          </div>
        ) : null}
        {canBill && invoices && !invoices.error ? (
          <div className="min-w-0 text-sm">
            <p className="text-xs text-muted">{ar ? "المبلغ غير المدفوع" : "Unpaid amount"}</p>
            {owed.size ? (
              [...owed].map(([currency, amount]) => (
                <p key={currency} className="mt-1 font-medium text-danger">
                  {formatCurrency(amount, currency, locale)}
                </p>
              ))
            ) : (
              <p className="mt-1 font-medium">{ar ? "لا شيء مستحق" : "Nothing due"}</p>
            )}
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={base} className={link}>
          <Building2 aria-hidden />
          {ar ? "صفحة العميل" : "Customer page"}
        </Link>
        {canPlan && plan ? (
          <Link href={"/admin/subscriptions/" + plan.id} className={link}>
            <CreditCard aria-hidden />
            {ar ? "الاشتراك" : "Subscription"}
          </Link>
        ) : null}
        {canBill ? (
          <Link href={base + "?tab=billing"} className={link}>
            <ReceiptText aria-hidden />
            {ar ? "الفواتير" : "Invoices"}
          </Link>
        ) : null}
      </div>
    </section>
  );
}
