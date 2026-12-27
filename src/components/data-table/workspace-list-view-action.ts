"use server";

import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { recordColumnScope } from "./record-column-visibility-model";
import { readWorkspaceListView } from "./workspace-list-view-model";

const entities = ["leads", "contacts", "companies", "products", "deals"] as const;
const operations = z.enum(["save", "read", "clear"]);

export async function syncWorkspaceListView(scope: string, operation: unknown, payload?: string) {
  const failed = { ok: false } as const;
  const op = operations.safeParse(operation);
  if (!op.success) return failed;
  const workspace = await resolveWorkspace();
  if (!workspace.ok) return failed;
  const { ctx } = workspace;
  const entity = entities.find((item) => recordColumnScope(item, ctx.organization.id, ctx.userId) === scope);
  if (!entity || !can(ctx, entity + ".read")) return failed;
  const settings = op.data === "save" && typeof payload === "string" ? readWorkspaceListView(entity, payload) : null;
  // Reject unsanitized fields rather than ever persisting the payload itself.
  if (op.data === "save" && (!settings || JSON.stringify(settings) !== payload)) return failed;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("workspace_saved_list_view", {
    p_org: ctx.organization.id,
    p_entity: entity,
    p_operation: op.data,
    p_settings: settings,
  });
  if (error) return failed;
  return { ok: true, view: op.data === "read" ? readWorkspaceListView(entity, JSON.stringify(data)) : null } as const;
}
