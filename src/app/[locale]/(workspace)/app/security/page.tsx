import { supportGrantHistoryCopy } from "@/features/support/workspace-grant-history-model";
import { AccountSessions } from "@/features/profile/account-sessions";
import { SignInHistory } from "@/features/profile/sign-in-history";
import { WorkspaceSecurityPolicy } from "@/features/settings/security-policy";
import { AccessReview } from "@/features/team/access-review";
import { WorkspaceEmployeeMfaReview } from "@/features/team/workspace-employee-mfa-review";
import { ShieldCheck } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getAccessSummary } from "@/lib/auth/session";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import {
  currentSessionAssurance,
  workspaceSecurityAccess,
  workspaceSupportCounts,
} from "@/features/settings/workspace-security-center-model";
import { WorkspaceAdminHeader } from "../workspace-admin-header";

export async function generateMetadata() {
  const t = await getTranslations("workspaceSecurityCenter");
  return { title: t("title") };
}
export default async function WorkspaceSecurityPage() {
  const ctx = await getWorkspace();
  const [summary, t, locale] = await Promise.all([
    getAccessSummary(),
    getTranslations("workspaceSecurityCenter"),
    getLocale(),
  ]);
  const access = workspaceSecurityAccess(ctx);
  const assurance = currentSessionAssurance(summary?.aal);
  const cutoff = new Date().toISOString();
  const db = access.support ? await createClient() : null;
  const counts = db
    ? workspaceSupportCounts(
        ...(await Promise.all([
          db
            .from("support_access_grants")
            .select("id", { head: true, count: "exact" })
            .eq("organization_id", ctx.organization.id)
            .eq("status", "approved")
            .gt("expires_at", cutoff),
          db
            .from("support_access_grants")
            .select("id", { head: true, count: "exact" })
            .eq("organization_id", ctx.organization.id)
            .eq("status", "pending"),
        ] as const)),
      )
    : null;
  return (
    <>
      <WorkspaceAdminHeader
        icon={<ShieldCheck />}
        title={t("title")}
        description={t("description")}
        actions={
          access.support || access.audit ? (
            <Link href="/app/security/support-history" className={buttonClass("outline", "sm")}>
              {supportGrantHistoryCopy(locale).title}
            </Link>
          ) : null
        }
      />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("session")} description={t("sessionHint")} />
          <CardBody className="space-y-4">
            <Badge tone={assurance === "aal2" ? "green" : "slate"}>{t(assurance)}</Badge>
            <Link href="/app/profile" className={buttonClass("outline", "sm")}>
              {t("profile")}
            </Link>
          </CardBody>
        </Card>
        <AccountSessions locale={locale} timezone={ctx.organization.timezone} />
        <SignInHistory locale={locale} timezone={ctx.organization.timezone} />
        <WorkspaceSecurityPolicy ctx={ctx} locale={locale} verified={assurance === "aal2"} />
        <WorkspaceEmployeeMfaReview ctx={ctx} />
        <AccessReview ctx={ctx} />
        {access.support && (
          <Card>
            <CardHeader title={t("support")} description={t("supportHint")} />
            <CardBody className="space-y-4">
              {!counts ? (
                <p role="status" className="text-sm text-muted">
                  {t("countsUnavailable")}
                </p>
              ) : (
                <dl className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-border p-3">
                    <dt className="text-sm text-muted">{t("activeGrants")}</dt>
                    <dd className="tabular mt-1 text-xl font-semibold">{t("count", { count: counts.active })}</dd>
                  </div>
                  <div className="rounded-lg border border-border p-3">
                    <dt className="text-sm text-muted">{t("pendingGrants")}</dt>
                    <dd className="tabular mt-1 text-xl font-semibold">{t("count", { count: counts.pending })}</dd>
                  </div>
                </dl>
              )}
              {!access.canChangeSupport && <p className="text-sm text-muted">{t("readOnly")}</p>}
              <Link href="/app/settings/support-access" className={buttonClass("outline", "sm")}>
                {t("reviewSupport")}
              </Link>
            </CardBody>
          </Card>
        )}
        {access.audit && (
          <Card>
            <CardHeader title={t("audit")} description={t("auditHint")} />
            <CardBody>
              <Link href="/app/settings/audit" className={buttonClass("outline", "sm")}>
                {t("openAudit")}
              </Link>
            </CardBody>
          </Card>
        )}
      </div>
    </>
  );
}
