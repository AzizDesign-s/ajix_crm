"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({
  organizationId: z.string().uuid(),
  subscriptionId: z.string().uuid(),
  membershipId: z.string().uuid(),
  expectedLicense: z.enum(["full", "lite", "billing"]),
  next: z.enum(["full", "lite", "billing", "revoke"]),
  allowStatusUpdate: z.boolean(),
});
const submitSchema = schema.extend({
  approval: z.iso.datetime({ offset: true }).nullable(),
  confirmed: z.literal(true),
});
const previewSchema = z.object({
  status: z.enum([
    "ready",
    "unavailable",
    "launch_disabled",
    "protected_member",
    "conflict",
    "not_approved",
    "over_capacity",
    "missing_permission",
    "work_reassignment_required",
  ]),
  approval: z.iso.datetime({ offset: true }).nullable().optional(),
});

function args(input: z.infer<typeof schema>) {
  return {
    p_org: input.organizationId,
    p_subscription: input.subscriptionId,
    p_membership: input.membershipId,
    p_expected_license: input.expectedLicense,
    p_next: input.next,
    p_allow_status_update: input.allowStatusUpdate,
  };
}

export async function previewRestrictedMemberChange(input: unknown) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { status: "unavailable" } as const;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("preview_restricted_member_change", args(parsed.data));
  if (error) return { status: error.code === "42501" ? "forbidden" : "error" } as const;
  const result = previewSchema.safeParse(data);
  return result.success ? result.data : ({ status: "error" } as const);
}

export async function submitRestrictedMemberChange(input: unknown) {
  const parsed = submitSchema.safeParse(input);
  if (!parsed.success) return "unavailable" as const;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("change_restricted_workspace_license", {
    ...args(parsed.data),
    p_approval: parsed.data.approval,
    p_confirm: parsed.data.confirmed,
  });
  if (error) {
    if (error.code === "42501") return "forbidden" as const;
    if (error.code === "40001" || error.code === "55P03") return "conflict" as const;
    if (error.code === "P0001" && error.message.startsWith("Seat limit reached")) return "over_capacity" as const;
    return "error" as const;
  }
  const result = z
    .enum([
      "changed",
      "revoked",
      "unavailable",
      "launch_disabled",
      "protected_member",
      "conflict",
      "not_approved",
      "over_capacity",
      "missing_permission",
      "work_reassignment_required",
    ])
    .safeParse(data);
  return result.success ? result.data : ("error" as const);
}
