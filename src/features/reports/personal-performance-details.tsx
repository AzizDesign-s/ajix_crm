import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { BarChartView } from "@/components/charts";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
import { Figures } from "@/components/ui/figures";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";
import { periodChange } from "./personal-performance-model";

const count = z.number().int().nonnegative().nullable().optional();
const details = z.object({
  leads_qualified: count,
  leads_previous: count,
  deals_active: count,
  deals_lost: count,
  won_previous: count,
  tasks_overdue: count,
  completed_previous: count,
  months: z
    .array(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), leads: count, won: count, completed: count }))
    .length(6),
});

export type PersonalDetails = z.infer<typeof details>;

export async function readPersonalDetails(org: string, days: number): Promise<PersonalDetails | null> {
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_personal_performance_details", { p_org: org, p_days: days });
  const parsed = details.safeParse(error ? null : data);
  return parsed.success ? parsed.data : null;
}

/** Extra personal measures, change against the previous equal period, and a six-month history. */
export async function PersonalPerformanceDetails({
  data: d,
  days,
  locale,
  current,
}: {
  data: PersonalDetails | null;
  days: number;
  locale: string;
  current: { leads: number | null; won: number | null; completed: number | null; converted: number | null };
}) {
  const t = await getTranslations("personalPerformanceDetails");
  if (!d)
    return (
      <p role="status" className="text-sm text-muted">
        {t("unavailable")}
      </p>
    );
  const show = (n: number | null | undefined) =>
    n === null || n === undefined ? t("restricted") : formatNumber(n, locale);
  const signed = new Intl.NumberFormat(locale, { signDisplay: "exceptZero" });
  const measures = [
    ["qualified", d.leads_qualified],
    ["converted", current.converted],
    ["active", d.deals_active],
    ["lost", d.deals_lost],
    ["overdue", d.tasks_overdue],
  ] as const;
  const changes = [
    ["leads", current.leads, d.leads_previous],
    ["won", current.won, d.won_previous],
    ["completed", current.completed, d.completed_previous],
  ] as const;
  const month = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  const short = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  const keys = ["leads", "won", "completed"] as const;
  const readable = keys.filter((key) => d.months.every((row) => typeof row[key] === "number"));
  /** Six empty months draw nothing useful, so the figures are shown instead. */
  const drawn = readable.some((key) => d.months.some((row) => row[key]! > 0)) ? readable : [];
  return (
    <>
      <Figures
        items={measures.map(([key, value]) => ({
          label: t(key),
          value: show(value),
          note: t(`${key}Hint`),
          tone: key === "overdue" && value ? "danger" : undefined,
        }))}
        className="[&>div]:border [&>div]:border-border [&>div]:bg-surface"
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <Card>
          <CardHeader title={t("change")} description={t("changeHint", { days })} />
          <CardBody>
            <dl className="divide-y divide-border">
              {changes.map(([key, now, before]) => {
                const change = periodChange(now, before);
                const most = Math.max(now ?? 0, before ?? 0, 1);
                return (
                  <div key={key} className="space-y-2 py-3 first:pt-0 last:pb-0">
                    <dt className="text-sm font-medium">{t(`trend.${key}`)}</dt>
                    <dd className="tabular text-sm text-muted">
                      {change === null
                        ? t("restricted")
                        : t("changeValue", {
                            now: formatNumber(now!, locale),
                            before: formatNumber(before!, locale),
                            change: signed.format(change),
                          })}
                      {change === null || now! + before! === 0 ? null : (
                        <span aria-hidden className="mt-2 grid gap-1">
                          <span className="h-2 rounded-full bg-action" style={{ width: (now! / most) * 100 + "%" }} />
                          <span
                            className="h-2 rounded-full bg-border-strong"
                            style={{ width: (before! / most) * 100 + "%" }}
                          />
                        </span>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("months")} description={t("monthsHint")} />
          <CardBody className="space-y-4">
            {drawn.length ? (
              <BarChartView
                data={d.months.map((row) => ({ ...row, name: short.format(new Date(row.month + "-01T00:00:00Z")) }))}
                xKey="name"
                bars={drawn.map((key) => ({ key, label: t(`trend.${key}`) }))}
                height={220}
                wholeNumbers
              />
            ) : null}
            <Disclosure label={t("monthsTable")} className="-mx-2" defaultOpen={!drawn.length}>
              <div className="overflow-x-auto px-2" role="region" aria-label={t("months")} tabIndex={0}>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-muted">
                      <th scope="col" className="py-2 text-start font-medium">
                        {t("month")}
                      </th>
                      {keys.map((key) => (
                        <th key={key} scope="col" className="py-2 text-end font-medium">
                          {t(`trend.${key}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {d.months.map((row) => (
                      <tr key={row.month}>
                        <th scope="row" className="py-2 text-start font-normal">
                          {month.format(new Date(row.month + "-01T00:00:00Z"))}
                        </th>
                        {keys.map((key) => (
                          <td key={key} className="tabular py-2 text-end">
                            {show(row[key])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Disclosure>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
