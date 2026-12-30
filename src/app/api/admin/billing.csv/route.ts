import { NextResponse } from "next/server";
import {
  billingRegisterFilters,
  billingRegisterQuery,
  billingSearchCustomers,
} from "@/features/platform/billing-register";
import { decidePlatformAccess } from "@/lib/auth/platform-decision";
import { getAccessSummary } from "@/lib/auth/session";
import { toCsv } from "@/lib/csv";
import { jsonError, requestIdOf } from "@/lib/http";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const maxRows = 500;
const keys = ["invoice_number", "status", "total", "balance_due", "currency", "issue_date", "due_date"];

export async function GET(request: Request) {
  const requestId = requestIdOf(request);
  const decision = decidePlatformAccess(await getAccessSummary());
  if (
    decision.kind !== "allowed" ||
    !canPlatform(decision.access, "billing.read") ||
    !canPlatform(decision.access, "billing.manage")
  )
    return jsonError(403, "forbidden", "Forbidden", requestId);
  const input = new URL(request.url).searchParams;
  if (["q", "field", "status", "order", "aging"].some((key) => input.getAll(key).length > 1))
    return jsonError(400, "invalid_filter", "Invalid billing filters", requestId);
  const canSearchOrg = canPlatform(decision.access, "organizations.read");
  if (!canSearchOrg && input.get("field") === "organization")
    return jsonError(403, "forbidden", "Forbidden", requestId);
  const filters = billingRegisterFilters(Object.fromEntries(input), canSearchOrg, new Date());
  if ((input.get("status") && !filters.status) || (input.get("aging") && !filters.aging))
    return jsonError(400, "invalid_filter", "Invalid billing filters", requestId);
  const db = await createClient();
  const customers = await billingSearchCustomers(db, filters);
  const { data, count, error } = await billingRegisterQuery(db, filters, false, customers).range(0, maxRows - 1);
  if (error || !data || count === null)
    return jsonError(500, "failed", "Could not build the billing export", requestId);
  if (count > maxRows || count !== data.length)
    return jsonError(422, "export_limit", "Narrow the filters to export at most 500 invoices", requestId);
  return new NextResponse(
    toCsv(
      keys.map((key) => ({ key, label: key })),
      data as unknown as Record<string, unknown>[],
    ),
    {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="ajix-billing-register.csv"',
        "cache-control": "private, no-store",
      },
    },
  );
}
