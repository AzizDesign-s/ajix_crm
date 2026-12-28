import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Figures } from "@/components/ui/figures";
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
          <Figures
            items={[
              { label: t("thisPeriod", { measure }), value: show(comparison.current) },
              { label: t("previousPeriod", { measure }), value: show(comparison.previous) },
              {
                label: t("change"),
                value:
                  comparison.relative === null
                    ? t("noBaseline")
                    : new Intl.NumberFormat(locale, {
                        style: "percent",
                        maximumFractionDigits: 1,
                        signDisplay: "exceptZero",
                      }).format(comparison.relative),
              },
            ]}
          />
        ) : (
          <p role="status" className="text-sm text-muted">
            {t("comparisonUnavailable")}
          </p>
        )}
      </CardBody>
    </Card>
  );
}
