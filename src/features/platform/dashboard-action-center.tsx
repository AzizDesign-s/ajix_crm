import { Card, CardHeader } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { formatCurrency, formatNumber } from "@/lib/utils";
import { dashboardActions } from "./dashboard-action-model";

const en = {
  title: "Action center",
  description: "Queues to review. These figures are independent of the dashboard date filter.",
  unknown: "Unavailable",
  subscriptionList: "Open subscriptions",
  invoiceStatus: "Overdue status",
  open: "Open",
  inProgress: "In progress",
  failed: "Failed",
  dead: "Dead",
  renewals: ["Upcoming renewals", "Listed in the next 30 days, up to 10."],
  overdue: [
    "Past-due balance (AED)",
    "Includes unpaid balances past their due date. The link shows invoices already marked overdue.",
  ],
  support: ["Support tickets", "Open and in-progress tickets."],
  jobs: ["Failed jobs", "Failed jobs and jobs that have exhausted their retries."],
} as const;
const ar: { [K in keyof typeof en]: (typeof en)[K] extends string ? string : readonly [string, string] } = {
  title: "مركز الإجراءات",
  description: "قوائم للمراجعة. هذه الأرقام لا تتأثر بفلتر التاريخ في لوحة التحكم.",
  unknown: "غير متاح",
  subscriptionList: "فتح الاشتراكات",
  invoiceStatus: "حالة متأخرة",
  open: "مفتوحة",
  inProgress: "قيد المعالجة",
  failed: "فاشلة",
  dead: "توقفت",
  renewals: ["التجديدات القادمة", "خلال 30 يومًا، بحد أقصى 10."],
  overdue: [
    "الرصيد المتأخر (درهم)",
    "يشمل الأرصدة غير المدفوعة بعد تاريخ الاستحقاق. يعرض الرابط الفواتير المصنفة متأخرة بالفعل.",
  ],
  support: ["تذاكر الدعم", "التذاكر المفتوحة وقيد المعالجة."],
  jobs: ["المهام الفاشلة", "المهام الفاشلة والمهام التي استنفدت محاولات إعادة التشغيل."],
};

export function DashboardActionCenter({
  access,
  data,
  locale,
}: {
  access: Parameters<typeof dashboardActions>[0];
  data: Parameters<typeof dashboardActions>[1];
  locale: string;
}) {
  const actions = dashboardActions(access, data);
  const copy = locale === "ar" ? ar : en;
  if (!actions.length) return null;
  return (
    <section aria-label={String(copy.title)} className="mb-4">
      <Card>
        <CardHeader title={copy.title} description={copy.description} />
        <ul className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-4">
          {actions.map((a) => {
            const [title, hint] = copy[a.key as "renewals" | "overdue" | "support" | "jobs"];
            return (
              <li key={a.key} className="bg-card flex min-h-32 flex-col rounded-xl border border-border p-4">
                <h3 className="text-sm font-semibold">{title}</h3>
                <p className="tabular mt-1 text-lg font-semibold">
                  {a.value === null
                    ? copy.unknown
                    : a.key === "overdue"
                      ? formatCurrency(a.value, "AED", locale)
                      : formatNumber(a.value, locale)}
                </p>
                <p className="mb-3 text-xs text-muted">{hint}</p>
                <div className="mt-auto flex flex-wrap gap-x-3 gap-y-1">
                  {a.destinations.map(({ key, href }) => (
                    <Link
                      key={href}
                      href={href}
                      className="text-xs font-medium text-primary underline underline-offset-2"
                    >
                      {copy[key as "subscriptionList" | "invoiceStatus" | "open" | "inProgress" | "failed" | "dead"]}
                    </Link>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}
