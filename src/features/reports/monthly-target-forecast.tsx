import "server-only";
import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { DescriptionList } from "@/components/ui/page-header";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

import {
  canShowMonthlyTargetForecast,
  formatMonthlyForecastAmount,
  monthlyTargetForecastModel,
  type ForecastScope,
  type MonthlyTargetForecastValues,
} from "./monthly-target-forecast-model";

export async function MonthlyTargetForecast({
  ctx,
  locale,
  scope = "organization",
}: {
  ctx: WorkspaceContext;
  locale: string;
  scope?: ForecastScope;
}) {
  if (!canShowMonthlyTargetForecast(ctx, scope)) return null;
  const [db, t] = await Promise.all([createClient(), getTranslations("monthlyTargetForecast")]);
  const { data, error } = await db.rpc(
    scope === "personal" ? "workspace_personal_target_forecast" : "workspace_monthly_target_forecast",
    { p_org: ctx.organization.id },
  );
  const title = t(scope === "personal" ? "personalTitle" : "title");
  if (error?.code === "42501") return null;
  const parsed = monthlyTargetForecastModel.safeParse(data);
  if (error || !parsed.success)
    return (
      <Card>
        <CardHeader title={title} />
        <CardBody>
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        </CardBody>
      </Card>
    );
  const v = parsed.data;
  const month = new Intl.DateTimeFormat(locale === "ar" ? "ar-AE" : "en-AE", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(v.month + "T00:00:00Z"));
  return (
    <Card>
      <CardHeader
        title={title}
        description={t(scope === "personal" ? "personalScope" : "scope", {
          month,
          zone: v.timezone,
          currency: v.currency,
        })}
      />
      <CardBody className="space-y-3">
        <MonthlyForecastMetrics v={v} locale={locale} />
        <MonthlyForecastExplanation />
      </CardBody>
    </Card>
  );
}

export async function MonthlyForecastMetrics({
  v,
  locale,
  showBase = true,
}: {
  v: MonthlyTargetForecastValues;
  locale: string;
  showBase?: boolean;
}) {
  const t = await getTranslations("monthlyTargetForecast");
  const money = (value: string) => <bdi>{formatMonthlyForecastAmount(value, v.currency, locale)}</bdi>;
  return (
    <DescriptionList
      items={[
        ...(showBase
          ? [
              { label: t("target"), value: v.target === null ? t("notSet") : money(v.target) },
              { label: t("booked"), value: money(v.booked) },
            ]
          : []),
        { label: t("weighted", { count: v.open_count }), value: money(v.weighted) },
        { label: t("projected"), value: money(v.projected) },
        ...(v.variance === null
          ? []
          : [
              {
                label: t(v.variance.startsWith("-") ? "below" : /[1-9]/.test(v.variance) ? "above" : "at"),
                value: money(v.variance.replace(/^-/, "")),
              },
            ]),
      ]}
    />
  );
}
export async function MonthlyForecastExplanation() {
  const t = await getTranslations("monthlyTargetForecast");
  return (
    <>
      <p className="text-xs text-muted">{t("formula")}</p>
      <p className="text-xs text-muted">{t("disclaimer")}</p>
    </>
  );
}
