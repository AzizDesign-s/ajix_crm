import { NextResponse } from "next/server";
import { buildQuotationPdf } from "@/features/quotations/pdf";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { jsonError, requestIdOf } from "@/lib/http";
import { can } from "@/lib/permissions";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const requestId = requestIdOf(request);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return jsonError(404, "not_found", "Not found", requestId);
  const resolution = await resolveWorkspace();
  if (!resolution.ok) return jsonError(resolution.status, "unauthorized", "Sign in required", requestId);
  if (!can(resolution.ctx, "quotations.read") && !can(resolution.ctx, "quotations.approve"))
    return jsonError(403, "forbidden", "Forbidden", requestId);
  const url = new URL(request.url);
  const locale = url.searchParams.get("locale") === "ar" ? "ar" : "en";
  const version = url.searchParams.get("version");
  const pdf = await buildQuotationPdf(id, locale, version && /^[0-9a-f-]{36}$/.test(version) ? version : undefined);
  if (!pdf) return jsonError(404, "not_found", "Quotation not found", requestId);
  const inline = url.searchParams.get("inline") === "1";
  return new NextResponse(new Uint8Array(pdf.buffer), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `${inline ? "inline" : "attachment"}; filename="${pdf.fileName}"`,
      "cache-control": "private, no-store",
      "x-request-id": requestId,
    },
  });
}
