import { UsersRound } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { WorkspaceTeamLeadershipForm } from "@/features/team/workspace-team-leadership-form";
import { leadershipSchema } from "@/features/team/workspace-team-leadership";
import { Link } from "@/i18n/navigation";
import { getAccessSummary } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/workspace";
import { go } from "@/lib/auth/redirect";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { WorkspaceAdminHeader } from "../../../workspace-admin-header";

export default async function TeamLeadership({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("team.manage", { write: true });
  if (!can(ctx, "team.read") || (await getAccessSummary())?.aal !== "aal2") return go("/unauthorized");
  const id = z.uuid().safeParse((await params).id);
  const result = id.success
    ? await (await createClient()).rpc("workspace_team_leadership", { p_org: ctx.organization.id, p_team: id.data })
    : null;
  const value = leadershipSchema.safeParse(result?.error ? null : result?.data);
  const t = await getTranslations("workspaceTeamLeadership");
  return (
    <>
      <WorkspaceAdminHeader
        icon={<UsersRound />}
        title={t("title")}
        description={t("description")}
        actions={
          <Link href="/app/team" className={buttonClass("outline", "sm")}>
            {t("back")}
          </Link>
        }
      />
      {value.success && id.success ? (
        <Card>
          <CardHeader title={value.data.team} />
          <CardBody>
            <WorkspaceTeamLeadershipForm data={value.data} id={id.data} />
          </CardBody>
        </Card>
      ) : (
        <ErrorState title={t("unavailable")} />
      )}
    </>
  );
}
