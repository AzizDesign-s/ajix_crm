import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { formatDateTime, formatNumber } from "@/lib/utils";
import {
  dashboardComparisonRows,
  previousDashboardPeriod,
  type DashboardComparisonKey,
} from "./workspace-dashboard-comparison-model";
export async function WorkspaceDashboardComparison({
  locale,
  timezone,
  current,
  previous,
  from,
  to,
  allowed,
  failed,
  range,
}: {
  locale: string;
  timezone: string;
  current: unknown;
  previous: unknown;
  from: Date;
  to: Date;
  allowed: DashboardComparisonKey[];
  failed: boolean;
  range: number;
}) {
  const t = await getTranslations("workspaceDashboardComparison");
  const prior = previousDashboardPeriod(from, to);
  const rows = failed ? [] : dashboardComparisonRows(current, previous, allowed);
  return (
    <Card className="mt-4">
      <CardHeader
        title={t("title")}
        actions={
          <Link href={"/app?range=" + range} className={buttonClass("ghost", "sm")}>
            {t("hide")}
          </Link>
        }
      />
      <CardBody className="space-y-3">
        {prior ? (
          <div className="grid gap-1 text-xs text-muted">
            <p>
              {t("currentPeriod")}: {formatDateTime(from, locale, timezone)} – {formatDateTime(to, locale, timezone)}
            </p>
            <p>
              {t("previousPeriod")}: {formatDateTime(prior.from, locale, timezone)} –{" "}
              {formatDateTime(prior.to, locale, timezone)}
            </p>
          </div>
        ) : null}
        <p className="text-xs text-muted">{t("description")}</p>
        {rows.length ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {rows.map((row) => (
              <div className="rounded-md border border-border p-3" key={row.key}>
                <p className="text-xs font-medium">{t(row.key)}</p>
                <p className="tabular mt-1 text-xl font-semibold">{formatNumber(row.current, locale)}</p>
                <p className="text-xs text-muted">
                  {t("previous")}: {formatNumber(row.previous, locale)}
                </p>
                <p className="mt-1 text-xs">
                  {t("difference")}: <bdi>{(row.delta > 0 ? "+" : "") + formatNumber(row.delta, locale)}</bdi>
                </p>
                <p className="mt-1 text-xs break-words text-muted">
                  {t("relativeDifference")}:{" "}
                  {row.relativeChange === null ? (
                    t("noBaseline")
                  ) : (
                    <bdi>
                      {new Intl.NumberFormat(locale, {
                        style: "percent",
                        maximumFractionDigits: 1,
                        signDisplay: "exceptZero",
                      }).format(row.relativeChange)}
                    </bdi>
                  )}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">{t("unavailable")}</p>
        )}
      </CardBody>
    </Card>
  );
}
