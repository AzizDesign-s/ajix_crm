import { first, type SearchParams } from "@/lib/list-params";

export const ticketStatuses = ["open", "in_progress", "waiting_on_customer", "resolved", "closed"] as const;
export const ticketCategories = ["general", "billing", "technical", "account", "feature_request", "bug"] as const;
export const ticketPriorities = ["low", "normal", "high", "urgent"] as const;
export const ticketPageSize = 25;

function choice<T extends string>(value: string | undefined, options: readonly T[]): T | undefined {
  return options.find((option) => option === value);
}

export function supportTicketListParams(params: SearchParams) {
  const requested = Number(first(params.page));
  const page = Number.isInteger(requested) && requested >= 1 && requested <= 10000 ? requested : 1;
  return {
    page,
    from: (page - 1) * ticketPageSize,
    to: page * ticketPageSize,
    status: choice(first(params.status), ticketStatuses),
    category: choice(first(params.category), ticketCategories),
    priority: choice(first(params.priority), ticketPriorities),
  };
}

export function supportTicketListHref(params: ReturnType<typeof supportTicketListParams>, page = params.page) {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.category) query.set("category", params.category);
  if (params.priority) query.set("priority", params.priority);
  if (page > 1) query.set("page", String(page));
  return "/app/support" + (query.size ? "?" + query.toString() : "");
}

/** A link may prefill the new-ticket category only when the list is filtered to the same one. */
export function supportDraftCategory(requested: string | undefined, category: string | null | undefined) {
  return (["billing", "feature_request", "bug"] as const).find((c) => c === requested && c === category) ?? "general";
}
