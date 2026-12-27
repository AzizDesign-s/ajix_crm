import { getTranslations } from "next-intl/server";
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
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-3">
        {data !== null ? (
          <>
            <p className="text-sm text-muted">{t(data.scope)}</p>
            {rows.length ? (
              <div className={compact ? "grid min-w-0 gap-3" : "grid min-w-0 gap-3 sm:grid-cols-2"}>
                {rows.map((row) => (
                  <div key={row.kind + row.id} className="min-w-0 rounded-lg border border-border p-3">
                    <h3 className="text-sm font-medium break-words">{row.name}</h3>
                    <p className="text-xs text-muted">{t(row.kind === "team" ? "teamGroup" : "department")}</p>
                    <dl className="mt-3 grid grid-cols-3 gap-2">
                      {(["pending", "overdue", "completed"] as const).map((key) => (
                        <div key={key} className="min-w-0">
                          <dt className="text-xs break-words text-muted">{tc(key)}</dt>
                          <dd className="tabular font-semibold">
                            {row[key] === null ? tc("notAvailable") : formatNumber(row[key], locale)}
                          </dd>
                        </div>
                      ))}
                    </dl>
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
