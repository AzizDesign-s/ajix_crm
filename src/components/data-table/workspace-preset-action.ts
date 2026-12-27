"use server";

import { resolveWorkspace } from "@/lib/auth/workspace";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { permittedPanelIds } from "@/features/crm/workspace-dashboard-view";
import {
  dashboardBrowserKey,
  dashboardWidgetLayout,
  type WidgetLayout,
} from "@/features/dashboard/workspace-widget-layout";
import { reportFieldsAllowed } from "@/features/reports/field-visibility";
import { recordColumnScope } from "./record-column-visibility-model";
import { readWorkspaceListView, type WorkspaceListView } from "./workspace-list-view-model";
import {
  presetKinds,
  presetList,
  presetRequest,
  type PresetFailure,
  type PresetKind,
  type PresetList,
} from "./workspace-preset-model";

type Result =
  | { status: "ok"; list?: PresetList; view?: WorkspaceListView | WidgetLayout }
  | { status: "none" }
  | { status: PresetFailure };

/** Default, pinned and shared list views, dashboard layouts and report settings. */
export async function manageWorkspacePresets(kindInput: PresetKind, scope: string, input: unknown): Promise<Result> {
  const failed = { status: "unavailable" } as const;
  const kind = presetKinds.find((value) => value === kindInput);
  const parsed = presetRequest.safeParse(input);
  if (!kind || !parsed.success) return failed;
  const workspace = await resolveWorkspace();
  if (!workspace.ok) return failed;
  const { ctx } = workspace;
  const expected =
    kind === "reports"
      ? ctx.organization.id
      : kind === "dashboard"
        ? dashboardBrowserKey(ctx.organization.id, ctx.userId)
        : recordColumnScope(kind, ctx.organization.id, ctx.userId);
  if (scope !== expected || !can(ctx, `${kind}.read`)) return failed;
  const request = parsed.data;
  if (request.op === "shareReport" && (kind !== "reports" || !reportFieldsAllowed(ctx, request.settings.report)))
    return failed;
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_presets", {
    p_org: ctx.organization.id,
    p_kind: kind,
    p_operation: request.op === "shareReport" ? "share" : request.op,
    p_id: "id" in request ? request.id : null,
    p_value:
      request.op === "share"
        ? { audience: request.audience, target: request.target }
        : request.op === "shareReport"
          ? { audience: request.audience, target: request.target, name: request.name, settings: request.settings }
          : null,
  });
  if (error || !data || typeof data !== "object") return failed;
  if (request.op === "list") {
    const list = presetList.safeParse(data);
    return list.success ? { status: "ok", list: list.data } : failed;
  }
  const status = (data as { status?: unknown }).status;
  if (status === "duplicate" || status === "limit" || status === "name" || status === "none") return { status };
  if (status !== "ok") return failed;
  if (request.op !== "load" && request.op !== "load_default") return { status: "ok" };
  const raw = JSON.stringify((data as { view?: unknown }).view ?? null);
  if (kind === "reports") return failed;
  if (kind === "dashboard") return { status: "ok", view: dashboardWidgetLayout(raw, permittedPanelIds(ctx)) };
  const view = readWorkspaceListView(kind, raw);
  return view ? { status: "ok", view } : failed;
}
