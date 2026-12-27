import { isSupabaseConfigured } from "@/config/env";
import { homeDestination } from "@/features/auth/access-routing";
import { createClient } from "@/lib/supabase/server";
import { go } from "@/lib/auth/redirect";
import { getAccessSummary } from "@/lib/auth/session";

export default async function Home() {
  if (!isSupabaseConfigured()) return go("/login");
  const summary = await getAccessSummary();
  if (!summary) return go("/login");
  return go(await homeDestination(summary, async () => (await createClient()).rpc("discover_restricted_workspaces")));
}
