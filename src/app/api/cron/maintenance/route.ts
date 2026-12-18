import { NextResponse } from "next/server";
import { integrations, serverEnv } from "@/config/server-env";
import { jsonError, requestIdOf } from "@/lib/http";
import { runScheduledWork } from "@/lib/jobs/runner";
import { safeEqual } from "@/lib/security/webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Scheduled maintenance: subscription lifecycle, overdue invoices, expired
 * support grants, the automation queue and background jobs. Call with
 * `Authorization: Bearer $CRON_SECRET` (Vercel Cron sends this automatically).
 */
async function handle(request: Request) {
  const requestId = requestIdOf(request);
  if (!integrations.cron || !integrations.serviceRole)
    return jsonError(503, "not_configured", "CRON_SECRET and SUPABASE_SERVICE_ROLE_KEY are required", requestId);
  const auth = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;
  if (!safeEqual(auth, serverEnv.CRON_SECRET)) return jsonError(401, "unauthorized", "Unauthorized", requestId);
  const summary = await runScheduledWork(`cron:${requestId}`);
  return NextResponse.json({ ok: true, ...summary }, { headers: { "x-request-id": requestId } });
}

export const GET = handle;
export const POST = handle;
