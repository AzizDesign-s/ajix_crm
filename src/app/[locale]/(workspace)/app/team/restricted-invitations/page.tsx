import { UsersRound } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/feedback";
import { RestrictedLinkManagementEditor } from "@/features/platform/restricted-link-management-editor";
import {
  restrictedLinkCopy,
  workspaceRestrictedLinkManagement,
} from "@/features/platform/restricted-link-management-model";
import { Link } from "@/i18n/navigation";
import { go } from "@/lib/auth/redirect";
import { getAccessSummary } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/workspace";
import { can, scopeOf } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { WorkspaceAdminHeader } from "../../workspace-admin-header";

export default async function WorkspaceRestrictedInvitationPage({ params }: { params: Promise<{ locale: string }> }) {
  const ctx = await requirePermission("team.manage", { write: true });
  const { locale } = await params;
  if (!ctx.role.is_superuser || !can(ctx, "team.read") || scopeOf(ctx, "team.manage") !== "all")
    return go("/unauthorized");
  const t = restrictedLinkCopy(locale, "workspace");
  const aal = (await getAccessSummary())?.aal;
  const reply =
    aal === "aal2"
      ? await (
          await createClient()
        ).rpc("workspace_restricted_link_management_metadata", { p_org: ctx.organization.id })
      : null;
  const parsed = workspaceRestrictedLinkManagement.safeParse(reply?.data);
  const data = reply && !reply.error && parsed.success ? parsed.data : null;
  return (
    <>
      <WorkspaceAdminHeader
        icon={<UsersRound />}
        title={t.title}
        description={t.intro}
        actions={
          <Link href="/app/team" className={buttonClass("outline", "sm")}>
            {locale === "ar" ? "العودة إلى الموظفين" : "Back to employees"}
          </Link>
        }
      />
      <Card>
        <CardHeader
          title={t.title}
          description={
            locale === "ar"
              ? "يجب أن توافق AJIX أولاً على السعة ونوع الترخيص؛ لا تغير هذه الصفحة اتفاقية الاشتراك. الروابط الجديدة لحسابات موجودة فقط. تتم إدارة روابط المنصة وتغييرات العضويات المحدودة المقبولة بواسطة AJIX."
              : "AJIX must first approve and enable class capacity. This page does not change the subscription agreement. New links are for existing accounts only. Platform-issued links and accepted restricted-membership changes are managed by AJIX."
          }
        />
        {!data ? (
          <ErrorState
            title={aal !== "aal2" || reply?.error?.code === "42501" ? t.issues.forbidden : t.issues.unavailable}
          />
        ) : (
          <RestrictedLinkManagementEditor
            audience="workspace"
            organization={ctx.organization.id}
            subscription={data.subscription}
            locale={locale}
            runtimeEnabled={data.runtimeEnabled}
            data={data}
          />
        )}
      </Card>
    </>
  );
}
