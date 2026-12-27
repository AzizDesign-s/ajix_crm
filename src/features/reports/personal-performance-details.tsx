import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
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

/** Extra personal measures, change against the previous equal period, and a six-month history. */
export async function PersonalPerformanceDetails({
  org,
  days,
  locale,
  current,
}: {
  org: string;
  days: number;
  locale: string;
  current: { leads: number | null; won: number | null; completed: number | null; converted: number | null };
}) {
  const t = await getTranslations("personalPerformanceDetails");
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_personal_performance_details", { p_org: org, p_days: days });
  const parsed = details.safeParse(error ? null : data);
  if (!parsed.success)
    return (
      <p role="status" className="mt-4 text-sm text-muted">
        {t("unavailable")}
      </p>
    );
  const d = parsed.data;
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
  return (
    <>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {measures.map(([key, value]) => (
          <Card key={key}>
            <CardHeader title={t(key)} description={t(`${key}Hint`)} />
            <CardBody>
              <p className="tabular text-2xl font-semibold">{show(value)}</p>
            </CardBody>
          </Card>
        ))}
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title={t("change")} description={t("changeHint", { days })} />
          <CardBody>
            <dl className="divide-y divide-border">
              {changes.map(([key, now, before]) => {
                const change = periodChange(now, before);
                return (
                  <div key={key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <dt>{t(`trend.${key}`)}</dt>
                    <dd className="tabular font-medium">
                      {change === null
                        ? t("restricted")
                        : t("changeValue", {
                            now: formatNumber(now!, locale),
                            before: formatNumber(before!, locale),
                            change: signed.format(change),
                          })}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("months")} description={t("monthsHint")} />
          <CardBody className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted">
                  <th scope="col" className="py-2 text-start font-medium">
                    {t("month")}
                  </th>
                  {(["leads", "won", "completed"] as const).map((key) => (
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
                    {(["leads", "won", "completed"] as const).map((key) => (
                      <td key={key} className="tabular py-2 text-end">
                        {show(row[key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
