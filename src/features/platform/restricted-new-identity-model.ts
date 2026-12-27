import { z } from "zod";

export const restrictedNewIdentityInput = z
  .strictObject({
    organization: z.uuid(),
    subscription: z.uuid(),
    version: z.uuid(),
    role: z.uuid(),
    license: z.enum(["lite", "billing"]),
    allowTasks: z.boolean(),
  })
  .refine((input) => !input.allowTasks || input.license === "lite");

const statuses = z.enum([
  "ready",
  "launch_disabled",
  "not_approved",
  "over_capacity",
  "conflict",
  "invalid_role",
  "missing_permission",
  "unavailable",
  "unsupported_class",
  "forbidden",
]);
export type RestrictedNewIdentityStatus = z.infer<typeof statuses> | "invalid";
export function restrictedNewIdentityOutcome(value: unknown) {
  const parsed = z.object({ status: statuses }).safeParse(value);
  return {
    disposition: "deferred",
    blocker: "verified_mailbox_enrollment_unavailable",
    workspaceCheck: parsed.success ? parsed.data.status : "unavailable",
    accountCreated: false,
    seatReserved: false,
    emailSent: false,
  } as const;
}
