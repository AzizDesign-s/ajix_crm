import "server-only";
import { headers } from "next/headers";
import type { createClient } from "@/lib/supabase/server";
import { clientIp } from "@/lib/security/rate-limit";
import { describeAgent } from "./account-session-model";

/** Adds the new session to the person's own sign-in history. Signing in never depends on this succeeding. */
export async function recordSignIn(db: Awaited<ReturnType<typeof createClient>>) {
  try {
    const ip = await clientIp();
    await db.rpc("record_my_sign_in", {
      p_device: describeAgent((await headers()).get("user-agent")),
      p_ip: ip === "unknown" ? null : ip,
    });
  } catch {
    // History is informational only.
  }
}
