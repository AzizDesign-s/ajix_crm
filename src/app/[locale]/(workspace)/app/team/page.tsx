import { UsersRound } from "lucide-react";
import { WorkspaceAdminHeader } from "../workspace-admin-header";
import { getTranslations } from "next-intl/server";
import { Card, CardHeader } from "@/components/ui/card";

import { getMembers } from "@/features/crm/lookups";
import {
  InviteButton,
  MembersTable,
  RevokeInvitationButton,
  TeamsManager,
  type MemberRow,
} from "@/features/team/components";
import { requirePermission } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("team");
  return { title: t("title") };
}

export default async function TeamPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const ctx = await requirePermission("team.read");
  const t = await getTranslations("team");
  const orgId = ctx.organization.id;
  const supabase = await createClient();
  const canManage = canWrite(ctx, "team.manage");
  const [members, { data: memberships }, { data: roles }, { data: teams }, invitations] = await Promise.all([
    getMembers(orgId),
    supabase
      .from("organization_memberships")
      .select("id, user_id, role_id, team_id, status, joined_at, job_title")
      .eq("organization_id", orgId),
    supabase
      .from("organization_roles")
      .select("id, name, rank, is_superuser")
      .eq("organization_id", orgId)
      .order("rank", { ascending: false }),
    supabase.from("teams").select("id, name, description, leader_id").eq("organization_id", orgId).order("name"),
    canManage
      ? supabase
          .from("invitations")
          .select("id, email, status, expires_at, role_id")
          .eq("organization_id", orgId)
          .eq("status", "pending")
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);
  const roleById = new Map((roles ?? []).map((r) => [r.id, r]));
  const teamById = new Map((teams ?? []).map((tm) => [tm.id, tm.name]));
  const memberById = new Map(members.map((m) => [m.user_id, m]));
  const myRank = ctx.role.is_superuser ? 1000 : ctx.role.rank;
  const rows: MemberRow[] = (memberships ?? []).map((m) => {
    const p = memberById.get(m.user_id);
    const role = roleById.get(m.role_id);
    return {
      membership_id: m.id,
      user_id: m.user_id,
      name: p?.name ?? "—",
      email: p?.email ?? "",
      role_id: m.role_id,
      role_name: role?.name ?? "—",
      team_id: m.team_id,
      team_name: m.team_id ? (teamById.get(m.team_id) ?? null) : null,
      status: m.status,
      joined_at: m.joined_at,
      job_title: m.job_title,
      manageable: canManage && m.user_id !== ctx.userId && (role?.rank ?? 0) < myRank,
    };
  });
  const assignableRoles = (roles ?? [])
    .filter((r) => ctx.role.is_superuser || r.rank < ctx.role.rank)
    .map((r) => ({ value: r.id, label: r.name }));
  const teamOptions = (teams ?? []).map((tm) => ({ value: tm.id, label: tm.name }));
  const activeMembers = members.filter((m) => m.status === "active").map((m) => ({ value: m.user_id, label: m.name }));
  const seats = ctx.subscription?.user_limit
    ? t("seats", { used: ctx.subscription.seats_used, limit: ctx.subscription.user_limit })
    : t("seatsUnlimited", { used: ctx.subscription?.seats_used ?? rows.length });

  return (
    <>
      <WorkspaceAdminHeader
        icon={<UsersRound />}
        title={t("title")}
        description={seats}
        actions={
          canManage ? (
            <InviteButton roles={assignableRoles} teams={teamOptions} disabled={ctx.accessLevel !== "write"} />
          ) : undefined
        }
      />
      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          <Card className="min-w-0 overflow-hidden">
            <CardHeader title={t("members")} />
            <MembersTable members={rows} roles={assignableRoles} teams={teamOptions} activeMembers={activeMembers} />
          </Card>
          {canManage ? (
            <Card>
              <CardHeader title={t("invitations")} />
              <ul className="divide-y divide-border">
                {(invitations.data ?? []).length === 0 ? (
                  <li className="px-5 py-6 text-center text-sm text-muted">—</li>
                ) : null}
                {(invitations.data ?? []).map(
                  (i: { id: string; email: string; expires_at: string; role_id: string }) => (
                    <li key={i.id} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate" dir="ltr">
                          {i.email}
                        </span>
                        <span className="text-xs text-muted">
                          {roleById.get(i.role_id)?.name} · {t("expires")} {formatDate(i.expires_at, locale)}
                        </span>
                      </span>
                      <RevokeInvitationButton id={i.id} />
                    </li>
                  ),
                )}
              </ul>
            </Card>
          ) : null}
        </div>
        <Card>
          <CardHeader title={t("teams")} />
          <TeamsManager
            teams={(teams ?? []).map((tm) => ({ ...tm, count: rows.filter((r) => r.team_id === tm.id).length }))}
            members={activeMembers}
            canManage={canManage}
          />
        </Card>
      </div>
    </>
  );
}
