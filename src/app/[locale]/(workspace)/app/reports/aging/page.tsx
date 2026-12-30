import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { Clock, Handshake, LogOut } from "lucide-react";
import { BarChartView } from "@/components/charts";
import { Card, CardBody, ChartCard, StatCard } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";
const count = z.number().int().nonnegative();
const result = z.object({
  more: z.boolean(),
  rows: z
    .array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        name_ar: z.string().nullable(),
        pipeline: z.string(),
        open_count: count,
        missing_count: count,
        exits_count: count,
        missing_exit_count: count,
        open_average_seconds: count.nullable(),
        exit_average_seconds: count.nullable(),
      }),
    )
    .max(100),
});
export async function generateMetadata() {
  const t = await getTranslations("pipelineStageTiming");
  return { title: t("title") };
}

export default async function StageTiming({ params }: { params: Promise<{ locale: string }> }) {
  const ctx = await requirePermission("reports.read");
  const { locale } = await params;
  const t = await getTranslations("pipelineStageTiming");
  const response = await (await createClient()).rpc("workspace_pipeline_stage_timing", { p_org: ctx.organization.id });
  const parsed = result.safeParse(response.data);
  const n = (value: number) => formatNumber(value, locale);
  const oneDecimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const duration = (value: number | null) =>
    value === null
      ? t("notRecorded")
      : value >= 2 * 86400
        ? t("days", { number: oneDecimal.format(value / 86400) })
        : t("hours", { number: oneDecimal.format(value / 3600) });
  const rows = parsed.success ? parsed.data.rows : [];
  const nameOf = (row: (typeof rows)[number]) => (locale === "ar" && row.name_ar ? row.name_ar : row.name);
  const waiting = rows.filter((row) => row.open_average_seconds !== null);
  const slowest = waiting.reduce<(typeof rows)[number] | null>(
    (a, b) => (!a || b.open_average_seconds! > a.open_average_seconds! ? b : a),
    null,
  );
  const open = rows.reduce((sum, row) => sum + row.open_count, 0);
  const exits = rows.reduce((sum, row) => sum + row.exits_count, 0);
  const several = new Set(rows.map((row) => row.pipeline)).size > 1;
  return (
    <OptimusCreateFrame title={t("title")} description={t("description")}>
      {rows.length ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard color="people" icon={<Handshake />} label={t("open")} value={n(open)} hint={t("allStages")} />
            <StatCard
              color="time"
              icon={<Clock />}
              label={t("slowest")}
              value={slowest ? duration(slowest.open_average_seconds) : t("notRecorded")}
              hint={slowest ? nameOf(slowest) : undefined}
            />
            <StatCard color="progress" icon={<LogOut />} label={t("exits")} value={n(exits)} hint={t("allStages")} />
          </div>
          {waiting.length ? (
            <ChartCard title={t("openAge")} description={t("inDays")}>
              <BarChartView
                data={waiting.map((row) => ({
                  stage: nameOf(row) + (several ? " · " + row.pipeline : ""),
                  days: Math.round((row.open_average_seconds! / 86400) * 10) / 10,
                }))}
                xKey="stage"
                bars={[{ key: "days", label: t("inDays") }]}
                horizontal
                color={4}
                height={Math.max(160, waiting.length * 36 + 40)}
              />
            </ChartCard>
          ) : null}
        </>
      ) : null}
      <Card>
        <CardBody>
          {response.error || !parsed.success ? (
            <ErrorState title={t("unavailable")} />
          ) : !parsed.data.rows.length ? (
            <EmptyState title={t("empty")} />
          ) : (
            <>
              <div className="overflow-x-auto" role="region" aria-label={t("title")} tabIndex={0}>
                <table className="w-full min-w-[680px] text-sm">
                  <thead className="text-muted">
                    <tr>
                      {(["stage", "open", "openAge", "exits", "velocity"] as const).map((key) => (
                        <th key={key} scope="col" className="px-2 py-2 text-start">
                          {t(key)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {parsed.data.rows.map((row) => (
                      <tr key={row.id}>
                        <th scope="row" className="px-2 py-2 text-start">
                          <p>{nameOf(row)}</p>
                          <p className="text-xs font-normal text-muted">{row.pipeline}</p>
                        </th>
                        <td className="px-2 py-2">{n(row.open_count)}</td>
                        <td className="px-2 py-2">
                          {duration(row.open_average_seconds)}
                          {row.missing_count ? (
                            <p className="text-xs text-muted">{t("missing", { count: row.missing_count })}</p>
                          ) : null}
                        </td>
                        <td className="px-2 py-2">{n(row.exits_count)}</td>
                        <td className="px-2 py-2">
                          {duration(row.exit_average_seconds)}
                          {row.missing_exit_count ? (
                            <p className="text-xs text-muted">{t("missing", { count: row.missing_exit_count })}</p>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {parsed.data.more ? <p className="mt-2 text-xs text-muted">{t("limited")}</p> : null}
            </>
          )}
        </CardBody>
      </Card>
    </OptimusCreateFrame>
  );
}
