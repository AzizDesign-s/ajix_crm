import "server-only";
import { createClient } from "@/lib/supabase/server";

export async function readWorkspaceLanding(orgId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("workspace_landing_preference", { p_org: orgId, p_operation: "read" });
  return { key: error ? null : data, available: !error };
}
