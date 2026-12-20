"use server";

import { requirePlatformAction } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { isSavedViewArea, syncQuery, type SyncView } from "./saved-view-sync-model";

const permissions = {
  audit: "audit.read",
  organizations: "organizations.read",
  billing: "billing.read",
  subscriptions: "subscriptions.read",
};

export async function syncSavedViews(area: string, change?: { revision: number; views: SyncView[] }) {
  if (!isSavedViewArea(area)) return { state: "error" } as const;
  await requirePlatformAction(permissions[area]);
  if (
    change &&
    (!Number.isSafeInteger(change.revision) ||
      change.revision < 0 ||
      !Array.isArray(change.views) ||
      change.views.length > 5 ||
      change.views.some(
        (view) =>
          !view ||
          typeof view.name !== "string" ||
          !view.name.trim() ||
          view.name.length > 40 ||
          !view.filters ||
          Object.keys(view.filters).length === 0 ||
          Object.entries(view.filters).some(
            ([key, value]) =>
              typeof value !== "string" ||
              syncQuery(area, new URLSearchParams([[key, value]]).toString())[key] !== value,
          ),
      ))
  ) {
    return { state: "error" } as const;
  }
  const db = await createClient();
  const { data, error } = change
    ? await db.rpc("save_platform_list_views", { p_area: area, p_revision: change.revision, p_views: change.views })
    : await db.rpc("read_platform_list_views", { p_area: area });
  if (!change && (error?.code === "PGRST202" || error?.code === "42883")) return { state: "unconfigured" } as const;
  if (error || !data) return { state: error?.code === "40001" ? "conflict" : "error" } as const;
  return { state: "ready", data: data as { revision: number; views: SyncView[] } } as const;
}
