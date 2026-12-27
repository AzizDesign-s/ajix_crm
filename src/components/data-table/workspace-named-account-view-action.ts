"use server";

import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { recordColumnScope } from "./record-column-visibility-model";
import { namedAccountViewName, readNamedAccountRows } from "./workspace-named-views-model";
import { listViewLimit, readWorkspaceListView, type WorkspaceListView } from "./workspace-list-view-model";

const entities = ["leads", "contacts", "companies", "products", "deals"] as const;
const input = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("list") }),
  z.strictObject({ kind: z.literal("load"), id: z.uuid() }),
  z.strictObject({ kind: z.literal("delete"), id: z.uuid() }),
  z.strictObject({ kind: z.literal("save"), name: z.string().max(120), view: z.string().max(listViewLimit) }),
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

export async function manageNamedAccountView(scope: string, request: unknown) {
  const failed = { status: "unavailable" } as const;
  const op = input.safeParse(request);
  if (!op.success) return failed;
  const workspace = await resolveWorkspace();
  if (!workspace.ok) return failed;
  const { ctx } = workspace;
  const entity = entities.find((k) => recordColumnScope(k, ctx.organization.id, ctx.userId) === scope);
  if (!entity || !can(ctx, entity + ".read")) return failed;
  let view: WorkspaceListView | { expectedName: string } | null = null;
  let name: string | null = null;
  if (op.data.kind === "save") {
    name = namedAccountViewName(op.data.name);
    if (!name) return { status: "name" } as const;
    view = readWorkspaceListView(entity, op.data.view);
    if (!view || JSON.stringify(view) !== op.data.view) return failed;
  } else if (op.data.kind === "rename" || op.data.kind === "duplicate") {
    name = namedAccountViewName(op.data.name);
    if (!name) return { status: "name" } as const;
    if (namedAccountViewName(op.data.expectedName) !== op.data.expectedName) return failed;
    view = { expectedName: op.data.expectedName };
  }
  const db = await createClient();
  const { data, error } = await db.rpc("workspace_named_list_view", {
    p_org: ctx.organization.id,
    p_entity: entity,
    p_operation: op.data.kind,
    p_id: "id" in op.data ? op.data.id : null,
    p_name: name,
    p_settings: view,
  });
  if (error || !data || typeof data !== "object") return failed;
  if (data.status === "name" || data.status === "duplicate" || data.status === "limit" || data.status === "conflict")
    return { status: data.status } as { status: "name" | "duplicate" | "limit" | "conflict" };
  if (data.status !== "ok") return failed;
  if (op.data.kind === "list") {
    const rows = readNamedAccountRows(data.rows);
    return rows ? ({ status: "ok", rows } as const) : failed;
  }
  if (op.data.kind === "load") {
    const saved = readWorkspaceListView(entity, JSON.stringify(data.view));
    return saved ? ({ status: "ok", view: saved } as const) : failed;
  }
  return { status: "ok" } as const;
}
