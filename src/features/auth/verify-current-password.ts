import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/config/env";
import { ActionError } from "@/lib/actions";
import { rateLimit } from "@/lib/security/rate-limit";

/**
 * Proves the caller knows the account's current password. A separate, unsaved client is used so the
 * visitor's own session and two-factor level never change; its temporary session is closed at once.
 */
export async function verifyCurrentPassword(userId: string, email: string, password: string) {
  if (!(await rateLimit(`password-check:${userId}`, 8, 900)))
    throw new ActionError("Too many attempts. Please wait and try again.", "rate_limited");
  const { auth } = createClient(publicEnv.NEXT_PUBLIC_SUPABASE_URL!, publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const { data, error } = await auth.signInWithPassword({ email, password });
  if (error?.code === "invalid_credentials")
    throw new ActionError("Your current password is incorrect.", "wrong_current", { current: "Incorrect password" });
  if (error || data.user?.id !== userId)
    throw new ActionError("Password could not be changed. Try again.", "update_failed");
  await auth.signOut({ scope: "local" });
}
