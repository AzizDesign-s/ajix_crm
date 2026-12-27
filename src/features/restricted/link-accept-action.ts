"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const code = z
  .string()
  .max(67)
  .regex(/^rl_[0-9a-f]{64}$/);
const response = z.enum([
  "accepted",
  "unavailable",
  "conflict",
  "not_approved",
  "launch_disabled",
  "invalid_role",
  "missing_permission",
  "existing_access_or_invite",
  "over_capacity",
]);
export async function acceptRestrictedLink(raw: unknown) {
  const token = code.safeParse(raw);
  if (!token.success) return "unavailable" as const;
  const db = await createClient();
  const { data, error } = await db.rpc("accept_restricted_license_link", { p_token: token.data });
  if (error) {
    if (error.code === "42501") return "mfa_required" as const;
    if (error.code === "40001" || error.code === "55P03") return "conflict" as const;
    return "unavailable" as const;
  }
  const parsed = response.safeParse(data?.status);
  return parsed.success ? parsed.data : "unavailable";
}
