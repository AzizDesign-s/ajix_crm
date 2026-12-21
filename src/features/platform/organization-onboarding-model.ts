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
  const trialEnd = Date.parse(subscription.trial_ends_at ?? "");
  if (!Number.isFinite(trialEnd)) return "blocked";
  if (trialEnd <= now) return "trialEnded";
  return "ready";
}

export function inviteReadiness(invites: OrganizationOnboardingSnapshot["invites"]) {
  if (invites === null) return "unavailable";
  if (invites.pending > 0) return "pending";
  if (invites.accepted > 0) return "accepted";
  if (invites.expired > 0 || invites.revoked > 0) return "inactive";
  return "empty";
}

type HandoverTask =
  "reviewWorkspace" | "reviewPlan" | "reviewModulesTask" | "awaitOwner" | "reviewOwner" | "verifySignals";

export function onboardingHandover(
  status: string,
  subscription: Subscription | null | undefined,
  snapshot?: OrganizationOnboardingSnapshot,
  now = Date.now(),
) {
  if (status !== "active") return { state: "outsideActive", tasks: ["reviewWorkspace"] } as const;
  const tasks: HandoverTask[] = [];
  if (subscription !== undefined && subscriptionReadiness(subscription ?? undefined, now) !== "ready") {
    tasks.push("reviewPlan");
  }
  const modules = snapshot?.modules;
  if (modules && modules.system + modules.additional === 0) tasks.push("reviewModulesTask");
  const owners = snapshot?.activeOwners;
  if (owners === 0) tasks.push(snapshot?.invites?.pending ? "awaitOwner" : "reviewOwner");
  const unknown = subscription === undefined || !modules || owners == null;
  const state = tasks.length ? "actionNeeded" : unknown ? "handoverUnknown" : "handoverReady";
  if (unknown) tasks.push("verifySignals");
  return { state, tasks } as const;
}

export type HandoverBlocker = "workspace" | "owner" | "subscription" | "tasks";
type SignoffSubscription = Subscription & { current_period_start: string | null; current_period_end: string | null };

/** Show only confirmed blockers. The sign-off RPC still checks live readiness and MFA. */
export function handoverBlockers({
  status,
  activeOwners,
  subscription,
  openTasks,
  now = Date.now(),
}: {
  status: string;
  activeOwners?: number | null;
  subscription?: SignoffSubscription | null;
  openTasks: number;
  now?: number;
}): HandoverBlocker[] {
  const blockers: HandoverBlocker[] = [];
  if (status !== "active") blockers.push("workspace");
  if (activeOwners === 0) blockers.push("owner");
  if (subscription !== undefined) {
    const start = subscription?.current_period_start ? Date.parse(subscription.current_period_start) : null;
    const end = Date.parse(
      (subscription?.status === "trialing" ? subscription.trial_ends_at : subscription?.current_period_end) ?? "",
    );
    if (
      !subscription ||
      !["active", "trialing"].includes(subscription.status) ||
      (start !== null && (!Number.isFinite(start) || start > now)) ||
      !Number.isFinite(end) ||
      end <= now
    )
      blockers.push("subscription");
  }
  if (openTasks > 0) blockers.push("tasks");
  return blockers;
}
