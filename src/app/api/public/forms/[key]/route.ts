import { NextResponse } from "next/server";
import { z } from "zod";
import { integrations } from "@/config/server-env";
import { jsonError, requestIdOf } from "@/lib/http";
import { logger } from "@/lib/logger";
import { ipFromRequest, rateLimit } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KEY = /^[A-Za-z0-9_-]{8,64}$/;
const str = (max: number) => z.string().trim().max(max).optional();
const submission = z.object({
  first_name: str(100),
  last_name: str(100),
  full_name: str(200),
  email: z.string().trim().max(254).email().optional().or(z.literal("")),
  phone: z
    .string()
    .trim()
    .max(40)
    .regex(/^[+\d\s()-]*$/)
    .optional(),
  company_name: str(160),
  job_title: str(120),
  city: str(100),
  message: str(5000),
  website_url: z.string().max(500).optional(), // honeypot — must be empty
  utm: z.record(z.string().max(40), z.string().max(200)).optional(),
});

function cors(origin: string | null, allowed: string[]): Record<string, string> {
  const ok = Boolean(origin) && (allowed.length === 0 || allowed.includes(origin!));
  return ok
    ? {
        "access-control-allow-origin": origin!,
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "content-type",
        "access-control-max-age": "600",
        vary: "Origin",
      }
    : { vary: "Origin" };
}

export async function OPTIONS(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!KEY.test(key) || !integrations.serviceRole) return new NextResponse(null, { status: 404 });
  const { data } = await createAdminClient().rpc("web_form_origins", { p_public_key: key });
  if (!data) return new NextResponse(null, { status: 404 });
  return new NextResponse(null, { status: 204, headers: cors(request.headers.get("origin"), data as string[]) });
}

export async function POST(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const requestId = requestIdOf(request);
  const { key } = await params;
  const origin = request.headers.get("origin");
  if (!KEY.test(key)) return jsonError(404, "not_found", "Form not found", requestId);
  if (!integrations.serviceRole) return jsonError(503, "not_configured", "Lead capture is not configured", requestId);
  const admin = createAdminClient();
  const { data: origins } = await admin.rpc("web_form_origins", { p_public_key: key });
  const headers = cors(origin, (origins as string[] | null) ?? []);
  if (!(await rateLimit(`form:${key}:${ipFromRequest(request)}`, 10, 600))) {
    return jsonError(429, "rate_limited", "Too many submissions. Please try again later.", requestId, {
      ...headers,
      "retry-after": "600",
    });
  }
  const type = request.headers.get("content-type") ?? "";
  let body: unknown;
  try {
    body = type.includes("application/json")
      ? await request.json()
      : Object.fromEntries((await request.formData()).entries());
  } catch {
    return jsonError(400, "invalid_body", "Invalid request body", requestId, headers);
  }
  const parsed = submission.safeParse(body);
  if (!parsed.success) return jsonError(422, "validation", "Please check the form fields.", requestId, headers);
  if (parsed.data.website_url) {
    // Honeypot filled: pretend success without storing anything.
    return NextResponse.json({ ok: true, message: "Thank you." }, { headers });
  }
  const { website_url: _hp, ...data } = parsed.data;
  void _hp;
  const { data: result, error } = await admin.rpc("capture_web_form_lead", {
    p_public_key: key,
    p_origin: origin,
    p_data: data,
  });
  if (error) {
    const known = /not available|not allowed|email address or phone/.test(error.message);
    if (!known) logger.error("web form capture failed", { requestId, error: error.message });
    return jsonError(
      known ? 400 : 500,
      known ? "rejected" : "failed",
      known ? error.message : "Submission failed",
      requestId,
      headers,
    );
  }
  return NextResponse.json(
    { ok: true, message: (result as { message: string }).message },
    { headers: { ...headers, "x-request-id": requestId } },
  );
}
