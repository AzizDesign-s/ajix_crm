import { WORKSPACE_ENTRY } from "@/features/profile/workspace-landing-model";
import { discovery } from "@/features/restricted/model";
import type { AccessSummary } from "@/lib/auth/session";

type RouteAccess = Pick<AccessSummary, "aal" | "platform" | "organizations">;
type Assurance = { currentLevel: string | null; nextLevel: string | null };
type Discover = () => PromiseLike<{ data: unknown; error: unknown }>;
const unauthorized = "/unauthorized?reason=no_workspace";

/** Where a person without an open workspace goes: a deactivated member is told so, anyone else has no membership. */
export function noWorkspacePath(organizations: { membership_status: string }[]): string {
  return organizations.some((org) => org.membership_status === "deactivated")
    ? "/suspended?reason=membership_deactivated"
    : unauthorized;
}

export function safeAuthNext(value: unknown): string | undefined {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes(String.fromCharCode(92)) ||
    [...value].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
  )
    return undefined;
  const localized = value.replace(/^\/(en|ar)(?=\/|$)/, "") || "/";
  return localized.startsWith("//") ? undefined : localized;
}

/** An administrator-requested reset link carries its details after "#", which only the browser can read. */
export const isEmailedResetLink = (params: URLSearchParams) =>
  params.get("via") === "link" &&
  !params.has("code") &&
  !params.has("error") &&
  safeAuthNext(params.get("next") ?? undefined) === "/reset-password";

/** Same-site destinations for an emailed Auth link, in the language the link was requested in. */
export function authCallbackPaths(next: string | null) {
  const target = safeAuthNext(next ?? undefined);
  const locale = target && next?.startsWith("/ar/") ? "ar" : "en";
  return {
    success: `/${locale}${target ?? "/verify-email"}`,
    failure: `/${locale}${target === "/reset-password" ? "/forgot-password?expired=1" : "/session-expired"}`,
  };
}

function normalDestination(summary: RouteAccess | null, workspaceEntry: string): string | undefined {
  // The SQL summary is Full-only; never infer a restricted entitlement from it.
  if (summary?.organizations.some((org) => org.membership_status === "active")) return workspaceEntry;
  if (summary?.platform?.status === "active") return "/admin";
  return undefined;
}

async function restrictedDestination(
  aal: string | null | undefined,
  organizations: RouteAccess["organizations"],
  discover: Discover,
): Promise<string> {
  const refused = noWorkspacePath(organizations);
  if (aal !== "aal2") return refused;
  try {
    const result = await discover();
    const list = discovery.safeParse(result.data);
    return !result.error && list.success && list.data.length > 0 ? "/restricted" : refused;
  } catch {
    return refused;
  }
}

export async function homeDestination(summary: RouteAccess, discover: Discover): Promise<string> {
  return normalDestination(summary, "/app") ?? restrictedDestination(summary.aal, summary.organizations, discover);
}

export async function signInDestination(
  summary: RouteAccess | null,
  assurance: Assurance | null,
  next: unknown,
  discover: Discover,
): Promise<string> {
  const target = safeAuthNext(next) ?? normalDestination(summary, WORKSPACE_ENTRY);
  const current = assurance?.currentLevel ?? summary?.aal;
  const needsPlatformMfa =
    summary?.platform?.status === "active" && summary.platform.mfa_required && target?.startsWith("/admin");
  if (current !== "aal2" && (assurance?.nextLevel === "aal2" || needsPlatformMfa)) {
    // Do not ask the restricted discovery RPC at AAL1. After verification, the
    // signed-in home resolves the default using the new AAL2 cookie.
    return `/mfa?next=${encodeURIComponent(target ?? "/")}`;
  }
  return target ?? (summary ? restrictedDestination(current, summary.organizations, discover) : unauthorized);
}
