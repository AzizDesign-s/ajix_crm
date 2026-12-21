import { NextResponse } from "next/server";
import { platformStatusFromSnapshot } from "@/features/platform/platform-status-model";
import { decidePlatformAccess } from "@/lib/auth/platform-decision";
import { getAccessSummary } from "@/lib/auth/session";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const headers = { "cache-control": "private, no-store" };
  const decision = decidePlatformAccess(await getAccessSummary());
  if (
    decision.kind !== "allowed" ||
    decision.access.roleKey !== "super_admin" ||
    !canPlatform(decision.access, "integrations.read")
  ) {
    return NextResponse.json({ status: "unknown" }, { status: 403, headers });
  }

  try {
    const db = await createClient();
    const { data, error } = await db.rpc("platform_integration_health").abortSignal(AbortSignal.timeout(5000));
    return NextResponse.json({ status: platformStatusFromSnapshot(data, Boolean(error)) }, { headers });
  } catch {
    return NextResponse.json({ status: "unknown" }, { status: 503, headers });
  }
}
