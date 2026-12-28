import "server-only";
import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { Figures, Meter } from "@/components/ui/figures";
import { createClient } from "@/lib/supabase/server";
import { formatMonthlyForecastAmount } from "./monthly-target-forecast-model";
import { MonthlySalesTargetForm } from "./monthly-sales-target-form";
import { fiscalSalesTargetsModel, formatFiscalAchievement } from "./fiscal-sales-target-model";

export async function FiscalSalesTargetPanel({ orgId, locale }: { orgId: string; locale: string }) {
  const [db, t] = await Promise.all([createClient(), getTranslations("fiscalSalesTargets")]);
  const reply = await db.rpc("workspace_fiscal_sales_targets", { p_org: orgId });
  if (reply.error?.code === "42501") return null;
  const result = fiscalSalesTargetsModel.safeParse(reply.data);
  if (reply.error || !result.success)
    return (
      <Card>
        <CardHeader title={t("title")} />
        <ErrorState title={t("unavailable")} />
      </Card>
    );
  const date = new Intl.DateTimeFormat(locale === "ar" ? "ar-AE" : "en-AE", { dateStyle: "medium", timeZone: "UTC" });
  const asDate = (s: string) => new Date(s + "T00:00:00Z");
  return (
    <Card className="min-w-0">
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="grid gap-3 xl:grid-cols-2">
        {result.data.periods.map((p) => {
          const money = (v: string | null) => (
            <bdi>{v === null ? t("notSet") : formatMonthlyForecastAmount(v, p.currency, locale)}</bdi>
          );
          const last = asDate(p.period_end);
          last.setUTCDate(last.getUTCDate() - 1);
          const periodText = t("dates", {
            from: date.format(asDate(p.period_start)),
            to: date.format(last),
            zone: p.timezone,
            currency: p.currency,
          });
          return (
            <section key={p.kind} className="min-w-0 rounded-xl border border-border p-4">
              <h3 className="font-medium">
                {p.kind === "quarter" ? t("quarter", { number: p.quarter_no! }) : t("year")}
              </h3>
              <p className="mb-3 text-xs text-muted">{periodText}</p>
              <Figures
                items={[
                  { label: t("target"), value: money(p.target) },
                  { label: t("achieved"), value: money(p.achieved) },
                  { label: t("remaining"), value: p.remaining === null ? t("notSet") : money(p.remaining) },
                  {
                    label: t("percentage"),
                    value: p.percentage === null ? "-" : <bdi>{formatFiscalAchievement(p.percentage, locale)}</bdi>,
                  },
                ]}
              />
              {p.percentage !== null ? (
                <Meter className="mt-3" label={t("percentage")} percent={Number(p.percentage)} />
              ) : null}
              {result.data.can_set ? (
                <MonthlySalesTargetForm
                  key={[
                    p.kind,
                    p.period_start,
                    p.period_end,
                    p.fiscal_start_month,
                    p.currency,
                    p.timezone,
                    p.target,
                  ].join(":")}
                  org={orgId}
                  month={p.period_start}
                  currency={p.currency}
                  current={p.target}
                  locale={locale}
                  fiscal={{
                    kind: p.kind,
                    period_end: p.period_end,
                    fiscal_start_month: p.fiscal_start_month,
                    timezone: p.timezone,
                    expected: p.target,
                  }}
                />
              ) : null}
            </section>
          );
        })}
      </CardBody>
    </Card>
  );
}
