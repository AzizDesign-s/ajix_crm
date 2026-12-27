"use server";

import { z } from "zod";
import { can } from "@/lib/permissions";
import { dashboardWidgetIds, permittedPanelIds } from "@/features/crm/workspace-dashboard-view";
import { namedAccountViewName, readNamedAccountRows } from "@/components/data-table/workspace-named-views-model";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  chartPanels,
  dashboardBrowserKey,
  MAX_PANEL_TARGET,
  optionalPanelIds,
  PANEL_CARD,
  PANEL_WHO,
  panelCharts,
  panelCopyId,
} from "./workspace-widget-layout";

const operation = z.enum(["read", "save", "clear"]);
const panelIds: string[] = [
  ...dashboardWidgetIds,
  ...optionalPanelIds,
  ...Object.keys(chartPanels).flatMap((key) => panelCopyId(key) ?? []),
];
const id = z.string().refine((value) => panelIds.includes(value));
const layout = z.strictObject({
  order: z.array(id).max(panelIds.length),
  hidden: z.array(id).max(panelIds.length),
  wide: z.array(id).max(panelIds.length).optional(),
  options: z
    .record(
      id,
      z.strictObject({
        title: z.string().min(1).max(60).optional(),
        chart: z.enum(panelCharts).optional(),
        legend: z.boolean().optional(),
        metric: z.enum(["count", "value"]).optional(),
        days: z.union([z.literal(7), z.literal(30), z.literal(90), z.literal(365)]).optional(),
        who: z.string().regex(PANEL_WHO).optional(),
        target: z.number().positive().max(MAX_PANEL_TARGET).optional(),
        warn: z.number().int().min(1).max(99).optional(),
        compare: z.boolean().optional(),
        rows: z.union([z.literal(3), z.literal(5), z.literal(10)]).optional(),
        skip: z.array(z.string().regex(PANEL_CARD)).min(1).max(12).optional(),
      }),
    )
    .optional(),
});
const withCopies = (ids: readonly string[]) => new Set([...ids, ...ids.flatMap((key) => panelCopyId(key) ?? [])]);

function permittedLayout(value: z.infer<typeof layout>, allowed: ReadonlySet<string>) {
  return [...value.order, ...value.hidden, ...(value.wide ?? []), ...Object.keys(value.options ?? {})].every((id) =>
    allowed.has(id),
  );
}

export async function syncWorkspaceDashboard(scope: string, op: unknown, input?: unknown) {
  const fail = { ok: false } as const;
  const requested = operation.safeParse(op);
  if (!requested.success) return fail;
  const work = await resolveWorkspace();
  if (!work.ok) return fail;
  const { ctx } = work;
  if (scope !== dashboardBrowserKey(ctx.organization.id, ctx.userId) || !can(ctx, "dashboard.read")) return fail;
  const allowed = withCopies(permittedPanelIds(ctx));
  const patch = requested.data === "save" ? layout.safeParse(input) : null;
  if (patch && (!patch.success || !permittedLayout(patch.data, allowed))) return fail;
  const db = await createClient();
  const { data, error } = await db.rpc("workspace_dashboard_preference", {
    p_org: ctx.organization.id,
    p_operation: requested.data,
    p_layout: patch?.data ?? null,
  });
  if (error) return fail;
  if (data === null) return { ok: true, layout: null } as const;
  const parsed = layout.safeParse(data);
  return parsed.success && permittedLayout(parsed.data, allowed) ? ({ ok: true, layout: parsed.data } as const) : fail;
}

const namedOperation = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("list") }),
  z.strictObject({ kind: z.literal("load"), id: z.uuid() }),
  z.strictObject({ kind: z.literal("delete"), id: z.uuid() }),
  z.strictObject({ kind: z.literal("save"), name: z.string().max(120), view: z.string().max(6144) }),
  z.strictObject({
    kind: z.literal("rename"),
    id: z.uuid(),
    expectedName: z.string().max(40),
    name: z.string().max(120),
  }),
  z.strictObject({
    kind: z.literal("duplicate"),
    id: z.uuid(),
    expectedName: z.string().max(40),
    name: z.string().max(120),
  }),
]);

export async function manageNamedDashboardLayout(scope: string, input: unknown) {
  const fail = { status: "unavailable" } as const;
  const op = namedOperation.safeParse(input);
  if (!op.success) return fail;
  const work = await resolveWorkspace();
  if (!work.ok) return fail;
  const { ctx } = work;
  if (scope !== dashboardBrowserKey(ctx.organization.id, ctx.userId) || !can(ctx, "dashboard.read")) return fail;
  const allowed = withCopies(permittedPanelIds(ctx));
  let name: string | null = null;
  let patch: z.infer<typeof layout> | { expectedName: string } | null = null;
  if (op.data.kind === "save" || op.data.kind === "rename" || op.data.kind === "duplicate") {
    name = namedAccountViewName(op.data.name);
    if (!name) return { status: "name" } as const;
    if (op.data.kind === "save") {
      try {
        const parsed = layout.safeParse(JSON.parse(op.data.view));
        if (!parsed.success || !allowed.size || !permittedLayout(parsed.data, allowed)) return fail;
        patch = parsed.data;
      } catch {
        return fail;
      }
    } else {
      if (!allowed.size || namedAccountViewName(op.data.expectedName) !== op.data.expectedName) return fail;
      patch = { expectedName: op.data.expectedName };
    }
  }
  const db = await createClient();
  const { data, error } = await db.rpc("workspace_named_dashboard_layout", {
    p_org: ctx.organization.id,
    p_operation: op.data.kind,
    p_id: "id" in op.data ? op.data.id : null,
    p_name: name,
    p_layout: patch,
  });
  if (error || !data || typeof data !== "object") return fail;
  if (data.status === "name" || data.status === "duplicate" || data.status === "limit" || data.status === "conflict")
    return { status: data.status } as { status: "name" | "duplicate" | "limit" | "conflict" };
  if (data.status !== "ok") return fail;
  if (op.data.kind === "list") {
    const rows = readNamedAccountRows(data.rows);
    return rows ? ({ status: "ok", rows } as const) : fail;
  }
  if (op.data.kind === "load") {
    const parsed = layout.safeParse(data.view);
    return parsed.success && allowed.size > 0 && permittedLayout(parsed.data, allowed)
      ? ({ status: "ok", view: parsed.data } as const)
      : fail;
  }
  return { status: "ok" } as const;
}
