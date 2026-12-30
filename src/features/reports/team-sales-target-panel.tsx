import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { Figures, Meter } from "@/components/ui/figures";
import type { SalesTargetUnit } from "./sales-target-unit";
import { TeamSalesTargetForm } from "./team-sales-target-form";
import { MonthlyForecastMetrics, MonthlyForecastExplanation } from "./monthly-target-forecast";
import { formatMonthlyForecastAmount, monthlyTargetForecastModel } from "./monthly-target-forecast-model";

const amount = z.string().regex(/^\d+(\.\d+)?$/);
const model = z.object({
  month: z.iso.date(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  timezone: z.string(),
  can_set: z.boolean(),
  more: z.boolean(),
  rows: z
    .array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        target: amount.nullable(),
        won: amount.nullable(),
        forecast: monthlyTargetForecastModel.nullable().optional(),
        percentage: amount.nullable(),
      }),
    )
    .max(50),
});
export async function readTeamSalesTargets(org: string, kind: SalesTargetUnit) {
  const reply = await (await createClient()).rpc(`workspace_${kind}_sales_targets`, { p_org: org });
  if (reply.error?.code === "42501") return { status: "forbidden" } as const;
  const result = model.safeParse(reply.data);
  return reply.error || !result.success
    ? ({ status: "unavailable" } as const)
    : ({ status: "ok", data: result.data } as const);
}
export async function TeamSalesTargetPanel({
  org,
  locale,
  kind = "team",
  preloaded,
  filterId,
  readOnly = false,
}: {
  org: string;
  locale: string;
  kind?: SalesTargetUnit;
  preloaded?: Awaited<ReturnType<typeof readTeamSalesTargets>>;
  filterId?: string;
  readOnly?: boolean;
}) {
  const t = await getTranslations(`${kind}SalesTargets`);
  const result = preloaded ?? (await readTeamSalesTargets(org, kind));
  if (result.status === "forbidden") return null;
  if (result.status === "unavailable")
    return (
      <Card>
        <ErrorState title={t("unavailable")} />
      </Card>
    );
  const { month, currency, timezone, can_set, more } = result.data;
  const rows = filterId ? result.data.rows.filter((row) => row.id === filterId) : result.data.rows;
  if (filterId && !rows.length) return null;
  const forecast = await getTranslations("monthlyTargetForecast");
  const money = (value: string) => <bdi>{formatMonthlyForecastAmount(value, currency, locale)}</bdi>;
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description", { month: month.slice(0, 7), currency, timezone })} />
      <CardBody className="@container">
        <p className="mb-3 text-sm text-muted">{t("calculation")}</p>
        <ul className="grid gap-3 @3xl:grid-cols-2">
          {rows.map((row) => (
            <li key={row.id} className="min-w-0 space-y-2 rounded-xl border border-border p-4">
              <h3 className="font-semibold break-words">
                <bdi>{row.name}</bdi>
              </h3>
              <Figures
                items={[
                  { label: t("target"), value: row.target ? money(row.target) : t("unset") },
                  { label: t("won"), value: row.won === null ? "—" : money(row.won) },
                  {
                    label: t("achievement"),
                    value: row.percentage === null ? "—" : formatNumber(Number(row.percentage), locale) + "%",
                  },
                ]}
              />
              {row.percentage !== null ? (
                <Meter label={`${row.name} · ${t("achievement")}`} percent={Number(row.percentage)} />
              ) : null}
              {row.won === null ? (
                <p role="status" className="text-xs text-muted">
                  {forecast(`${kind}CoverageUnavailable`)}
                </p>
              ) : row.forecast ? (
                <MonthlyForecastMetrics v={row.forecast} locale={locale} showBase={false} />
              ) : (
                <p className="text-xs text-muted">{forecast(`${kind}Unavailable`)}</p>
              )}
              {can_set && !readOnly ? (
                <TeamSalesTargetForm team={row.id} kind={kind} month={month} currency={currency} current={row.target} />
              ) : null}
            </li>
          ))}
        </ul>
        {rows.some((row) => row.forecast) ? (
          <div className="mt-4 space-y-2">
            <MonthlyForecastExplanation />
          </div>
        ) : null}
        {more ? <p className="text-xs text-muted">{t("limited")}</p> : null}
      </CardBody>
    </Card>
  );
}
