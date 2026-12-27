import "server-only";
import { z } from "zod";
import { getAccessSummary } from "@/lib/auth/session";
import { canWrite, type WorkspaceContext } from "@/lib/permissions";
import type { SupabaseServerClient } from "@/lib/supabase/server";
import type { WorkspaceTableDefaults } from "./workspace-table-default-controls";
export async function readWorkspaceTableDefaults(
  db: SupabaseServerClient,
  ctx: WorkspaceContext,
  entity: WorkspaceTableDefaults["entity"],
): Promise<WorkspaceTableDefaults> {
  const org = ctx.organization.id;
  const canManage = canWrite(ctx, "settings.manage");
  const canManageRole = canManage && canWrite(ctx, "roles.manage");
  const combined = entity === "companies" || entity === "products";
  const [workspace, account, summary, separateRole] = await Promise.all([
    combined
      ? db.rpc("workspace_record_table_default", { p_org: org, p_entity: entity, p_operation: "read" })
      : entity === "leads"
        ? db.rpc("workspace_lead_table_default", { p_org: org, p_operation: "read" })
        : entity === "deals"
          ? db.rpc("workspace_deal_table_default", { p_org: org, p_operation: "read" })
          : db.rpc("workspace_directory_table_default", { p_org: org, p_entity: entity, p_operation: "read" }),
    db.rpc("workspace_table_preference", { p_org: org, p_entity: entity, p_operation: "read" }),
    canManage ? getAccessSummary() : Promise.resolve(null),
    combined
      ? Promise.resolve(null)
      : entity === "leads"
        ? db.rpc("workspace_lead_role_table_default", { p_org: org, p_operation: "read" })
        : entity === "deals"
          ? db.rpc("workspace_deal_role_table_default", { p_org: org, p_operation: "read" })
          : db.rpc("workspace_contact_role_table_default", { p_org: org, p_operation: "read" }),
  ]);
  const role = combined ? workspace : separateRole;
  const evaluated = z
    .object({
      layout: z.unknown(),
      roles: z.array(z.object({ id: z.uuid(), name: z.string().min(1), hasDefault: z.boolean() })).max(100),
    })
    .safeParse(role?.data);
  return {
    entity,
    workspace: workspace.error
      ? null
      : combined
        ? ((workspace.data as { workspace?: unknown } | null)?.workspace ?? null)
        : workspace.data,
    account: account.error ? null : account.data,
    canManage,
    canManageRole,
    roleAvailable: Boolean(role && !role.error && evaluated.success),
    role: evaluated.success && !role?.error ? evaluated.data.layout : null,
    roleChoices: canManageRole && evaluated.success && !role?.error ? evaluated.data.roles : [],
    available: !workspace.error,
    verified: summary?.aal === "aal2",
  };
}
