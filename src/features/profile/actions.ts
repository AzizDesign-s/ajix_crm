"use server";

import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { passwordSchema, profileSchema } from "@/lib/validation/schemas";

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

export async function changePassword(input: unknown) {
  return runAction(async () => {
    const data = parseInput(passwordSchema, input);
    const supabase = await createClient();
    const { error } = await supabase.auth.updateUser({ password: data.password });
    if (error)
      throw new ActionError(
        error.code === "same_password"
          ? "Choose a password you have not used before."
          : "Password could not be changed. Sign in again and retry.",
        "password",
      );
    return undefined;
  }, "Password changed");
}

export async function signOutAllSessions() {
  return runAction(async () => {
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: "global" });
    return undefined;
  }, "Signed out everywhere");
}
