"use server";

import { passwordUpdateCode } from "@/features/auth/password-error-model";
import { verifyCurrentPassword } from "@/features/auth/verify-current-password";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { changePasswordSchema, profileSchema } from "@/lib/validation/schemas";

export async function saveProfile(input: Record<string, unknown>) {
  return runAction(async () => {
    const summary = await getAccessSummary();
    if (!summary) throw new ActionError("Your session has expired.", "unauthenticated");
    const data = parseInput(profileSchema, input);
    const supabase = await createClient();
    unwrap(await supabase.from("profiles").update(data).eq("id", summary.user_id).select("id").single(), "saveProfile");
    return undefined;
  }, "Profile saved");
}

const themeSchema = profileSchema.pick({ theme: true });

/** Keeps the theme on the account, so the next device can start with it. */
export async function saveProfileTheme(theme: string) {
  return runAction(async () => {
    const summary = await getAccessSummary();
    if (!summary) throw new ActionError("Your session has expired.", "unauthenticated");
    const data = parseInput(themeSchema, { theme });
    const supabase = await createClient();
    unwrap(
      await supabase.from("profiles").update(data).eq("id", summary.user_id).select("id").single(),
      "saveProfileTheme",
    );
    return undefined;
  }, "Profile saved");
}

export async function changePassword(input: unknown) {
  return runAction(async () => {
    const data = parseInput(changePasswordSchema, input);
    const supabase = await createClient();
    const { data: session } = await supabase.auth.getUser();
    if (!session.user?.email) throw new ActionError("Your session has expired.", "unauthenticated");
    await verifyCurrentPassword(session.user.id, session.user.email, data.current);
    const { error } = await supabase.auth.updateUser({ password: data.password });
    if (error)
      throw new ActionError(
        error.code === "same_password"
          ? "Choose a password you have not used before."
          : "Password could not be changed. Sign in again and retry.",
        passwordUpdateCode(error.code),
      );
    return undefined;
  }, "Password changed");
}
