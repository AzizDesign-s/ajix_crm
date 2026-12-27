"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
const schema = z.object({ id: z.uuid(), audience: z.enum(["internal", "workspace"]), confirmed: z.literal(true) });
export async function updateHelpAudience(input: unknown) {
  const data = schema.safeParse(input);
  if (!data.success) return "invalid" as const;
  const db = await createClient();
  const result = await db.rpc("platform_help_set_audience", {
    p_id: data.data.id,
    p_audience: data.data.audience,
    p_confirm: true,
  });
  if (result.error) return "unavailable" as const;
  return z.enum(["updated", "unchanged", "unavailable"]).safeParse(result.data).data ?? ("unavailable" as const);
}
