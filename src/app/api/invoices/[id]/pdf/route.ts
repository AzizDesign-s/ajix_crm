import { NextResponse } from "next/server";
import { buildInvoicePdf } from "@/features/billing/invoice-pdf";
import { getAccessSummary } from "@/lib/auth/session";
import { jsonError, requestIdOf } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const requestId = requestIdOf(request);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return jsonError(404, "not_found", "Not found", requestId);
  if (!(await getAccessSummary())) return jsonError(401, "unauthorized", "Sign in required", requestId);
  const locale = new URL(request.url).searchParams.get("locale") === "ar" ? "ar" : "en";
  // Access is enforced by RLS inside buildInvoicePdf (billing staff, or customer admins for issued invoices).
  const pdf = await buildInvoicePdf(id, locale).catch(() => undefined);
  if (pdf === undefined)
    return jsonError(503, "invoice_unavailable", "Could not load the complete invoice. Please try again.", requestId);
  if (!pdf) return jsonError(404, "not_found", "Invoice not found", requestId);
  return new NextResponse(new Uint8Array(pdf.buffer), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${pdf.fileName}"`,
      "cache-control": "private, no-store",
      "x-request-id": requestId,
    },
  });
}
