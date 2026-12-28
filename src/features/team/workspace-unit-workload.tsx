import { getTranslations } from "next-intl/server";
import { BarChartView } from "@/components/charts";
import { Figures } from "@/components/ui/figures";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import type { WorkspaceContext } from "@/lib/permissions";
import { formatNumber } from "@/lib/utils";
import { unitWorkloadAccess, unitWorkloadRows } from "./workspace-unit-workload-model";
export async function readUnitWorkload(ctx: WorkspaceContext) {
  if (!unitWorkloadAccess(ctx)) return null;
  const db = await createClient(),
    response = await db.rpc("workspace_unit_workload", { p_org: ctx.organization.id });
  const data = unitWorkloadRows.safeParse(response.error ? null : response.data);
  return data.success ? data.data : null;
}
type WorkloadData = NonNullable<Awaited<ReturnType<typeof readUnitWorkload>>>;
export async function WorkspaceUnitWorkload({
  ctx,
  locale,
  preloaded,
  selection,
  compact = true,
}: {
  ctx: WorkspaceContext;
  locale: string;
  preloaded?: WorkloadData | null;
  selection?: { kind: "team" | "department"; id: string };
  compact?: boolean;
}) {
  if (!unitWorkloadAccess(ctx)) return null;
  const data = preloaded === undefined ? await readUnitWorkload(ctx) : preloaded;
  const rows = data
    ? selection
      ? data.rows.filter((row) => row.kind === selection.kind && row.id === selection.id)
      : data.rows
    : [];
  const t = await getTranslations("workspaceUnitWorkload"),
    tc = await getTranslations("workspaceEmployeeWorkload");
  // A team and a department can hold the same people, so units are compared and never added together.
  const drawn = rows.filter((row) => row.pending !== null && row.overdue !== null && row.completed !== null);
  const chart =
    !compact &&
    drawn.length > 1 &&
    drawn.length <= 12 &&
    drawn.some((row) => row.pending! + row.overdue! + row.completed! > 0);
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-3">
        {data !== null ? (
          <>
            <p className="text-sm text-muted">{t(data.scope)}</p>
            {chart ? (
              <BarChartView
                data={drawn.map((row) => ({
                  name: row.name,
                  pending: row.pending,
                  overdue: row.overdue,
                  completed: row.completed,
                }))}
                xKey="name"
                bars={(["pending", "overdue", "completed"] as const).map((key) => ({ key, label: tc(key) }))}
                horizontal
                wholeNumbers
                height={drawn.length * 64 + 40}
              />
            ) : null}
            {rows.length ? (
              <div className={compact ? "grid min-w-0 gap-3" : "grid min-w-0 gap-3 sm:grid-cols-2"}>
                {rows.map((row) => (
                  <div key={row.kind + row.id} className="min-w-0 rounded-xl border border-border p-3">
                    <h3 className="text-sm font-medium break-words">{row.name}</h3>
                    <p className="text-xs text-muted">{t(row.kind === "team" ? "teamGroup" : "department")}</p>
                    <Figures
                      className="mt-3 grid-cols-3"
                      items={(["pending", "overdue", "completed"] as const).map((key) => ({
                        label: tc(key),
                        value: row[key] === null ? tc("notAvailable") : formatNumber(row[key], locale),
                        tone: key === "overdue" && row[key] ? "danger" : undefined,
                      }))}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted">{t("empty")}</p>
            )}
            {data.more ? (
              <p role="status" className="text-sm text-muted">
                {t("more")}
              </p>
            ) : null}
          </>
        ) : (
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        )}
      </CardBody>
    </Card>
  );
}
