"use server";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { can, canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { recordColumnScope } from "./record-column-visibility-model";

import { parseSharedTableLayout, sharedTableEntity } from "./workspace-shared-table-layout-model";

export async function changeWorkspaceTableDefault(
  entity: unknown,
  scope: string,
  operation: "save" | "clear",
  input?: unknown,
) {
  const kind = sharedTableEntity.safeParse(entity);
  const result = await resolveWorkspace();
  if (!kind.success || !result.ok || (operation !== "save" && operation !== "clear")) return { ok: false as const };
  const { ctx } = result;
  const type = kind.data;
  if (
    recordColumnScope(type, ctx.organization.id, ctx.userId) !== scope ||
    !can(ctx, type + ".read") ||
    !canWrite(ctx, "settings.manage")
  )
    return { ok: false as const };
  const patch = operation === "save" ? parseSharedTableLayout(type, input) : null;
  if (patch && !patch.success) return { ok: false as const };
  const client = await createClient();
  const args = { p_org: ctx.organization.id, p_operation: operation, p_layout: patch?.data ?? null };
  const { error } =
    type === "leads"
      ? await client.rpc("workspace_lead_table_default", args)
      : type === "deals"
        ? await client.rpc("workspace_deal_table_default", args)
        : type !== "contacts"
          ? await client.rpc("workspace_record_table_default", { ...args, p_entity: type })
          : await client.rpc("workspace_directory_table_default", { ...args, p_entity: type });
  return { ok: !error };
}

export async function changeWorkspaceRoleTableDefault(
  entity: unknown,
  scope: string,
  target: unknown,
  operation: "save" | "clear",
  input?: unknown,
) {
  const kind = sharedTableEntity.safeParse(entity);
  const role = z.uuid().safeParse(target);
  const ws = await resolveWorkspace();
  if (!kind.success || !role.success || !ws.ok || (operation !== "save" && operation !== "clear")) return { ok: false };
  const { ctx } = ws;
  if (
    recordColumnScope(kind.data, ctx.organization.id, ctx.userId) !== scope ||
    !can(ctx, kind.data + ".read") ||
    !canWrite(ctx, "settings.manage") ||
    !canWrite(ctx, "roles.manage")
  )
    return { ok: false };
  const checked = operation === "save" ? parseSharedTableLayout(kind.data, input) : null;
  if (checked && !checked.success) return { ok: false };
  const db = await createClient();
  const args = {
    p_org: ctx.organization.id,
    p_operation: operation,
    p_target: role.data,
    p_layout: checked?.data ?? null,
  };
  const { error } =
    kind.data === "companies" || kind.data === "products"
      ? await db.rpc("workspace_record_table_default", { ...args, p_entity: kind.data })
      : await db.rpc(
          kind.data === "leads"
            ? "workspace_lead_role_table_default"
            : kind.data === "deals"
              ? "workspace_deal_role_table_default"
              : "workspace_contact_role_table_default",
          args,
        );
  return { ok: !error };
}
