import { NextResponse } from "next/server";
import { invoiceDesign } from "@/features/billing/invoice-design-model";
import { quotationContentVisible } from "@/features/quotations/pdf-model";
import { buildSalesInvoicePdf } from "@/features/sales-invoices/pdf";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { jsonError, requestIdOf } from "@/lib/http";
import { can } from "@/lib/permissions";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const requestId = requestIdOf(request);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return jsonError(404, "not_found", "Not found", requestId);
  const workspace = await resolveWorkspace();
  if (!workspace.ok) return jsonError(workspace.status, "unauthorized", "Sign in required", requestId);
  const { ctx } = workspace;
  if ((!can(ctx, "quotations.read") && !can(ctx, "quotations.approve")) || !quotationContentVisible(ctx))
    return jsonError(403, "forbidden", "Forbidden", requestId);
  const options = new URL(request.url).searchParams;
  const locale = options.get("locale") === "ar" ? "ar" : "en";
  const pdf = await buildSalesInvoicePdf(ctx, id, locale, invoiceDesign(options.get("design"))).catch(() => undefined);
  if (pdf === undefined)
    return jsonError(503, "invoice_unavailable", "Could not load the complete invoice. Please try again.", requestId);
  if (!pdf) return jsonError(404, "not_found", "Invoice not found", requestId);
  return new NextResponse(new Uint8Array(pdf.buffer), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `${options.get("view") === "1" ? "inline" : "attachment"}; filename="${pdf.fileName}"`,
      "cache-control": "private, no-store",
      "x-request-id": requestId,
    },
  });
}
