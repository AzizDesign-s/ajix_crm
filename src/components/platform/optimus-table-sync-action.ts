"use server";

import { requirePlatformAction } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { optimusSyncTable, optimusTablePermission, optimusTableSyncState } from "./optimus-table-sync-model";

export async function syncOptimusTable(area: unknown, input?: unknown) {
  try {
    const table = optimusSyncTable.safeParse(area);
    if (!table.success) return { state: "error" } as const;
    await requirePlatformAction(optimusTablePermission[table.data]);
    const shape = optimusTableSyncState(table.data);
    const patch = input === undefined ? undefined : shape.safeParse(input);
    if (patch && !patch.success) return { state: "error" } as const;
    const db = await createClient();
    const { data, error } = patch
      ? await db.rpc("save_optimus_table_layout", {
          p_table: table.data,
          p_revision: patch.data.revision,
          p_layout: patch.data.layout,
        })
      : await db.rpc("read_optimus_table_layout", { p_table: table.data });
    if (!patch && (error?.code === "PGRST202" || error?.code === "42883")) return { state: "unconfigured" } as const;
    if (error) return { state: error.code === "40001" ? "conflict" : "error" } as const;
    const value = shape.safeParse(data);
    return value.success ? ({ state: "ready", data: value.data } as const) : ({ state: "error" } as const);
  } catch {
    return { state: "error" } as const;
  }
}
