import "server-only";
import { headers } from "next/headers";
import { integrations } from "@/config/server-env";
import { createAdminClient } from "@/lib/supabase/admin";
import { logger } from "@/lib/logger";

const memory = new Map<string, { count: number; reset: number }>();

/**
 * Fixed-window rate limiter. Uses the PostgreSQL-backed counter when the
 * service role is configured (works across serverless instances), otherwise
 * falls back to a per-instance in-memory window.
 */
export async function rateLimit(bucket: string, max: number, windowSeconds: number): Promise<boolean> {
  if (integrations.serviceRole) {
    try {
      const admin = createAdminClient();
      const { data, error } = await admin.rpc("hit_rate_limit", {
        p_bucket: bucket,
        p_window_seconds: windowSeconds,
        p_max: max,
      });
      if (!error) return Boolean(data);
      logger.warn("rate limit rpc failed", { error: error.message });
    } catch (error) {
      logger.warn("rate limit unavailable", { error: String(error) });
    }
  }
  const now = Date.now();
  const entry = memory.get(bucket);
  if (!entry || entry.reset < now) {
    memory.set(bucket, { count: 1, reset: now + windowSeconds * 1000 });
    return true;
  }
  entry.count += 1;
  return entry.count <= max;
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

export function ipFromRequest(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}
