"use server";

import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { can, canWrite } from "@/lib/permissions";
import { z } from "zod";

export async function taskSubtasks(task: string, operation: "list" | "search" | "link" | "unlink", input?: string) {
  const access = await resolveWorkspace();
  if (
    !access.ok ||
    !can(access.ctx, "activities.read") ||
    !z.uuid().safeParse(task).success ||
    (operation !== "list" && !canWrite(access.ctx, "activities.update"))
  )
    return { status: "unavailable" } as const;
  const db = await createClient();
  const { data, error } = await db.rpc("workspace_task_subtasks", {
    p_org: access.ctx.organization.id,
    p_parent: task,
    p_operation: operation,
    ...(operation === "search" ? { p_search: input } : {}),
    ...(operation === "link" || operation === "unlink" ? { p_child: input } : {}),
  });
  const rows = z
    .array(
      z.object({ id: z.uuid(), subject: z.string(), removable: z.boolean().optional(), done: z.boolean().optional() }),
    )
    .max(20);
  const result = z
    .discriminatedUnion("status", [
      z.object({ status: z.literal("listed"), can_edit: z.boolean(), rows }),
      z.object({ status: z.literal("matches"), rows }),
      z.object({ status: z.enum(["saved", "conflict", "invalid"]) }),
    ])
    .safeParse(data);
  if (!error && result.success && result.data.status === "listed" && result.data.rows.length) {
    // The function already refused anyone who may not see a task's status.
    const { data: states } = await db
      .from("activities")
      .select("id, status")
      .eq("organization_id", access.ctx.organization.id)
      .in(
        "id",
        result.data.rows.map(({ id }) => id),
      );
    const done = new Set((states ?? []).filter(({ status }) => status === "completed").map(({ id }) => id));
    return { ...result.data, rows: result.data.rows.map((row) => ({ ...row, done: done.has(row.id) })) };
  }
  return !error && result.success
    ? result.data
    : ({ status: error?.code === "40001" ? "conflict" : "unavailable" } as const);
}
