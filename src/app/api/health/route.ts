import { NextResponse } from "next/server";
import { isSupabaseConfigured, publicEnv } from "@/config/env";
import { integrations } from "@/config/server-env";

export const dynamic = "force-dynamic";

/** Liveness and configuration check. Reports only booleans, never secret values. */
export async function GET() {
  let database: "ok" | "unreachable" | "not_configured" = "not_configured";
  if (isSupabaseConfigured()) {
    try {
      const res = await fetch(`${publicEnv.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/health`, {
        headers: { apikey: publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
        signal: AbortSignal.timeout(3000),
        cache: "no-store",
      });
      database = res.ok ? "ok" : "unreachable";
    } catch {
      database = "unreachable";
    }
  }
  return NextResponse.json(
    {
      status: database === "ok" ? "ok" : "degraded",
      version: process.env.npm_package_version ?? "1.0.0",
      supabase: database,
      integrations,
    },
    { status: database === "ok" ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
