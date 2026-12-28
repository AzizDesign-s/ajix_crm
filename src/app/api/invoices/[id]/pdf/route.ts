import { NextResponse } from "next/server";
import { buildInvoicePdf } from "@/features/billing/invoice-pdf";
import { invoiceDesign } from "@/features/billing/invoice-design-model";
import { invoicePdfScope } from "@/features/billing/workspace-invoices-model";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { can } from "@/lib/permissions";
import { getAccessSummary } from "@/lib/auth/session";
import { jsonError, requestIdOf } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const requestId = requestIdOf(request);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return jsonError(404, "not_found", "Not found", requestId);
  const summary = await getAccessSummary();
  if (!summary) return jsonError(401, "unauthorized", "Sign in required", requestId);
  const platform = summary.platform;
  const platformAuthorized = Boolean(
    platform?.status === "active" &&
    (!platform.mfa_required || summary.aal === "aal2") &&
    platform.permissions.some((p) => p === "platform.all" || p === "billing.read"),
  );
  const workspaceExplicit = new URL(request.url).searchParams.get("workspace") === "1";
  const workspace = !platformAuthorized || workspaceExplicit ? await resolveWorkspace() : null;
  const scope = invoicePdfScope(
    platformAuthorized,
    workspaceExplicit,
    workspace?.ok && can(workspace.ctx, "settings.manage") ? workspace.ctx.organization.id : null,
  );
  if (!scope) return jsonError(404, "not_found", "Invoice not found", requestId);
  const options = new URL(request.url).searchParams;
  const locale = options.get("locale") === "ar" ? "ar" : "en";
  // Explicit workspace scope still applies to dual-role callers.
  const pdf = await buildInvoicePdf(id, locale, scope, invoiceDesign(options.get("design"))).catch(() => undefined);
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
