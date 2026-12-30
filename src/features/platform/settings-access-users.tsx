import { getTranslations } from "next-intl/server";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
import { getAccessSummary } from "@/lib/auth/session";
import { requirePlatform } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/utils";
import { PlatformInviteForm, PlatformUserControls } from "./components";
import { StaffInviteControls } from "./staff-invite-controls";
import { accessRoleText, settingsAccessCopy } from "./settings-access-copy";

export default async function SettingsAccessUsers({ locale }: { locale: string }) {
  const access = await requirePlatform("platform_users.manage");
  const mfaConfirmed = (await getAccessSummary())?.aal === "aal2";
  const tn = await getTranslations("nav");
  const copy = settingsAccessCopy(locale);
  const supabase = await createClient();
  const [users, roles, invites] = await Promise.all([
    supabase
      .from("platform_users")
      .select("user_id, role_id, status, mfa_required, last_seen_at, created_at")
      .order("created_at"),
    supabase.from("platform_roles").select("id, key, name").order("name"),
    supabase
      .from("invitations")
      .select("id, email, status, expires_at, platform_role_id")
      .eq("kind", "platform")
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .order("expires_at"),
  ]);
  const ids = (users.data ?? []).map((user) => user.user_id);
  const profiles = ids.length
    ? await supabase.from("profiles").select("id, full_name").in("id", ids)
    : { data: [], error: null };
  const profile = new Map((profiles.data ?? []).map((name) => [name.id, name.full_name]));
  const fullAccess = access.permissions.includes("platform.all");
  const roleOptions = (roles.data ?? [])
    .filter((role) => role.key !== "super_admin" || fullAccess)
    .map((role) => ({ value: role.id, label: accessRoleText(role, locale).name }));
  const roleMap = new Map((roles.data ?? []).map((role) => [role.id, role]));
  const activeSuperAdmins = (users.data ?? []).filter(
    (user) => user.status === "active" && roleMap.get(user.role_id)?.key === "super_admin",
  ).length;
  const retry = (
    <Link href="/admin/settings?tab=users" className={buttonClass("outline")}>
      {copy.retry}
    </Link>
  );

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-5">
        <Card>
          <CardHeader
            title={tn("platformUsers")}
            description={
              locale === "ar"
                ? "تغييرات الوصول تتطلب التحقق بخطوتين. إيقاف الحساب يمنع الوصول إلى المنصة، لكنه لا يلغي جلسات مزود الهوية."
                : "Access changes require two-step sign-in. Deactivation blocks platform access; it does not revoke identity-provider sessions."
            }
          />
          {users.error || roles.error || profiles.error ? (
            <ErrorState title={copy.error} action={retry} />
          ) : !(users.data ?? []).length ? (
            <EmptyState title={copy.noUsers} />
          ) : (
            <ul className="divide-y divide-border">
              {(users.data ?? []).map((user) => {
                const role = roleMap.get(user.role_id);
                const roleName = role ? accessRoleText(role, locale).name : "—";
                const isSelf = user.user_id === access.userId;
                const superAdmin = role?.key === "super_admin";
                const locked =
                  !mfaConfirmed ||
                  user.status === "invited" ||
                  isSelf ||
                  (superAdmin && (!fullAccess || (user.status === "active" && activeSuperAdmins <= 1)));
                return (
                  <li key={user.user_id} className="flex flex-wrap items-start gap-3 px-5 py-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        <span dir="auto">{profile.get(user.user_id) ?? copy.unnamed}</span>
                        <StatusBadge
                          status={user.status}
                          label={copy[user.status as "active" | "invited" | "deactivated"] ?? user.status}
                        />
                        {isSelf ? <Badge>{copy.you}</Badge> : locked ? <Badge>{copy.locked}</Badge> : null}
                      </div>
                      <p className="text-xs text-muted">
                        {roleName} · {user.mfa_required ? copy.mfaOn : copy.mfaOff}
                      </p>
                      <p className="text-xs text-muted">
                        {copy.lastSeen}: {user.last_seen_at ? formatDateTime(user.last_seen_at, locale) : copy.never}
                      </p>
                    </div>
                    {!locked ? (
                      <PlatformUserControls
                        userId={user.user_id}
                        roleId={user.role_id}
                        status={user.status}
                        mfaRequired={user.mfa_required}
                        canChangeMfa={fullAccess && !superAdmin}
                        roles={roleOptions}
                        isSelf={false}
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title={copy.pending} />
          {invites.error ? (
            <ErrorState title={copy.error} action={retry} />
          ) : !(invites.data ?? []).length ? (
            <CardBody className="text-sm text-muted">{copy.noInvites}</CardBody>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {(invites.data ?? []).map((invitation) => {
                const role = roleMap.get(invitation.platform_role_id ?? "");
                return (
                  <li key={invitation.id} className="flex flex-wrap justify-between gap-2 px-5 py-3">
                    <span>
                      <bdi>{invitation.email}</bdi> {role ? <Badge>{accessRoleText(role, locale).name}</Badge> : null}
                    </span>
                    <span className="text-xs text-muted">
                      {copy.expires}: {formatDate(invitation.expires_at, locale)}
                    </span>
                    {mfaConfirmed && (fullAccess || role?.key !== "super_admin") ? (
                      <StaffInviteControls invite={invitation.id} email={invitation.email} />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
      {roles.error ? (
        <Card>
          <ErrorState title={copy.error} action={retry} />
        </Card>
      ) : roleOptions.length ? (
        <PlatformInviteForm roles={roleOptions} />
      ) : (
        <Card>
          <EmptyState title={copy.noRoles} />
        </Card>
      )}
    </div>
  );
}
