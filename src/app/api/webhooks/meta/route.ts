import { NextResponse } from "next/server";
import { integrations, serverEnv } from "@/config/server-env";
import { jsonError, requestIdOf } from "@/lib/http";
import { logger } from "@/lib/logger";
import { decryptSecret } from "@/lib/security/crypto";
import { mapMetaFieldData, parseMetaLeadPayload, safeEqual, verifyMetaSignature } from "@/lib/security/webhook";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Meta webhook verification handshake. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!integrations.meta) return jsonError(503, "not_configured", "Meta integration is not configured");
  if (
    url.searchParams.get("hub.mode") === "subscribe" &&
    safeEqual(url.searchParams.get("hub.verify_token"), serverEnv.META_WEBHOOK_VERIFY_TOKEN)
  ) {
    return new NextResponse(url.searchParams.get("hub.challenge") ?? "", { headers: { "content-type": "text/plain" } });
  }
  return jsonError(403, "forbidden", "Verification failed");
}

/**
 * Lead Ads delivery: verify X-Hub-Signature-256 over the raw body, record each
 * leadgen event idempotently, fetch the lead from the Graph API using the
 * page's encrypted token, and create the CRM lead.
 */
export async function POST(request: Request) {
  const requestId = requestIdOf(request);
  if (!integrations.meta || !integrations.serviceRole || !integrations.encryption) {
    return jsonError(503, "not_configured", "Meta integration is not configured", requestId);
  }
  const raw = await request.text();
  if (raw.length > 1_000_000) return jsonError(413, "too_large", "Payload too large", requestId);
  if (!verifyMetaSignature(raw, request.headers.get("x-hub-signature-256"), serverEnv.META_APP_SECRET!)) {
    logger.warn("meta webhook rejected: bad signature", { requestId });
    return jsonError(401, "invalid_signature", "Invalid signature", requestId);
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return jsonError(400, "invalid_json", "Invalid JSON", requestId);
  }
  const admin = createAdminClient();
  const changes = parseMetaLeadPayload(payload).slice(0, 50);
  let created = 0;
  for (const change of changes) {
    const { data: reg, error } = await admin.rpc("register_meta_lead_event", {
      p_event_id: change.leadgenId,
      p_page_id: change.pageId,
      p_form_id: change.formId ?? "",
      p_payload: change,
    });
    if (error) {
      logger.error("meta event registration failed", { requestId, error: error.message });
      continue;
    }
    const r = reg as {
      duplicate: boolean;
      connected?: boolean;
      event_id?: string;
      connection_id?: string;
      token?: string;
    };
    if (r.duplicate || !r.connected || !r.event_id || !r.connection_id || !r.token) continue;
    try {
      const token = decryptSecret(r.token);
      const res = await fetch(
        `https://graph.facebook.com/${serverEnv.META_GRAPH_API_VERSION}/${encodeURIComponent(change.leadgenId)}?fields=field_data,created_time,ad_id,form_id`,
        {
          headers: { authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (!res.ok) throw new Error(`Graph API responded ${res.status}`);
      const lead = (await res.json()) as { field_data?: { name: string; values?: string[] }[] };
      const mapped = mapMetaFieldData(lead.field_data ?? []);
      const extra = Object.entries(mapped.extra)
        .map(([k, v]) => `${k}: ${v}`)
        .join("\n");
      const data = {
        ...mapped,
        message: extra || undefined,
        utm: { source: "meta", ad_id: change.adId, form_id: change.formId, campaign_id: change.campaignId },
      };
      const { error: completeError } = await admin.rpc("complete_meta_lead_event", {
        p_event: r.event_id,
        p_connection: r.connection_id,
        p_leadgen_id: change.leadgenId,
        p_data: data,
      });
      if (completeError) throw new Error(completeError.message);
      created += 1;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      logger.error("meta lead ingestion failed", { requestId, leadgenId: change.leadgenId, error: message });
      await admin.rpc("complete_meta_lead_event", {
        p_event: r.event_id,
        p_connection: r.connection_id,
        p_leadgen_id: change.leadgenId,
        p_data: {},
        p_error: message,
      });
    }
  }
  return NextResponse.json({ received: changes.length, created }, { headers: { "x-request-id": requestId } });
}
