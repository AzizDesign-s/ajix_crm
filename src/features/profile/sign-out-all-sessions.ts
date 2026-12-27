"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import type { ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const currentIdentity = z.object({ sub: z.uuid(), session_id: z.uuid(), aal: z.enum(["aal1", "aal2"]) });

/** Explicit self-only global sign-out. No service client, arbitrary target, or automation side effect. */
export async function signOutAllSessions(confirmed: unknown): Promise<ActionResult> {
  const t = await getTranslations("profileAllSessions");
  const fail = (key: "confirmationRequired" | "identity" | "requestFailed" | "couldNotVerify", code: string) => ({
    ok: false as const,
    error: t(key),
    code,
  });
  if (confirmed !== true) return fail("confirmationRequired", "confirmation_required");
  try {
    const { auth } = await createClient();
    const before = await auth.getClaims();
    const identity = currentIdentity.safeParse(before.data?.claims);
    if (before.error || !identity.success) return fail("identity", "unauthenticated");
    const user = await auth.getUser();
    if (user.error || user.data.user?.id !== identity.data.sub) return fail("identity", "unauthenticated");
    const result = await auth.signOut({ scope: "global" });
    if (result.error) return fail("requestFailed", "signout_failed");
    const current = await auth.getSession();
    if (current.error || current.data.session !== null) return fail("couldNotVerify", "session_unverified");
    return { ok: true, data: undefined, message: t("requested") };
  } catch {
    return fail("couldNotVerify", "session_unverified");
  }
}
