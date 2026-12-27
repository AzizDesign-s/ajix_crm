"use server";

import { createClient as createAuthClient } from "@supabase/supabase-js";
import { z } from "zod";
import { publicEnv } from "@/config/env";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { logger } from "@/lib/logger";
import { canWrite } from "@/lib/permissions";
import { rateLimit } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { twoFactorResetInput } from "./two-factor-reset-model";

const target = z.object({ member: z.uuid() });
const recipient = z.object({ email: z.string().min(3), locale: z.enum(["en", "ar"]) });

async function supportContext(input: unknown) {
  const { member } = parseInput(target, input);
  const ctx = await getWorkspace();
  if (!canWrite(ctx, "team.manage"))
    throw new ActionError("You do not have permission to manage employee accounts.", "forbidden");
  return { ctx, member };
}

/** Asks the Auth provider to email the employee a reset link. The administrator never sees the link or a password. */
export async function sendEmployeePasswordReset(input: unknown) {
  return runAction(async () => {
    const { ctx, member } = await supportContext(input);
    if (
      !(await rateLimit(`employee-reset:${member}`, 3, 3600)) ||
      !(await rateLimit(`employee-reset-org:${ctx.organization.id}`, 30, 3600))
    )
      throw new ActionError("Too many reset emails. Try again later.", "rate_limited");
    const person = recipient.parse(
      unwrap(
        await (
          await createClient()
        ).rpc("workspace_employee_reset_recipient", { p_org: ctx.organization.id, p_member: member }),
        "employeeReset",
      ),
    );
    // A separate, unsaved client: the link must open in the employee's browser, not only in this one.
    const { auth } = createAuthClient(
      publicEnv.NEXT_PUBLIC_SUPABASE_URL!,
      publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false, flowType: "implicit" } },
    );
    const { error } = await auth.resetPasswordForEmail(person.email, {
      redirectTo: `${publicEnv.NEXT_PUBLIC_APP_URL}/api/auth/callback?next=/${person.locale}/reset-password&via=link`,
    });
    if (error) {
      logger.warn("employee password reset request failed", { code: error.code });
      throw new ActionError("The reset email could not be requested. Try again later.", "email_failed");
    }
    return undefined;
  });
}

/** Removes a lost second factor after the administrator has confirmed who is asking. */
export async function resetEmployeeTwoFactor(input: unknown) {
  return runAction(async () => {
    const { member, identity } = parseInput(twoFactorResetInput, input);
    const { ctx } = await supportContext({ member });
    const { status } = z.object({ status: z.enum(["reset", "shared", "none"]) }).parse(
      unwrap(
        await (
          await createClient()
        ).rpc("workspace_reset_employee_two_factor", {
          p_org: ctx.organization.id,
          p_member: member,
          p_identity: identity,
        }),
        "resetEmployeeTwoFactor",
      ),
    );
    if (status !== "reset") throw new ActionError("Two-factor authentication was not reset.", status);
    return undefined;
  });
}

/** Ends every session of an employee who uses only this workspace. */
export async function endEmployeeSessions(input: unknown) {
  return runAction(async () => {
    const { ctx, member } = await supportContext(input);
    const result = z
      .object({ status: z.enum(["ended", "shared"]) })
      .parse(
        unwrap(
          await (
            await createClient()
          ).rpc("workspace_end_employee_sessions", { p_org: ctx.organization.id, p_member: member }),
          "endEmployeeSessions",
        ),
      );
    if (result.status === "shared")
      throw new ActionError("This account is also used outside this workspace, so its sessions stay open.", "shared");
    return undefined;
  });
}
