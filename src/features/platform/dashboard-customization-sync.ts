"use server";

import { requirePlatformAction } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { dashboardSyncInput, dashboardSyncState } from "./dashboard-customization-model";

export async function syncDashboardVisibility(input?: unknown) {
  try {
    await requirePlatformAction("dashboard.read");
    const patch = input === undefined ? undefined : dashboardSyncInput.safeParse(input);
    if (patch && !patch.success) return { state: "error" } as const;
    const db = await createClient();
    const { data, error } = patch
      ? await db.rpc("save_platform_dashboard_preferences", {
          p_revision: patch.data.revision,
          p_hidden: patch.data.hidden,
        })
      : await db.rpc("read_platform_dashboard_preferences");
    if (!patch && (error?.code === "PGRST202" || error?.code === "42883")) return { state: "unconfigured" } as const;
    if (error) return { state: error.code === "40001" ? "conflict" : "error" } as const;
    const parsed = dashboardSyncState.safeParse(data);
    return parsed.success ? ({ state: "ready", data: parsed.data } as const) : ({ state: "error" } as const);
  } catch {
    return { state: "error" } as const;
  }
}
