import { z } from "zod";
import { first, type SearchParams } from "@/lib/list-params";
import { quotaProgress } from "@/features/platform/platform-usage";

export const subscriptionHistoryPageSize = 20;
export const maxSubscriptionHistoryPage = 10000;

export function subscriptionHistoryPage(params: SearchParams) {
  const raw = first(params.historyPage);
  const page =
    typeof raw === "string" && /^\d{1,5}$/.test(raw)
      ? Math.max(1, Math.min(maxSubscriptionHistoryPage, Number(raw)))
      : 1;
  const from = (page - 1) * subscriptionHistoryPageSize;
  return { page, from, to: from + subscriptionHistoryPageSize - 1 };
}

export function subscriptionHistoryNavigation(page: number, total: number | null) {
  if (total === null || !Number.isSafeInteger(total) || total < 0) return null;
  const pages = Math.max(1, Math.ceil(total / subscriptionHistoryPageSize));
  return { pages, previous: page > 1, next: page < Math.min(pages, maxSubscriptionHistoryPage), outside: page > pages };
}

export function workspaceBillingCycle(value: unknown) {
  return value === "monthly" || value === "annual" || value === "custom" ? value : null;
}

export function workspaceStorageProgress(storage: { used: number; limit: number | null } | null) {
  if (!storage || !Number.isSafeInteger(storage.used) || storage.used < 0) return null;
  if (storage.limit === null || !Number.isSafeInteger(storage.limit) || storage.limit <= 0) return null;
  const progress = quotaProgress(storage.used, storage.limit);
  if (!progress) return null;
  return {
    ...progress,
    limit: storage.limit,
    used: storage.used,
    remaining: Math.max(0, storage.limit - storage.used),
  };
}

/** Interpret restricted billing's already-authorized aggregate storage fields. */
export function billingStorageQuota(used: unknown, limitMb: unknown) {
  if (typeof used !== "number" || !Number.isSafeInteger(used) || used < 0) return null;
  if (limitMb === null) return { used, limit: null };
  if (typeof limitMb !== "number" || !Number.isSafeInteger(limitMb) || limitMb <= 0) return null;
  const limit = limitMb * 1048576;
  return Number.isSafeInteger(limit) ? { used, limit } : null;
}

export const subscriptionHistorySnapshot = z.strictObject({
  total: z.int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  rows: z
    .array(
      z.object({
        id: z.uuid(),
        event: z.string().min(1).max(200),
        to_status: z.enum(["trialing", "active", "grace", "suspended", "expired", "cancelled"]).nullable(),
        created_at: z.iso.datetime({ offset: true }),
      }),
    )
    .max(subscriptionHistoryPageSize),
});
const historyEvents = [
  "activated",
  "trial_started",
  "scheduled_change_applied",
  "period_ended",
  "grace_expired",
  "extend_trial",
  "convert_trial",
  "renew",
  "change_package",
  "cancel_scheduled_change",
  "update_limits",
  "suspend",
  "reactivate",
  "expire",
  "cancel",
  "new_subscription",
] as const;
export function historyEventKey(event: string) {
  return historyEvents.find((key) => key === event) ?? null;
}
