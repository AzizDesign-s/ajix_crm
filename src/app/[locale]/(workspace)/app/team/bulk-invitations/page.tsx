import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { workspaceInviteShortcut } from "@/features/team/workspace-invite-shortcut-model";
import { getTranslations } from "next-intl/server";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { WorkspaceBulkInvitationForm } from "@/features/team/workspace-bulk-invitation-form";
import { go } from "@/lib/auth/redirect";
import { getAccessSummary } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/workspace";
import { scopeOf } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("workspaceBulkInvitation");
  return { title: t("title") };
}

export default async function WorkspaceBulkInvitationPage() {
  const ctx = await requirePermission("team.manage", { write: true });
  const scope = scopeOf(ctx, "team.manage");
  if (!workspaceInviteShortcut(ctx, (await getAccessSummary())?.aal)) return go("/unauthorized");
  const t = await getTranslations("workspaceBulkInvitation");
  const db = await createClient();
  const org = ctx.organization.id;
  const lockedTeam = scope === "team" ? ctx.membership.team_id : null;
  const allTeams = db.from("teams").select("id,name").eq("organization_id", org).is("archived_at", null).order("name");
  const teamQuery = lockedTeam ? allTeams.eq("id", lockedTeam) : allTeams;
  const [roles, teams] = await Promise.all([
    db
      .from("organization_roles")
      .select("id,name,rank")
      .eq("organization_id", org)
      .eq("is_superuser", false)
      .is("archived_at", null)
      .order("rank", { ascending: false })
      .order("name"),
    teamQuery,
  ]);
  const roleOptions = (roles.data ?? [])
    .filter((r) => ctx.role.is_superuser || r.rank < ctx.role.rank)
    .map((r) => ({ value: r.id, label: r.name }));
  const teamOptions = (teams.data ?? []).map((team) => ({ value: team.id, label: team.name }));
  return (
    <OptimusCreateFrame title={t("title")} description={t("description")} buddy={roleOptions.length > 0}>
      {roles.error || teams.error ? (
        <ErrorState title={t("previewError")} />
      ) : !roleOptions.length || (lockedTeam && !teamOptions.length) ? (
        <EmptyState title={t("noOptions")} />
      ) : (
        <WorkspaceBulkInvitationForm roles={roleOptions} teams={teamOptions} lockedTeam={lockedTeam} />
      )}
    </OptimusCreateFrame>
  );
}
