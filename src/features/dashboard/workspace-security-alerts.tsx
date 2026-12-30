import { getTranslations } from "next-intl/server";
import { ShieldAlert } from "lucide-react";
import { LaterMessage } from "@/components/shared/later-message";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import type { WorkspaceContext } from "@/lib/permissions";
import { dashboardSecurityAccess, dashboardSecurityAlerts } from "./workspace-security-alerts-model";
/** What needs attention now, or null when nothing does. */
export async function loadSecurityAlerts(ctx: WorkspaceContext, assurance: unknown) {
  const access = dashboardSecurityAccess(ctx);
  if (!access.dashboard) return null;
  const db = access.support || access.mfa ? await createClient() : null;
  const [support, mfa] = await Promise.all([
    access.support && db
      ? db
          .from("support_access_grants")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", ctx.organization.id)
          .eq("status", "pending")
      : null,
    access.mfa && db ? db.rpc("workspace_employee_mfa_review", { p_org: ctx.organization.id, p_member: null }) : null,
  ]);
  const model = dashboardSecurityAlerts(
    access,
    assurance,
    support?.error ? null : support?.count,
    mfa?.error ? null : mfa?.data,
  );
  return !model || model.clear ? null : model;
}

export async function WorkspaceSecurityAlerts({
  alerts,
  scope,
}: {
  alerts: NonNullable<Awaited<ReturnType<typeof loadSecurityAlerts>>>;
  scope: string;
}) {
  const t = await getTranslations("workspaceSecurityAlerts");
  // The person's own sign-in comes first, because that is the one they can fix right now.
  const own = alerts.session === "aal1";
  const details = [
    alerts.supportCount ? t("support", { count: alerts.supportCount }) : null,
    alerts.mfaCount ? t("mfa", { count: alerts.mfaCount }) : null,
    !own && alerts.session === "unknown" ? t("unknownSession") : null,
    // Those checks need two-step sign-in, which is what the message already asks for.
    !own && alerts.unavailable ? t("unavailable") : null,
  ].filter((line): line is string => Boolean(line));
  return (
    <LaterMessage storageKey={"ajix-security-later:" + scope} later={t("later")} label={t("title")}>
      <ShieldAlert className="size-5 shrink-0 text-warning" aria-hidden />
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="text-sm font-semibold">{own ? t("turnOn") : t("title")}</h2>
        {own ? <p className="text-13 text-muted">{t("turnOnHint")}</p> : null}
        {!own || details.length ? (
          <ul className="space-y-1 text-13 text-muted">
            {details.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : null}
      </div>
      <Link href={own ? "/app/profile#security" : "/app/security"} className={buttonClass("primary", "sm")}>
        {own ? t("turnOnButton") : t("review")}
      </Link>
    </LaterMessage>
  );
}
