"use server";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { finishedSetupSteps } from "./workspace-setup-finished";
import type { ActionResult } from "@/lib/errors";

const input = z.object({
  step: z.enum(["profile", "branding", "business", "sales", "team", "import", "integrations", "review"]),
  state: z.enum(["reviewed", "skipped", "pending"]),
});
export async function saveWorkspaceSetup(value: unknown): Promise<ActionResult<undefined>> {
  const t = await getTranslations("workspaceSetup");
  const parsed = input.safeParse(value);
  if (!parsed.success) return { ok: false, code: "validation", error: t("failure") };
  const ctx = await getWorkspace();
  if (!canWrite(ctx, "settings.manage")) return { ok: false, code: "forbidden", error: t("failure") };
  const db = await createClient();
  // The final review needs the two required steps on record, so write down the ones that finished by themselves.
  if (parsed.data.step === "review" && parsed.data.state === "reviewed") {
    const finished = await finishedSetupSteps(ctx);
    for (const step of ["profile", "business"])
      if (finished.has(step))
        await db.rpc("save_workspace_setup_step", { p_org: ctx.organization.id, p_step: step, p_state: "reviewed" });
  }
  const { error } = await db.rpc("save_workspace_setup_step", {
    p_org: ctx.organization.id,
    p_step: parsed.data.step,
    p_state: parsed.data.state,
  });
  return error ? { ok: false, code: "rule", error: t("failure") } : { ok: true, data: undefined, message: t("saved") };
}
