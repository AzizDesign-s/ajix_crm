"use server";

import { revalidatePath } from "next/cache";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getAccessSummary } from "@/lib/auth/session";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { securityPolicyInput } from "./security-policy-model";

export async function saveSecurityPolicy(input: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!ctx.role.is_superuser || !canWrite(ctx, "settings.manage") || (await getAccessSummary())?.aal !== "aal2")
      throw new ActionError("Only a verified workspace administrator can change this.", "forbidden");
    const { twoFactor, days } = parseInput(securityPolicyInput, input);
    unwrap(
      await (
        await createClient()
      ).rpc("workspace_security_policy", {
        p_org: ctx.organization.id,
        p_operation: "save",
        p_two_factor: twoFactor,
        p_days: days,
      }),
      "securityPolicy",
    );
    revalidatePath("/[locale]/app/security", "page");
    return undefined;
  });
}
