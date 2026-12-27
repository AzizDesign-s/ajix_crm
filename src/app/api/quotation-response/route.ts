import { createHash } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { ipFromRequest } from "@/lib/security/rate-limit";
import { isSameOrigin } from "@/lib/security/same-origin";
import { publicEnv } from "@/config/env";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
const reply = (data: object, status = 200) => Response.json(data, { status, headers });
const schema = z
  .object({ token: z.string().regex(/^[a-f0-9]{64}$/), intent: z.enum(["preview", "accepted", "declined"]) })
  .strict();
export async function POST(request: Request) {
  if (
    request.headers.get("sec-fetch-site") !== "same-origin" ||
    !isSameOrigin(request, publicEnv.NEXT_PUBLIC_APP_URL) ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({ ok: false }, 403);
  try {
    const reader = request.body?.getReader();
    if (!reader) return reply({ ok: false }, 400);
    const decoder = new TextDecoder();
    let body = "";
    let bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 512) {
        await reader.cancel();
        return reply({ ok: false }, 413);
      }
      body += decoder.decode(value, { stream: true });
    }
    const parsed = schema.safeParse(JSON.parse(body + decoder.decode()));
    if (!parsed.success) return reply({ ok: false }, 400);
    const service = createAdminClient();
    const durable = async (bucket: string, max: number) => {
      const { data, error } = await service.rpc("hit_rate_limit", {
        p_bucket: bucket,
        p_window_seconds: 60,
        p_max: max,
      });
      return !error && data === true;
    };
    const ip = createHash("sha256").update(ipFromRequest(request).slice(0, 128)).digest("hex");
    if (!(await durable("quotation-link:global", 300)) || !(await durable("quotation-link:ip:" + ip, 12)))
      return reply({ ok: false }, 429);
    const tokenHash = createHash("sha256").update(parsed.data.token).digest("hex");
    const { data, error } = await service.rpc("redeem_quotation_response_link", {
      p_digest: tokenHash,
      p_intent: parsed.data.intent,
    });
    if (error || !data) return reply({ ok: false }, 404);
    if (parsed.data.intent !== "preview")
      return data.recorded === true ? reply({ ok: true }) : reply({ ok: false }, 409);
    const summary = z
      .object({ quote_number: z.string().max(80), version_no: z.number().int().positive() })
      .safeParse(data);
    return summary.success ? reply({ ok: true, ...summary.data }) : reply({ ok: false }, 404);
  } catch {
    return reply({ ok: false }, 400);
  }
}
