"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import type { ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const sessionClaims = z.object({ sub: z.uuid(), session_id: z.uuid(), aal: z.literal("aal2") });

// Uses the current signed-in client only. No admin/service client, workspace ID,
// target user ID, or caller-controlled scope is ever accepted.
export async function signOutOtherSessions(confirmed: unknown): Promise<ActionResult> {
  const t = await getTranslations("profileOtherSessions");
  const fail = (key: "confirmationRequired" | "verify" | "requestFailed" | "couldNotVerify", code: string) => ({
    ok: false as const,
    error: t(key),
    code,
  });
  if (confirmed !== true) return fail("confirmationRequired", "confirmation_required");
  try {
    const { auth } = await createClient();
    const before = await auth.getClaims();
    const session = sessionClaims.safeParse(before.data?.claims);
    if (before.error || !session.success) return fail("verify", "mfa_required");
    const user = await auth.getUser();
    if (user.error || user.data.user?.id !== session.data.sub) return fail("verify", "mfa_required");

    // Do not use runAction: this account action must never drain unrelated automation.
    const request = await auth.signOut({ scope: "others" });
    if (request.error) return fail("requestFailed", "signout_failed");
    const nextUser = await auth.getUser();
    const next = await auth.getClaims();
    const current = sessionClaims.safeParse(next.data?.claims);
    if (
      nextUser.error ||
      nextUser.data.user?.id !== session.data.sub ||
      next.error ||
      !current.success ||
      current.data.sub !== session.data.sub ||
      current.data.session_id !== session.data.session_id
    ) {
      return fail("couldNotVerify", "session_unverified");
    }
    return { ok: true, data: undefined, message: t("requested") };
  } catch {
    return fail("couldNotVerify", "session_unverified");
  }
}
