import { Building2, DollarSign } from "lucide-react";
import { OptimusMetricTile } from "./optimus-dashboard-ui";
import skin from "./optimus-dashboard.module.css";
import { latestCompletedMonthComparison } from "./analytics-month-comparison";
import { reportMonthLabel } from "./reporting";
import { formatCurrency, formatNumber } from "@/lib/utils";

export function AnalyticsMonthComparison({
  rows,
  currency,
  locale,
}: {
  rows: Parameters<typeof latestCompletedMonthComparison>[0];
  currency: string;
  locale: string;
}) {
  const ar = locale === "ar";
  const title = ar ? "مقارنة آخر شهرين مكتملين" : "Last two completed months";
  const change = latestCompletedMonthComparison(rows);
  const format = (n: number) => formatNumber(n, locale);
  const money = (n: number) => formatCurrency(n, currency, locale);
  return (
    <section className={skin.group} aria-label={title}>
      <div className={skin.sectionLabel}>
        <h2>{title}</h2>
      </div>
      {!change ? (
        <p className="text-sm text-muted">
          {ar
            ? "لا تتوفر بيانات شهرين مكتملين ومتتاليين ضمن الفترة المحددة."
            : "The selected range does not contain two consecutive completed months."}
        </p>
      ) : (
        <>
          <p className="text-sm text-muted">
            {reportMonthLabel(change.latest.month, locale)} / {reportMonthLabel(change.previous.month, locale)}.{" "}
            {ar
              ? "الأرقام المالية بحسب العملة المحددة فقط. لا تُصفّى المؤسسات حسب العملة."
              : "Collections use the selected currency only. Organization counts are platform-wide."}
          </p>
          <div className={skin.metrics}>
            <OptimusMetricTile
              label={ar ? "تغيّر التحصيل" : "Change in collections"}
              value={money(change.latest.collected - change.previous.collected)}
              icon={<DollarSign />}
            />
            <OptimusMetricTile
              label={ar ? "تغيّر عدد المؤسسات الجديدة" : "Change in new organizations"}
              value={format(change.latest.new_organizations - change.previous.new_organizations)}
              icon={<Building2 />}
              tone="blue"
            />
          </div>
          <p className="text-xs text-muted">
            {ar ? "الأحدث مقابل السابق:" : "Latest vs. previous:"} {money(change.latest.collected)} /{" "}
            {money(change.previous.collected)} · {format(change.latest.new_organizations)} /{" "}
            {format(change.previous.new_organizations)}
          </p>
        </>
      )}
    </section>
  );
}
