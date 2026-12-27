"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { permittedPanelIds } from "@/features/crm/workspace-dashboard-view";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { toCsv } from "@/lib/csv";
import { rangeFromParams } from "@/lib/list-params";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { canExportDashboardSummary } from "./workspace-dashboard-summary-export";
import { panelRows } from "./workspace-panel-model";
import { isOptionalPanel, PANEL_WHO, panelSettings } from "./workspace-widget-layout";

const base = z.strictObject({
  panel: z.string().refine((id) => Object.hasOwn(panelSettings, id)),
  days: z.union([z.literal(7), z.literal(30), z.literal(90), z.literal(365)]),
  who: z.string().regex(PANEL_WHO).optional(),
});
const request = base.extend({ compare: z.boolean().optional() });
const exportRequest = base.extend({ locale: z.enum(["en", "ar"]) });

/** The database repeats every access check. */
async function readRows(ctx: WorkspaceContext, input: z.infer<typeof base>, from: Date, to: Date) {
  const { data, error } = await (
    await createClient()
  ).rpc(isOptionalPanel(input.panel) ? "workspace_dashboard_performance_panel" : "workspace_dashboard_panel", {
    p_org: ctx.organization.id,
    p_panel: input.panel,
    p_from: from.toISOString(),
    p_to: to.toISOString(),
    p_who: input.who ?? null,
  });
  return error ? null : panelRows(data);
}

/** Numbers for one panel that has its own period or people, and the period before it when asked. */
export async function loadDashboardPanel(input: unknown) {
  const fail = { ok: false } as const;
  const parsed = request.safeParse(input);
  if (!parsed.success) return fail;
  const { compare, ...panel } = parsed.data;
  const work = await resolveWorkspace();
  if (!work.ok || !permittedPanelIds(work.ctx).includes(panel.panel)) return fail;
  const { from, to } = rangeFromParams({ range: String(panel.days) });
  // Ends just before this period starts, so nothing is counted twice.
  const before = new Date(from.getTime() - 1);
  const [rows, previous] = await Promise.all([
    readRows(work.ctx, panel, from, to),
    compare && panelSettings[panel.panel]!.days
      ? readRows(work.ctx, panel, new Date(before.getTime() - (to.getTime() - from.getTime())), before)
      : null,
  ]);
  return rows ? ({ ok: true, rows, previous } as const) : fail;
}

/** One panel as CSV. Nothing is returned unless the export was recorded. */
export async function exportDashboardPanel(input: unknown) {
  const fail = { ok: false } as const;
  const parsed = exportRequest.safeParse(input);
  if (!parsed.success) return fail;
  const { locale, ...panel } = parsed.data;
  const work = await resolveWorkspace();
  if (!work.ok) return fail;
  const { ctx } = work;
  if (!canExportDashboardSummary(ctx) || !permittedPanelIds(ctx).includes(panel.panel)) return fail;
  const { from, to } = rangeFromParams({ range: String(panel.days) });
  const rows = await readRows(ctx, panel, from, to);
  if (!rows) return fail;
  if (!rows.length) return { ok: true, csv: null } as const;
  const settings = panelSettings[panel.panel]!;
  const t = await getTranslations({ locale, namespace: "dashboardPanels" });
  const currency = ctx.organization.currency;
  const columns = [
    { key: "name", label: t("name") },
    { key: "count", label: t(settings.entity === "deal" ? "deals" : "leads") },
    ...(settings.metric ? [{ key: "value", label: `${t("metricValue")} (${currency})` }] : []),
    ...(settings.entity === "lead" && settings.days ? [{ key: "converted", label: t("converted") }] : []),
    ...(settings.days
      ? [
          { key: "from", label: t("from") },
          { key: "to", label: t("to") },
        ]
      : []),
  ];
  const audit = await (
    await createClient()
  ).rpc("log_data_export", {
    p_org: ctx.organization.id,
    p_entity: "report",
    p_rows: rows.length,
    p_filters: { report: "dashboard_panel", panel: panel.panel, days: panel.days, who: panel.who ?? null },
  });
  if (audit.error) return fail;
  return {
    ok: true,
    csv: toCsv(
      columns,
      rows.map((row) => ({ ...row, from: from.toISOString(), to: to.toISOString() })),
    ),
  } as const;
}
