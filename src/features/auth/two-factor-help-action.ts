"use server";

import { ActionError, runAction, unwrap } from "@/lib/actions";
import { getAccessSummary } from "@/lib/auth/session";
import { rateLimit } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { twoFactorHelpResult } from "./authenticator-model";

/** Works before the second step, so it only tells administrators that help is needed. It never lowers protection. */
export async function requestTwoFactorHelp() {
  return runAction(async () => {
    const summary = await getAccessSummary();
    if (!summary) throw new ActionError("Sign in again.", "unauthenticated");
    if (!(await rateLimit(`two-factor-help:${summary.user_id}`, 5, 3600)))
      throw new ActionError("Too many requests. Try again later.", "rate_limited");
    return twoFactorHelpResult.parse(
      unwrap(await (await createClient()).rpc("request_two_factor_help"), "twoFactorHelp"),
    );
  });
}
