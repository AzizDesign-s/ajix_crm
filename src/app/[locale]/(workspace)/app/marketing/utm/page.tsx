import { Link2, Users } from "lucide-react";
import { BarChartView } from "@/components/charts";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader, ChartCard, StatCard } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import {
  attributionCopy,
  attributionSummary,
  attributionVisibleTotal,
} from "@/features/marketing/workspace-utm-attribution-model";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber } from "@/lib/utils";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: attributionCopy((await params).locale).title };
}
export default async function WorkspaceUtmAttribution({ params }: { params: Promise<{ locale: string }> }) {
  const ctx = await requirePermission("marketing.read");
  const { locale } = await params;
  const c = attributionCopy(locale);
  const result = await (await createClient()).rpc("workspace_utm_attribution_summary", { p_org: ctx.organization.id });
  const values = attributionSummary.safeParse(result.data);
  const rows = values.success ? values.data.rows : [];
  const total = attributionVisibleTotal(rows);
  const untagged = attributionVisibleTotal(rows.filter((row) => row.source === "unattributed"));
  const sources = new Map<(typeof rows)[number]["source"], number>();
  for (const row of rows) sources.set(row.source, (sources.get(row.source) ?? 0) + row.count);
  const bySource = [...sources].sort((a, b) => b[1] - a[1]);
  return (
    <>
      <PageHeader title={c.title} description={c.description} />
      {result.error || !values.success ? (
        <ErrorState title={c.unavailable} />
      ) : !values.data.rows.length ? (
        <Card>
          <EmptyState title={c.empty} />
        </Card>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label={values.data.truncated ? c.subtotal : c.total}
              value={formatNumber(total, locale)}
              hint={formatDate(values.data.from_day, locale) + " – " + formatDate(values.data.to_day, locale) + " UTC"}
              icon={<Users />}
              color="people"
            />
            <StatCard
              label={c.tagged}
              value={formatNumber(total - untagged, locale)}
              hint={c.taggedHint}
              icon={<Link2 />}
              color="progress"
            />
          </div>
          <div className="grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-2">
            <ChartCard title={c.chart} description={c.singleSnapshot} className="min-w-0">
              <BarChartView
                horizontal
                wholeNumbers
                xKey="source"
                color={1}
                bars={[{ key: "leads", label: c.leads }]}
                data={bySource.map(([source, leads]) => ({ source: c.sources[source], leads }))}
                height={Math.max(180, bySource.length * 40 + 50)}
              />
            </ChartCard>
            <Card className="min-w-0">
              <CardHeader title={c.table} description={c.hint} />
              <div className="px-2 pb-2 sm:px-3">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm" aria-label={c.title}>
                    <thead>
                      <tr className="border-b border-border">
                        <th scope="col" className="px-2 py-2.5 text-start text-13 font-medium text-muted">
                          {c.source}
                        </th>
                        <th scope="col" className="px-2 py-2.5 text-start text-13 font-medium text-muted">
                          {c.medium}
                        </th>
                        <th scope="col" className="px-2 py-2.5 text-end text-13 font-medium text-muted">
                          {c.leads}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {values.data.rows.map((row) => (
                        <tr key={row.source + "/" + row.medium}>
                          <td className="px-2 py-2.5">{c.sources[row.source]}</td>
                          <td className="px-2 py-2.5">{c.media[row.medium]}</td>
                          <td className="px-2 py-2.5 text-end tabular-nums">{formatNumber(row.count, locale)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              {values.data.truncated ? <p className="px-5 pb-4 text-13 text-muted">{c.incomplete}</p> : null}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
