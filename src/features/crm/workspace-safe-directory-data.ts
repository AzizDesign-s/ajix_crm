import "server-only";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { projectionResponse, type DirectoryEntity } from "./workspace-safe-directory-model";

export async function loadWorkspaceDirectory(
  ctx: WorkspaceContext,
  entity: DirectoryEntity,
  id: string | undefined,
  offset: number,
  limit: number,
  leadView: "active" | "converted" | "all" = "active",
) {
  const db = await createClient();
  const result =
    entity === "leads"
      ? await db.rpc("workspace_lead_projection_view", {
          p_view: leadView,
          p_org: ctx.organization.id,
          p_lead: id ?? null,
          p_offset: offset,
          p_limit: limit,
        })
      : await db.rpc("workspace_directory_projection", {
          p_org: ctx.organization.id,
          p_entity: entity,
          p_record: id ?? null,
          p_offset: offset,
          p_limit: limit,
        });
  return projectionResponse.safeParse(result.error ? null : result.data);
}
