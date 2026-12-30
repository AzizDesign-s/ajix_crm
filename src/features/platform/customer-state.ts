import type { SupabaseServerClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";

/** What the customer can really do, combining the organization's own status and its latest subscription. */
export const customerStates = [
  "active",
  "trialing",
  "grace",
  "expired",
  "suspended",
  "cancelled",
  "none",
  "offboarding",
  "archived",
] as const;
export type CustomerState = (typeof customerStates)[number];
/** These customers can use the CRM today. */
export const usableCustomerStates = ["active", "trialing", "grace"] as const;

const labels: Record<CustomerState, [string, string]> = {
  active: ["Active", "نشط"],
  trialing: ["On trial", "فترة تجريبية"],
  grace: ["Payment due (grace)", "بانتظار الدفع (مهلة)"],
  expired: ["Expired", "منتهي"],
  suspended: ["Suspended", "معلّق"],
  cancelled: ["Cancelled", "ملغى"],
  none: ["No subscription", "بدون اشتراك"],
  offboarding: ["Leaving", "قيد المغادرة"],
  archived: ["Archived", "مؤرشف"],
};
export function customerStateLabel(state: CustomerState, locale: string) {
  return labels[state][locale === "ar" ? 1 : 0];
}
export function customerState(value: unknown): CustomerState | null {
  return customerStates.find((state) => state === value) ?? null;
}

type Dates = {
  status: string;
  current_period_end?: string | null;
  trial_ends_at?: string | null;
  grace_ends_at?: string | null;
  suspended_at?: string | null;
  cancelled_at?: string | null;
  updated_at?: string | null;
};
/** The date that matters for a subscription in this state, with a label that says what it is. */
export function subscriptionKeyDate(
  sub: Dates,
  locale: string,
): { label: string; value: string; ended: boolean } | null {
  const ar = locale === "ar";
  const pick = (value: string | null | undefined, en: string, arabic: string, ended = false) =>
    value ? { label: ar ? arabic : en, value: formatDate(value, locale), ended } : null;
  if (sub.status === "cancelled")
    return pick(sub.cancelled_at ?? sub.current_period_end, "Cancelled on", "أُلغي في", true);
  if (sub.status === "suspended") return pick(sub.suspended_at, "Suspended on", "عُلّق في", true);
  if (sub.status === "expired") {
    // Ended early by staff: the planned date is still ahead, so the day it was changed is the real one.
    const planned = sub.grace_ends_at ?? sub.trial_ends_at ?? sub.current_period_end;
    const early = planned && sub.updated_at && Date.parse(planned) > Date.parse(sub.updated_at);
    return pick(early ? sub.updated_at : planned, "Ended on", "انتهى في", true);
  }
  if (sub.status === "trialing") return pick(sub.trial_ends_at, "Trial ends", "تنتهي التجربة");
  if (sub.status === "grace") return pick(sub.grace_ends_at, "Grace ends", "تنتهي المهلة");
  return pick(sub.current_period_end, "Period ends", "تنتهي الفترة");
}

/** Customers whose name contains the text, used to search other lists by customer. */
export async function organizationIdsByName(db: SupabaseServerClient, pattern: string) {
  const { data } = await db
    .from("organizations")
    .select("id")
    .ilike("name", "%" + pattern + "%")
    .limit(100);
  return (data ?? []).map((row) => row.id as string);
}
