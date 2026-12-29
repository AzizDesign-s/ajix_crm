import { ShieldAlert, ShieldCheck } from "lucide-react";
import { Figures } from "@/components/ui/figures";
import { PageHeader, SectionHeader } from "@/components/ui/page-header";
import { AccountSessions } from "@/features/profile/account-sessions";
import { SignInHistory } from "@/features/profile/sign-in-history";
import { WorkspaceSecurityPolicy } from "@/features/settings/security-policy";
import { AccessReview } from "@/features/team/access-review";
import { WorkspaceEmployeeMfaReview } from "@/features/team/workspace-employee-mfa-review";
import { getLocale, getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getAccessSummary } from "@/lib/auth/session";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import {
  currentSessionAssurance,
  workspaceSecurityAccess,
  workspaceSupportCounts,
} from "@/features/settings/workspace-security-center-model";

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
  const strong = assurance === "aal2";
  return (
    <div className="space-y-8">
      <PageHeader title={t("title")} description={t("description")} />
      <section className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-surface p-5 shadow-xs">
        <span
          aria-hidden
          className={cn(
            "grid size-12 shrink-0 place-items-center rounded-full [&_svg]:size-6",
            strong ? "bg-success-soft text-success" : "bg-warning-soft text-warning",
          )}
        >
          {strong ? <ShieldCheck /> : <ShieldAlert />}
        </span>
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-13 text-muted">{t("session")}</h2>
          <p className="text-lg leading-7 font-semibold">{t(assurance)}</p>
          <p className="text-13 text-muted">{t("sessionHint")}</p>
        </div>
        <Link href="/app/profile#security" className={buttonClass(strong ? "outline" : "primary")}>
          {t("profile")}
        </Link>
      </section>
      <section>
        <SectionHeader title={t("yourAccount")} description={t("yourAccountHint")} />
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <AccountSessions locale={locale} timezone={ctx.organization.timezone} />
          <SignInHistory locale={locale} timezone={ctx.organization.timezone} />
        </div>
      </section>
      <section>
        <SectionHeader title={t("thisWorkspace")} description={t("thisWorkspaceHint")} />
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <div className="grid min-w-0 gap-5">
            <WorkspaceSecurityPolicy ctx={ctx} locale={locale} verified={strong} />
            {access.support && (
              <Card>
                <CardHeader title={t("support")} description={t("supportHint")} />
                <CardBody className="space-y-4">
                  {!counts ? (
                    <p role="status" className="text-sm text-muted">
                      {t("countsUnavailable")}
                    </p>
                  ) : (
                    <Figures
                      items={[
                        { label: t("activeGrants"), value: t("count", { count: counts.active }) },
                        { label: t("pendingGrants"), value: t("count", { count: counts.pending }) },
                      ]}
                    />
                  )}
                  {!access.canChangeSupport && <p className="text-sm text-muted">{t("readOnly")}</p>}
                  <Link href="/app/settings/support-access" className={buttonClass("outline", "sm")}>
                    {t("reviewSupport")}
                  </Link>
                </CardBody>
              </Card>
            )}
          </div>
          <div className="grid min-w-0 gap-5">
            <WorkspaceEmployeeMfaReview ctx={ctx} />
            <AccessReview ctx={ctx} />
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
        </div>
      </section>
    </div>
  );
}
