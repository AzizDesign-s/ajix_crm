import { getTranslations } from "next-intl/server";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { canWrite, scopeOf, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";
import { invitationHistory } from "./workspace-invitation-history-model";

export async function WorkspaceInvitationHistory({
  ctx,
  verified,
  locale,
  roles,
}: {
  ctx: WorkspaceContext;
  verified: boolean;
  locale: string;
  roles: ReadonlyMap<string, { name: string }>;
}) {
  // Invitation history is only displayed to MFA-verified organization-wide team administrators.
  // The current authenticated client and existing database RLS remain authoritative.
  if (!verified || !canWrite(ctx, "team.manage") || scopeOf(ctx, "team.manage") !== "all") return null;
  const t = await getTranslations("workspaceInvitationHistory");
  const db = await createClient();
  const result = await db
    .from("invitations")
    .select("id,email,status,expires_at,created_at,role_id")
    .eq("organization_id", ctx.organization.id)
    .eq("kind", "organization")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(25);
  const history = result.error ? null : invitationHistory(result.data, new Date());
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      {history === null ? (
        <p role="alert" className="px-5 py-4 text-sm text-muted">
          {t("unavailable")}
        </p>
      ) : history.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted">{t("empty")}</p>
      ) : (
        <ul className="divide-y divide-border">
          {history.map((row) => (
            <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 px-5 py-3 text-sm">
              <div className="min-w-0">
                <span className="block truncate" dir="ltr">
                  {row.email}
                </span>
                <p className="text-xs text-muted">
                  {roles.get(row.role_id)?.name ?? t("unavailableRole")} ·{" "}
                  {t("created", { date: formatDate(row.created_at, locale) })}
                </p>
                <p className="text-xs text-muted">{t("expiry", { date: formatDate(row.expires_at, locale) })}</p>
              </div>
              <StatusBadge status={row.displayStatus} label={t(row.displayStatus)} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
