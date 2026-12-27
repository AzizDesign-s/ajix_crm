import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { workspaceHiddenNoticeFilter, workspaceOptionalNotices } from "./workspace-inbox-display-model";

export const readWorkspaceInboxDisplay = cache(async (organizationId: string) => {
  const db = await createClient();
  const result = await db.rpc("workspace_inbox_filter", { p_org: organizationId });
  const raw: unknown = result.error ? null : result.data;
  const hidden = Array.isArray(raw) ? workspaceOptionalNotices.filter((type) => raw.includes(type)) : [];
  return { hidden, excludedTypes: workspaceHiddenNoticeFilter(raw), unavailable: Boolean(result.error) };
});
