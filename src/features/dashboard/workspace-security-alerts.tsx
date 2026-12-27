import { getTranslations } from "next-intl/server";
import { ShieldAlert } from "lucide-react";
import { Card } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import type { WorkspaceContext } from "@/lib/permissions";
import { dashboardSecurityAccess, dashboardSecurityAlerts } from "./workspace-security-alerts-model";
export async function WorkspaceSecurityAlerts({ ctx, assurance }: { ctx: WorkspaceContext; assurance: unknown }) {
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
  if (!model) return null;
  const t = await getTranslations("workspaceSecurityAlerts");
  return (
    <Card className="my-4 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3" role="region" aria-label={t("title")}>
      <ShieldAlert className="size-5 shrink-0 text-muted" aria-hidden />
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="text-sm font-semibold" title={t("description")}>
          {t("title")}
        </h2>
        <ul className="space-y-1 text-sm">
          {model.session === "aal1" ? (
            <li className="text-warning">
              {t("personal")}{" "}
              <Link href="/app/profile" className="font-medium underline">
                {t("profile")}
              </Link>
            </li>
          ) : model.session === "unknown" ? (
            <li className="text-muted">{t("unknownSession")}</li>
          ) : null}
          {model.supportCount !== null && model.supportCount > 0 ? (
            <li className="text-warning">{t("support", { count: model.supportCount })}</li>
          ) : null}
          {model.mfaCount !== null && model.mfaCount > 0 ? (
            <li className="text-warning">{t("mfa", { count: model.mfaCount })}</li>
          ) : null}
          {model.unavailable ? (
            <li role="status" className="text-muted">
              {t("unavailable")}
            </li>
          ) : null}
          {model.clear ? <li className="text-muted">{t("clear")}</li> : null}
        </ul>
      </div>
      <Link href="/app/security" className={buttonClass("outline", "sm")}>
        {t("review")}
      </Link>
    </Card>
  );
}
