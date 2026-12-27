"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { getAccessSummary } from "@/lib/auth/session";
import { resolveWorkspace } from "@/lib/auth/workspace";
import type { ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const input = z.object({ membershipId: z.string().uuid(), confirmed: z.literal(true) });

export async function transferWorkspaceOwner(value: unknown): Promise<ActionResult<undefined>> {
  const t = await getTranslations("ownerTransfer");
  const denied = { ok: false, error: t("denied"), code: "forbidden" } as const;
  const parsed = input.safeParse(value);
  if (!parsed.success) return denied;
  try {
    const [summary, workspace] = await Promise.all([getAccessSummary(), resolveWorkspace()]);
    if (
      summary?.aal !== "aal2" ||
      !workspace.ok ||
      workspace.ctx.accessLevel !== "write" ||
      !workspace.ctx.role.is_superuser
    )
      return denied;
    const db = await createClient();
    const { error } = await db.rpc("transfer_workspace_owner", {
      p_org: workspace.ctx.organization.id,
      p_membership: parsed.data.membershipId,
      p_confirm: parsed.data.confirmed,
    });
    if (error) return { ok: false, error: t("failed"), code: "rule" };
    return { ok: true, data: undefined, message: t("success") };
  } catch {
    return { ok: false, error: t("failed"), code: "unknown" };
  }
}
