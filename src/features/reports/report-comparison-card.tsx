import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { compareReportRows } from "./workspace-report-comparison-model";

export async function ReportComparisonCard({
  comparison,
  measure,
  dates,
  show,
  locale,
}: {
  comparison: ReturnType<typeof compareReportRows> | null;
  measure: string;
  dates: string;
  show: (value: number) => string;
  locale: string;
}) {
  const t = await getTranslations("reportExtras");
  return (
    <Card>
      <CardHeader title={t("comparison")} description={t("comparisonDates", { dates })} />
      <CardBody>
        {comparison ? (
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted">{t("thisPeriod", { measure })}</dt>
              <dd className="tabular text-lg font-semibold">{show(comparison.current)}</dd>
            </div>
            <div>
              <dt className="text-muted">{t("previousPeriod", { measure })}</dt>
              <dd className="tabular text-lg font-semibold">{show(comparison.previous)}</dd>
            </div>
            <div>
              <dt className="text-muted">{t("change")}</dt>
              <dd className="tabular text-lg font-semibold">
                {comparison.relative === null
                  ? t("noBaseline")
                  : new Intl.NumberFormat(locale, {
                      style: "percent",
                      maximumFractionDigits: 1,
                      signDisplay: "exceptZero",
                    }).format(comparison.relative)}
              </dd>
            </div>
          </dl>
        ) : (
          <p role="status" className="text-sm text-muted">
            {t("comparisonUnavailable")}
          </p>
        )}
      </CardBody>
    </Card>
  );
}
