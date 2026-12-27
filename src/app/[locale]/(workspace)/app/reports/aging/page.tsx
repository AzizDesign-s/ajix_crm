import { Timer } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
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
export default async function StageTiming({ params }: { params: Promise<{ locale: string }> }) {
  const ctx = await requirePermission("reports.read");
  const { locale } = await params;
  const t = await getTranslations("pipelineStageTiming");
  const response = await (await createClient()).rpc("workspace_pipeline_stage_timing", { p_org: ctx.organization.id });
  const parsed = result.safeParse(response.data);
  const n = (value: number) => formatNumber(value, locale);
  const duration = (value: number | null) =>
    value === null
      ? t("notRecorded")
      : t("hours", { number: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value / 3600) });
  return (
    <OptimusCreateFrame
      title={t("title")}
      description={t("description")}
      icon={<Timer />}
      actions={
        <Link href="/app/reports" className={buttonClass("outline", "sm")}>
          {t("back")}
        </Link>
      }
    >
      <Card>
        <CardBody>
          {response.error || !parsed.success ? (
            <ErrorState title={t("unavailable")} />
          ) : !parsed.data.rows.length ? (
            <EmptyState title={t("empty")} />
          ) : (
            <>
              <div className="overflow-x-auto">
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
                          <p>{locale === "ar" && row.name_ar ? row.name_ar : row.name}</p>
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
