import { Activity, Banknote, CalendarClock, Hourglass } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { StatCard } from "@/components/ui/card";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/page-header";
import { ErrorState } from "@/components/ui/feedback";
import { OptimusTable } from "@/components/platform/optimus-table";
import { organizationOptimusCopy } from "@/features/platform/organization-optimus-copy";
import { reasonKey, successSignals } from "@/features/platform/customer-success-signals";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber } from "@/lib/utils";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: (await params).locale === "ar" ? "صحة العملاء ونجاحهم" : "Customer Health & Success" };
}

export default async function CustomerSuccessPage({ params }: { params: Promise<{ locale: string }> }) {
  await requirePlatform("analytics.read");
  await requirePlatform("organizations.read");
  await requirePlatform("subscriptions.read");
  await requirePlatform("billing.read");
  const { locale } = await params;
  const ar = locale === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const status = await getTranslations("admin");
  const client = await createClient();
  const { data, error } = await client.rpc("platform_analytics", { p_months: 3 });
  const report = successSignals.safeParse(data);
  const c = organizationOptimusCopy(locale);
  const labels = {
    columns: c.customize,
    reset: c.reset,
    empty: t("No measured results in this view.", "لا توجد نتائج مقاسة في هذا العرض."),
  };
  const workspace = { key: "workspace", label: t("Workspace", "مساحة العمل"), required: true };
  const reasons = {
    grace: t("In grace period", "في فترة السماح"),
    trial: t("Trial ends within 5 days", "تنتهي التجربة خلال 5 أيام"),
    overdue: t("Overdue invoice", "فاتورة متأخرة"),
    low: t("No activity records created in 14 days", "لم تُنشأ سجلات نشاط خلال 14 يوماً"),
    unknown: t("Unclassified signal", "إشارة غير مصنفة"),
  };
  const link = (row: { id: string; name: string }) => (
    <Link className="font-medium hover:underline" href={"/admin/organizations/" + row.id}>
      {row.name}
    </Link>
  );
  const busiest = Math.max(1, ...(report.success ? report.data.engagement.map((row) => row.records_30d) : []));
  return (
    <div className="space-y-6">
      <PageHeader
        title={t("Customer Health & Success", "صحة العملاء ونجاحهم")}
        description={t(
          "Measured follow-up signals. No health score or predictions. Workspaces outside these lists are not assessed here.",
          "إشارات مقاسة للمتابعة، دون تقييم أو تنبؤ. لا تُقيّم مساحات العمل خارج هذه القوائم هنا.",
        )}
      />
      {error || !report.success ? (
        <ErrorState title={t("Could not load customer signals", "تعذر تحميل إشارات العملاء")} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {(
              [
                ["overdue", <Banknote key="i" />, "money"],
                ["grace", <CalendarClock key="i" />, "time"],
                ["trial", <Hourglass key="i" />, "people"],
                ["low", <Activity key="i" />, "documents"],
              ] as const
            ).map(([key, icon, color]) => (
              <StatCard
                key={key}
                label={reasons[key]}
                value={formatNumber(
                  report.data.churn_risk.filter((row) => reasonKey(row.indicator) === key).length,
                  locale,
                )}
                hint={t("in the list below", "في القائمة أدناه")}
                icon={icon}
                color={color}
              />
            ))}
          </div>
          <section className="space-y-2">
            <h2 className="text-lg font-semibold">{t("Follow-up signals", "إشارات المتابعة")}</h2>
            <p className="text-sm text-muted">
              {t(
                "Up to 25 matching subscriptions. One reported reason per subscription; this is not a complete risk assessment.",
                "حتى 25 اشتراكاً مطابقاً. يظهر سبب واحد لكل اشتراك، وليس هذا تقييماً شاملاً للمخاطر.",
              )}
            </p>
            <OptimusTable
              id="customer-success-follow-up"
              labels={labels}
              columns={[
                workspace,
                { key: "status", label: t("Subscription status", "حالة الاشتراك") },
                { key: "end", label: t("Current period ends", "نهاية الفترة الحالية") },
                { key: "reason", label: t("Observed reason", "السبب المرصود") },
              ]}
              rows={report.data.churn_risk.map((row, index) => ({
                key: row.id + "-" + index,
                cells: {
                  workspace: link(row),
                  status: status("subStatus." + row.status),
                  end: row.current_period_end
                    ? formatDate(row.current_period_end, locale)
                    : t("Not recorded", "غير مسجل"),
                  reason: (
                    <Badge tone={reasonKey(row.indicator) === "overdue" ? "red" : "amber"}>
                      {reasons[reasonKey(row.indicator)]}
                    </Badge>
                  ),
                },
              }))}
            />
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-semibold">{t("Recorded engagement", "التفاعل المسجل")}</h2>
            <p className="text-sm text-muted">
              {t(
                "Top 15 active workspaces by leads, deals and activity records created in the last 30 days. Active memberships are not a measure of sign-ins.",
                "أعلى 15 مساحة عمل نشطة حسب سجلات العملاء المحتملين والصفقات والأنشطة المنشأة في آخر 30 يوماً. العضويات النشطة لا تقيس تسجيل الدخول.",
              )}
            </p>
            <OptimusTable
              id="customer-success-engagement"
              labels={labels}
              columns={[
                workspace,
                { key: "members", label: t("Active memberships", "العضويات النشطة") },
                { key: "records", label: t("Records created in 30 days", "السجلات المنشأة خلال 30 يوماً") },
              ]}
              rows={report.data.engagement.map((row) => ({
                key: row.id,
                cells: {
                  workspace: link(row),
                  members: formatNumber(row.active_users, locale),
                  records: (
                    <div className="flex min-w-40 items-center gap-3">
                      <span className="w-10 shrink-0 text-end tabular-nums">
                        {formatNumber(row.records_30d, locale)}
                      </span>
                      <span aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-surface-sunken">
                        <span
                          className="block h-full rounded-full bg-action"
                          style={{ width: (row.records_30d / busiest) * 100 + "%" }}
                        />
                      </span>
                    </div>
                  ),
                },
              }))}
            />
          </section>
        </>
      )}
    </div>
  );
}
