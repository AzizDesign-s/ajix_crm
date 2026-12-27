import { go } from "@/lib/auth/redirect";
import { getWorkspace } from "@/lib/auth/workspace";
import { landingRoutes, resolveLandingKey } from "@/features/profile/workspace-landing-model";
import { readWorkspaceLanding } from "@/features/profile/workspace-landing-server";

export default async function WorkspaceLandingPage() {
  const ctx = await getWorkspace();
  const { key } = await readWorkspaceLanding(ctx.organization.id);
  return go(landingRoutes[resolveLandingKey(key, ctx)].href);
}
