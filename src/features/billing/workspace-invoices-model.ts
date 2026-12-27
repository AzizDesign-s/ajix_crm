import { z } from "zod";
import type { SearchParams } from "@/lib/list-params";
export const issuedInvoiceStatuses = ["issued", "partially_paid", "paid", "overdue", "void"] as const;
const day = z.iso.date();
export function workspaceInvoiceFilters(params: SearchParams) {
  const status = z.enum(issuedInvoiceStatuses).safeParse(params.status);
  const from = day.safeParse(params.from),
    to = day.safeParse(params.to);
  const invoice = z.uuid().safeParse(params.invoice);
  return {
    status: status.data,
    from: from.data,
    to: to.data,
    invoice: invoice.data,
    invalidDate: Boolean(
      (params.from && !from.success) || (params.to && !to.success) || (from.data && to.data && from.data > to.data),
    ),
    invalidInvoice: params.invoice !== undefined && !invoice.success,
  };
}
export type InvoicePdfScope = { kind: "platform" } | { kind: "workspace"; organizationId: string };
export function invoicePdfScope(
  platformAuthorized: boolean,
  workspaceExplicit: boolean,
  workspaceOrg: string | null,
): InvoicePdfScope | null {
  if (platformAuthorized && !workspaceExplicit) return { kind: "platform" };
  return workspaceOrg ? { kind: "workspace", organizationId: workspaceOrg } : null;
}
