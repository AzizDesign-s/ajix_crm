import { isSupabaseConfigured } from "@/config/env";
import { go } from "@/lib/auth/redirect";
import { getAccessSummary } from "@/lib/auth/session";

export default async function Home() {
  if (!isSupabaseConfigured()) return go("/login");
  const summary = await getAccessSummary();
  if (!summary) return go("/login");
  if (summary.organizations.some((o) => o.membership_status === "active")) return go("/app");
  if (summary.platform?.status === "active") return go("/admin");
  return go("/unauthorized?reason=no_workspace");
}
