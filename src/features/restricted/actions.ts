"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
const input = z.object({
  org: z.uuid(),
  task: z.uuid(),
  expected: z.enum(["open", "in_progress"]),
  status: z.enum(["in_progress", "completed"]),
});
export async function updateRestrictedTask(raw: unknown): Promise<"updated" | "conflict" | "unavailable"> {
  const p = input.safeParse(raw);
  if (!p.success) return "unavailable";
  try {
    const db = await createClient();
    const r = await db.rpc("set_workspace_lite_task_status", {
      p_org: p.data.org,
      p_task: p.data.task,
      p_expected: p.data.expected,
      p_status: p.data.status,
    });
    return !r.error && r.data === "updated"
      ? "updated"
      : !r.error && r.data === "conflict"
        ? "conflict"
        : "unavailable";
  } catch {
    return "unavailable";
  }
}
