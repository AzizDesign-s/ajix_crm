import "server-only";

import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PanelTitle } from "./workspace-panel-parts";
import { buttonClass } from "@/components/ui/button";
import { DescriptionList } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import {
  canShowMonthlyTargetForecast,
  formatMonthlyForecastAmount,
  monthlyTargetForecastModel,
} from "@/features/reports/monthly-target-forecast-model";

export async function WorkspaceDashboardMonthlyTarget({ ctx, locale }: { ctx: WorkspaceContext; locale: string }) {
  if (!canShowMonthlyTargetForecast(ctx, "organization")) return null;
  const [db, t, forecast] = await Promise.all([
    createClient(),
    getTranslations("workspaceDashboardMonthlyTarget"),
    getTranslations("monthlyTargetForecast"),
  ]);
  const { data, error } = await db.rpc("workspace_monthly_target_forecast", { p_org: ctx.organization.id });
  if (error?.code === "42501") return null;
  const parsed = monthlyTargetForecastModel.safeParse(data);
  const model = parsed.success ? parsed.data : null;
  return (
    <Card>
      <CardHeader title={<PanelTitle>{t("title")}</PanelTitle>} description={t("scope")} />
      <CardBody className="space-y-3">
        {error || !model ? (
          <p role="status" className="text-sm text-muted">
            {forecast("unavailable")}
          </p>
        ) : (
          <>
            <p className="text-xs text-muted">
              <bdi>
                {model.month.slice(0, 7)} · {model.timezone} · {model.currency}
              </bdi>
            </p>
            <DescriptionList
              items={[
                {
                  label: forecast("target"),
                  value:
                    model.target === null ? (
                      forecast("notSet")
                    ) : (
                      <bdi>{formatMonthlyForecastAmount(model.target, model.currency, locale)}</bdi>
                    ),
                },
                {
                  label: forecast("booked"),
                  value: <bdi>{formatMonthlyForecastAmount(model.booked, model.currency, locale)}</bdi>,
                },
              ]}
            />
            <Link className={buttonClass("outline", "sm")} href="/app/reports?report=sales_performance">
              {t("report")}
            </Link>
          </>
        )}
      </CardBody>
    </Card>
  );
}
