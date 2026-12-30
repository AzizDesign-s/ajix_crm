import "server-only";
import { escapeSearch, first, parseListParams, type SearchParams } from "@/lib/list-params";
import type { SupabaseServerClient } from "@/lib/supabase/server";
import { invoiceAging, unpaidPastDue } from "./billing-aging";
import { organizationIdsByName } from "./customer-state";

const unpaidStatuses = ["issued", "partially_paid", "overdue"];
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
    withCustomers: canSearchOrg && !first(raw.field),
    status: invoiceStatuses.find((s) => s === list.filters.status),
    aging: invoiceAging(list.filters.aging, now),
    lateBefore: unpaidPastDue(now),
  } as const;
}

/** One search box finds an invoice by its number or by the customer's name. */
export async function billingSearchCustomers(
  db: SupabaseServerClient,
  { list, withCustomers }: ReturnType<typeof billingRegisterFilters>,
) {
  return list.q && withCustomers ? organizationIdsByName(db, escapeSearch(list.q)) : [];
}

export function billingRegisterQuery(
  db: SupabaseServerClient,
  { list, order, byOrg, status, aging, lateBefore }: ReturnType<typeof billingRegisterFilters>,
  includeOrg: boolean,
  customers: readonly string[] = [],
) {
  const relation = byOrg && list.q ? ",organizations!inner(name)" : includeOrg ? ",organizations(name)" : "";
  let query = db
    .from("billing_invoices")
    .select("id,invoice_number,status,total,balance_due,currency,issue_date,due_date" + relation, { count: "exact" })
    .order(order === "due" ? "due_date" : order === "balance" ? "balance_due" : "issue_date", {
      ascending: order === "due",
    })
    .order("id");
  // "Overdue" is every unpaid invoice past its due date, also when part of it was paid. The dashboard counts the same.
  if (status === "overdue") query = query.in("status", unpaidStatuses).gt("balance_due", 0).lt("due_date", lateBefore);
  else if (status) query = query.eq("status", status);
  if (aging) {
    query = query.in("status", unpaidStatuses).gt("balance_due", 0);
    if (aging.start) query = query.gte("due_date", aging.start);
    if (aging.end) query = query.lte("due_date", aging.end);
  }
  const term = "%" + escapeSearch(list.q) + "%";
  if (list.q && customers.length)
    query = query.or("invoice_number.ilike." + term + ",organization_id.in.(" + customers.join(",") + ")");
  else if (list.q) query = query.ilike(byOrg ? "organizations.name" : "invoice_number", term);
  return query;
}
