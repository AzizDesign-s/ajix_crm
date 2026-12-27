import "server-only";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { notificationDestination } from "./workspace-notification-model";

export async function authorizeWorkspaceNotificationLinks<T extends { link: string | null }>(
  ctx: WorkspaceContext,
  rows: T[],
) {
  const targets = rows.map((row) => notificationDestination(row.link, ctx));
  const db = await createClient();
  const tables = ["leads", "deals", "quotations", "activities", "contacts", "companies"] as const;
  const visible = new Set(
    (
      await Promise.all(
        tables.map(async (table) => {
          const ids = [...new Set(targets.flatMap((t) => (t && "table" in t && t.table === table ? [t.id] : [])))];
          if (!ids.length) return [];
          const { data, error } = await db
            .from(table)
            .select("id")
            .eq("organization_id", ctx.organization.id)
            .is("deleted_at", null)
            .in("id", ids);
          return error ? [] : (data ?? []).map((row) => table + ":" + row.id);
        }),
      )
    ).flat(),
  );
  return rows.map((row, index) => {
    const target = targets[index];
    return {
      ...row,
      link: target && (!("table" in target) || visible.has(target.table + ":" + target.id)) ? target.href : null,
    };
  });
}
