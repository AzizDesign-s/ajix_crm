import { getTranslations } from "next-intl/server";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PlatformInviteForm, PlatformUserControls } from "@/features/platform/components";
import { requirePlatform } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("platformUsers") };
}

export default async function PlatformUsersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const access = await requirePlatform("platform_users.manage");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const [{ data: users }, { data: roles }, { data: invites }] = await Promise.all([
    supabase
      .from("platform_users")
      .select("user_id, role_id, status, mfa_required, last_seen_at, created_at")
      .order("created_at"),
    supabase.from("platform_roles").select("id, key, name").order("name"),
    supabase
      .from("invitations")
      .select("id, email, status, expires_at, platform_role_id")
      .eq("kind", "platform")
      .eq("status", "pending"),
  ]);
  const ids = (users ?? []).map((u) => u.user_id);
  const { data: profiles } = ids.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", ids)
    : { data: [] };
  const profile = new Map((profiles ?? []).map((p) => [p.id, p]));
  const roleOptions = (roles ?? [])
    .filter((r) => r.key !== "super_admin" || access.permissions.includes("platform.all"))
    .map((r) => ({ value: r.id, label: r.name }));
  const roleName = new Map((roles ?? []).map((r) => [r.id, r.name]));
  return (
    <>
      <PageHeader title={tn("platformUsers")} />
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <Card>
            <ul className="divide-y divide-border">
              {(users ?? []).map((u) => {
                const p = profile.get(u.user_id);
                return (
                  <li key={u.user_id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        {p?.full_name ?? p?.email} <StatusBadge status={u.status} label={u.status} />
                      </p>
                      <p className="text-xs text-muted">
                        {p?.email} · {roleName.get(u.role_id)} · {formatDateTime(u.last_seen_at, locale)}
                      </p>
                    </div>
                    <PlatformUserControls
                      userId={u.user_id}
                      roleId={u.role_id}
                      status={u.status}
                      mfaRequired={u.mfa_required}
                      roles={roleOptions}
                      isSelf={u.user_id === access.userId}
                    />
                  </li>
                );
              })}
            </ul>
          </Card>
          {(invites ?? []).length ? (
            <Card>
              <CardHeader title={tc("open")} />
              <ul className="divide-y divide-border text-sm">
                {(invites ?? []).map((i) => (
                  <li key={i.id} className="flex justify-between px-5 py-2">
                    <span>
                      {i.email} <Badge>{roleName.get(i.platform_role_id ?? "")}</Badge>
                    </span>
                    <span className="text-xs text-muted">{formatDate(i.expires_at, locale)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
        <PlatformInviteForm roles={roleOptions} />
      </div>
    </>
  );
}
