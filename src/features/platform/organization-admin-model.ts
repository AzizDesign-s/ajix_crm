import { z } from "zod";
import { parseListParams, type SearchParams } from "@/lib/list-params";
import { organizationProfileSchema } from "@/lib/validation/schemas";

export const organizationStatuses = [
  "active",
  "expired",
  "suspended",
  "cancelled",
  "none",
  "offboarding",
  "archived",
] as const;
const currentStates = new Set(["trialing", "active", "grace", "suspended"]);
export type OrganizationTab = "overview" | "onboarding" | "subscription" | "modules" | "billing" | "audit" | "edit";

export function organizationTab(value: string | undefined, allowed: OrganizationTab[]): OrganizationTab {
  return allowed.find((tab) => tab === value) ?? "overview";
}

export function parseOrganizations(params: SearchParams) {
  const list = parseListParams(params, {
    sortable: ["created_at", "name"],
    defaultSort: "created_at",
    filters: ["status"],
  });
  return { ...list, status: organizationStatuses.find((status) => status === list.filters.status) };
}

type SubscriptionOrder = { id: string; created_at: string; status: string };

export function latestOrganizationSubscription<T extends SubscriptionOrder>(rows: T[]): T | undefined {
  function newest(first: T, next: T): T {
    return first.created_at > next.created_at || (first.created_at === next.created_at && first.id > next.id)
      ? first
      : next;
  }
  let current: T | undefined;
  let previous: T | undefined;
  for (const row of rows) {
    if (currentStates.has(row.status)) current = current ? newest(current, row) : row;
    else previous = previous ? newest(previous, row) : row;
  }
  return current ?? previous;
}

export const organizationContactSchema = organizationProfileSchema
  .pick({
    name: true,
    industry: true,
    contact_name: true,
    contact_email: true,
    contact_phone: true,
    city: true,
    website: true,
    address: true,
  })
  .strict();

export const organizationId = z.string().uuid();

export function isEffectiveEntitlement(expiresAt: string | null, now: number) {
  return expiresAt === null || Date.parse(expiresAt) > now;
}
