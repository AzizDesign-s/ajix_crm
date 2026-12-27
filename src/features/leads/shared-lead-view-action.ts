"use server";

import { resolveWorkspace } from "@/lib/auth/workspace";
import { can, canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { visibleWorkspaceFields } from "@/lib/workspace-list-visibility";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { sharedLeadPreset } from "./shared-lead-view-model";

export async function changeSharedLeadView(expectedOrg: string, choice: unknown) {
  const ws = await resolveWorkspace();
  const preset = sharedLeadPreset(choice);
  if (!ws.ok || (choice !== null && !preset)) return false;
  const { ctx } = ws;
  if (
    ctx.organization.id !== expectedOrg ||
    !can(ctx, "leads.read") ||
    !canWrite(ctx, "settings.manage") ||
    needsSafeDirectory(ctx) ||
    visibleWorkspaceFields(ctx, "lead", ["priority", "created_at"]).length !== 2
  )
    return false;
  const db = await createClient();
  const { error } = await db.rpc("workspace_shared_lead_view", {
    p_org: ctx.organization.id,
    p_operation: preset ? "publish" : "unpublish",
    p_preset: preset,
  });
  return !error;
}
