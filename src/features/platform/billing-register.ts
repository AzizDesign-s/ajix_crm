import "server-only";
import { escapeSearch, first, parseListParams, type SearchParams } from "@/lib/list-params";
import type { SupabaseServerClient } from "@/lib/supabase/server";
import { invoiceAging } from "./billing-aging";

export const invoiceStatuses = ["draft", "issued", "partially_paid", "paid", "overdue", "void"] as const;

export function billingRegisterFilters(raw: SearchParams, canSearchOrg: boolean, now: Date) {
  const list = parseListParams(raw, {
    sortable: ["issue_date", "due_date", "balance_due"],
    defaultSort: "issue_date",
    filters: ["status", "aging"],
  });
  const order = first(raw.order);
  return {
    list,
    order: order === "due" || order === "balance" ? order : "issued",
    byOrg: canSearchOrg && first(raw.field) === "organization",
    status: invoiceStatuses.find((s) => s === list.filters.status),
    aging: invoiceAging(list.filters.aging, now),
  } as const;
}

export function billingRegisterQuery(
  db: SupabaseServerClient,
  { list, order, byOrg, status, aging }: ReturnType<typeof billingRegisterFilters>,
  includeOrg: boolean,
) {
  const relation = byOrg && list.q ? ",organizations!inner(name)" : includeOrg ? ",organizations(name)" : "";
  let query = db
    .from("billing_invoices")
    .select("id,invoice_number,status,total,balance_due,currency,issue_date,due_date" + relation, { count: "exact" })
    .order(order === "due" ? "due_date" : order === "balance" ? "balance_due" : "issue_date", {
      ascending: order === "due",
    })
    .order("id");
  if (status) query = query.eq("status", status);
  if (aging) {
    query = query.in("status", ["issued", "partially_paid", "overdue"]).gt("balance_due", 0);
    if (aging.start) query = query.gte("due_date", aging.start);
    if (aging.end) query = query.lte("due_date", aging.end);
  }
  if (list.q) query = query.ilike(byOrg ? "organizations.name" : "invoice_number", "%" + escapeSearch(list.q) + "%");
  return query;
}
