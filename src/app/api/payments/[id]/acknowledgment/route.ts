import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { jsonError, requestIdOf } from "@/lib/http";
import { acknowledgmentData } from "@/features/billing/payment-acknowledgment-model";
import { renderPaymentAcknowledgment } from "@/features/billing/payment-acknowledgment-pdf";
export const runtime = "nodejs";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const requestId = requestIdOf(request);
  const missing = () =>
    jsonError(404, "not_found", "Payment acknowledgment is unavailable.", requestId, {
      "cache-control": "private, no-store",
    });
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return missing();
  const query = new URL(request.url).searchParams;
  const db = await createClient();
  let result;
  if (query.has("source")) {
    if (query.getAll("source").length !== 1 || query.get("source") !== "restricted") return missing();
    const scoped = z.object({ organization: z.uuid(), subscription: z.uuid(), invoice: z.uuid() }).safeParse({
      organization: query.get("organization"),
      subscription: query.get("subscription"),
      invoice: query.get("invoice"),
    });
    if (!scoped.success || ["organization", "subscription", "invoice"].some((key) => query.getAll(key).length !== 1))
      return missing();
    result = await db.rpc("restricted_billing_payment_acknowledgment", {
      p_org: scoped.data.organization,
      p_subscription: scoped.data.subscription,
      p_invoice: scoped.data.invoice,
      p_payment: id.data,
    });
  } else {
    const workspace = await resolveWorkspace();
    if (!workspace.ok || !can(workspace.ctx, "settings.manage")) return missing();
    result = await db.rpc("workspace_payment_acknowledgment", {
      p_org: workspace.ctx.organization.id,
      p_payment: id.data,
    });
  }
  if (result.error?.code === "42501" || (!result.error && result.data === null)) return missing();
  const data = acknowledgmentData.safeParse(result.data);
  if (result.error || !data.success)
    return jsonError(503, "acknowledgment_unavailable", "Payment acknowledgment is unavailable.", requestId, {
      "cache-control": "private, no-store",
    });
  const locale = query.get("locale") === "ar" ? "ar" : "en";
  const pdf = await renderPaymentAcknowledgment(data.data, locale).catch(() => null);
  if (!pdf)
    return jsonError(503, "acknowledgment_unavailable", "Payment acknowledgment is unavailable.", requestId, {
      "cache-control": "private, no-store",
    });
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": 'attachment; filename="payment-acknowledgment-' + id.data.slice(0, 8) + '.pdf"',
      "cache-control": "private, no-store",
      "x-request-id": requestId,
    },
  });
}
