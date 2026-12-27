"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import type { ActionResult } from "@/lib/errors";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const input = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("save"),
    id: z.string().uuid().nullable(),
    code: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{2,24}$/),
    name: z.string().trim().min(2).max(120),
    address: z.string().max(500),
    timezone: z.string().min(1).max(80),
    manager: z.string().uuid().nullable(),
  }),
  z.object({ kind: z.literal("archive"), id: z.string().uuid(), archived: z.boolean(), confirmed: z.literal(true) }),
  z.object({ kind: z.literal("assign"), membershipId: z.string().uuid(), branchId: z.string().uuid().nullable() }),
]);

export async function mutateWorkspaceBranch(value: unknown): Promise<ActionResult<undefined>> {
  const t = await getTranslations("workspaceBranches");
  const parsed = input.safeParse(value);
  if (!parsed.success) return { ok: false, code: "validation", error: t("invalid") };
  try {
    const workspace = await resolveWorkspace();
    if (!workspace.ok || !canWrite(workspace.ctx, "team.manage"))
      return { ok: false, code: "forbidden", error: t("denied") };
    const db = await createClient();
    const org = workspace.ctx.organization.id;
    const p = parsed.data;
    const result =
      p.kind === "save"
        ? await db.rpc("save_workspace_branch", {
            p_org: org,
            p_id: p.id,
            p_code: p.code,
            p_name: p.name,
            p_address: p.address,
            p_timezone: p.timezone,
            p_manager: p.manager,
          })
        : p.kind === "archive"
          ? await db.rpc("set_workspace_branch_archived", { p_org: org, p_id: p.id, p_archived: p.archived })
          : await db.rpc("assign_workspace_member_branch", {
              p_org: org,
              p_membership: p.membershipId,
              p_branch: p.branchId,
            });
    if (result.error)
      return { ok: false, code: "rule", error: result.error.code === "PGRST202" ? t("unavailable") : t("failed") };
    return { ok: true, data: undefined, message: t("saved") };
  } catch {
    return { ok: false, code: "unknown", error: t("failed") };
  }
}
