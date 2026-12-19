import { z } from "zod";

const count = z.number().int().nonnegative();

export const organizationOnboardingSnapshot = z.object({
  modules: z.object({ system: count, additional: count }).nullable(),
  activeOwners: count.nullable(),
  invites: z.object({ pending: count, accepted: count, expired: count, revoked: count }).nullable(),
});

export type OrganizationOnboardingSnapshot = z.infer<typeof organizationOnboardingSnapshot>;
type Subscription = { status: string; trial_ends_at: string | null };

export function subscriptionReadiness(subscription: Subscription | undefined, now = Date.now()) {
  if (!subscription) return "empty";
  if (subscription.status === "active") return "ready";
  if (subscription.status !== "trialing") return "blocked";
  if (subscription.trial_ends_at && Date.parse(subscription.trial_ends_at) <= now) return "trialEnded";
  return "ready";
}

export function inviteReadiness(invites: OrganizationOnboardingSnapshot["invites"]) {
  if (invites === null) return "unavailable";
  if (invites.pending > 0) return "pending";
  if (invites.accepted > 0) return "accepted";
  if (invites.expired > 0 || invites.revoked > 0) return "inactive";
  return "empty";
}
