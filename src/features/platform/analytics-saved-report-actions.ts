"use server";

import { requirePlatformAction } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { savedAnalyticsState } from "./analytics-saved-report-model";

export async function syncAnalyticsSavedReports(input?: unknown) {
  try {
    await requirePlatformAction("analytics.read");
    const change = input === undefined ? undefined : savedAnalyticsState.safeParse(input);
    if (change && !change.success) return { state: "error" } as const;
    const db = await createClient();
    const { data, error } = change
      ? await db.rpc("save_platform_analytics_reports", {
          p_revision: change.data.revision,
          p_reports: change.data.reports,
        })
      : await db.rpc("read_platform_analytics_reports");
    if (!change && (error?.code === "42883" || error?.code === "PGRST202")) return { state: "unconfigured" } as const;
    if (error) return { state: error.code === "40001" ? "conflict" : "error" } as const;
    const state = savedAnalyticsState.safeParse(data);
    return state.success ? ({ state: "ready", data: state.data } as const) : ({ state: "error" } as const);
  } catch {
    return { state: "error" } as const;
  }
}
