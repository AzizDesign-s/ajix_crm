"use server";

import { revalidatePath } from "next/cache";
import { workspaceOptionalNotices } from "./workspace-inbox-display-model";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

export async function saveWorkspaceInboxFilter(org: string, _prior: string, data: FormData): Promise<string> {
  const access = await resolveWorkspace();
  if (!access.ok || access.ctx.organization.id !== org) return "preferenceError";
  const hidden = workspaceOptionalNotices.filter((event) => data.get(event) === "on");
  const result = await (await createClient()).rpc("workspace_inbox_filter", { p_org: org, p_hide: hidden });
  if (result.error) return "preferenceError";
  revalidatePath("/[locale]/app", "layout");
  return "preferenceSaved";
}
