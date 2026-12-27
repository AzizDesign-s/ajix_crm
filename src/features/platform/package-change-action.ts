"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { results } from "./package-change-model";

const base = z.object({ organization: z.uuid(), subscription: z.uuid() });
const request = z.union([
  base.extend({
    intent: z.literal("request"),
    source: z.uuid(),
    target: z.uuid(),
    direction: z.enum(["upgrade", "downgrade"]),
  }),
  base.extend({ intent: z.enum(["cancelled", "reviewed", "declined"]), request: z.uuid() }),
]);
export async function changePackageInquiry(input: unknown) {
  const parsed = request.safeParse(input);
  if (!parsed.success) return "invalid" as const;
  const p = parsed.data;
  const db = await createClient();
  const { data, error } = await db.rpc("update_workspace_package_change", {
    p_org: p.organization,
    p_subscription: p.subscription,
    p_intent: p.intent,
    ...(p.intent === "request"
      ? { p_source: p.source, p_target: p.target, p_direction: p.direction }
      : { p_request: p.request }),
  });
  if (error)
    return error.code === "42501"
      ? ("forbidden" as const)
      : error.code === "40001"
        ? ("conflict" as const)
        : ("unavailable" as const);
  return results.safeParse(data).data ?? ("unavailable" as const);
}
