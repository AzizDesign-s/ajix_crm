import { z } from "zod";
import { parseListParams, type SearchParams } from "@/lib/list-params";

export const supportTicketStates = ["open", "in_progress", "waiting_on_customer", "resolved", "closed"] as const;
export const activeSupportStates = ["open", "in_progress", "waiting_on_customer"] as const;
export const supportPriorities = ["low", "normal", "high", "urgent"] as const;
export const supportCategories = ["general", "billing", "technical", "account", "feature_request", "bug"] as const;
export const grantStates = ["pending", "approved", "denied", "revoked", "expired"] as const;
export type SupportStatus = (typeof supportTicketStates)[number];
export type SupportPriority = (typeof supportPriorities)[number];
const scopes = ["active", "all", ...supportTicketStates] as const;

export function parseDeskList(params: SearchParams) {
  const list = parseListParams(params, {
    sortable: ["queue_rank", "updated_at", "created_at"],
    defaultSort: "queue_rank",
    filters: ["status", "priority", "category", "grant_status"],
  });
  return {
    ...list,
    status: scopes.find((value) => value === list.filters.status) ?? "active",
    priority: supportPriorities.find((value) => value === list.filters.priority),
    category: supportCategories.find((value) => value === list.filters.category),
    grantStatus: grantStates.find((value) => value === list.filters.grant_status),
  };
}

export const replySchema = z.object({
  ticketId: z.string().uuid(),
  body: z.string().trim().min(1).max(10000),
  internal: z.boolean(),
});

export const supportTicketPatchSchema = z
  .object({
    status: z.enum(supportTicketStates).optional(),
    priority: z.enum(supportPriorities).optional(),
    assigned_to: z.string().uuid().nullable().optional(),
    resolution: z.string().trim().max(2000).nullable().optional(),
  })
  .strict()
  .refine((patch) => Object.values(patch).some((value) => value !== undefined));

export function ticketStatusFields(
  next: SupportStatus | undefined,
  current: SupportStatus,
  resolvedAt: string | null,
  now: string,
) {
  if (!next || next === current) return {};
  const done = next === "resolved" || next === "closed";
  return { resolved_at: done ? (resolvedAt ?? now) : null };
}

export function isSupportId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
