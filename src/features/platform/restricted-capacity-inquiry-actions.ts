"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const request = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("submit"),
    organization: z.uuid(),
    subscription: z.uuid(),
    version: z.uuid(),
    license: z.enum(["lite", "billing"]),
    quantity: z.number().int().min(1).max(100000),
  }),
  z.object({ intent: z.literal("cancel"), organization: z.uuid(), request: z.uuid() }),
  z.object({
    intent: z.enum(["reviewed", "declined"]),
    organization: z.uuid(),
    subscription: z.uuid(),
    request: z.uuid(),
  }),
]);
const status = z.enum(["requested", "duplicate", "cancelled", "reviewed", "declined", "not_pending", "conflict"]);

export async function updateRestrictedCapacityInquiry(input: unknown) {
  const parsed = request.safeParse(input);
  if (!parsed.success) return "invalid" as const;
  const p = parsed.data;
  const db = await createClient();
  const result =
    p.intent === "submit"
      ? await db.rpc("request_workspace_restricted_capacity", {
          p_org: p.organization,
          p_subscription: p.subscription,
          p_version: p.version,
          p_license: p.license,
          p_total: p.quantity,
        })
      : p.intent === "cancel"
        ? await db.rpc("cancel_workspace_restricted_capacity", { p_org: p.organization, p_request: p.request })
        : await db.rpc("review_workspace_restricted_capacity", {
            p_org: p.organization,
            p_subscription: p.subscription,
            p_request: p.request,
            p_outcome: p.intent,
          });
  if (result.error) {
    if (result.error.code === "42501") return "forbidden" as const;
    if (result.error.code === "22023") return "invalid" as const;
    if (result.error.code === "40001") return "conflict" as const;
    return "unavailable" as const;
  }
  return status.safeParse(result.data).data ?? ("unavailable" as const);
}
