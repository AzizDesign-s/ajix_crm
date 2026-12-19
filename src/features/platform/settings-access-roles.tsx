import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { accessRoleText, settingsAccessCopy } from "./settings-access-copy";

/** Read-only inventory; staff role mutation remains under its existing permission gate. */
export default async function SettingsAccessRoles({ locale }: { locale: string }) {
  await requirePlatform();
  const [tn, t] = await Promise.all([getTranslations("nav"), getTranslations("admin")]);
  const copy = settingsAccessCopy(locale);
  const supabase = await createClient();
  const [roles, grants, perms] = await Promise.all([
    supabase.from("platform_roles").select("id, key, name, description, is_system").order("name"),
    supabase.from("platform_role_permissions").select("role_id, permission_key").order("permission_key"),
    supabase.from("platform_permissions").select("key, description"),
  ]);
  const error = roles.error || grants.error || perms.error;
  const details = new Map((perms.data ?? []).map((permission) => [permission.key, permission.description]));
  return (
    <section className="space-y-4" aria-labelledby="access-role-heading">
      <div>
        <h2 id="access-role-heading" className="text-base font-semibold">
          {tn("platformRoles")}
        </h2>
        <p className="mt-1 text-sm text-muted">{t("rolesReadOnly")}</p>
      </div>
      {error ? (
        <Card>
          <ErrorState
            title={copy.error}
            action={
              <Link href="/admin/settings?tab=roles" className={buttonClass("outline")}>
                {copy.retry}
              </Link>
            }
          />
        </Card>
      ) : !(roles.data ?? []).length ? (
        <Card>
          <EmptyState title={copy.noRoles} />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {(roles.data ?? []).map((role) => {
            const text = accessRoleText(role, locale);
            const permissions = (grants.data ?? []).filter((grant) => grant.role_id === role.id);
            return (
              <Card key={role.id}>
                <CardHeader
                  title={text.name}
                  description={text.description}
                  actions={role.is_system ? <Badge>{copy.system}</Badge> : undefined}
                />
                <CardBody className="flex flex-wrap gap-1.5">
                  {permissions.length ? (
                    permissions.map((grant) => (
                      <Badge
                        key={grant.permission_key}
                        tone={grant.permission_key === "platform.all" ? "violet" : "slate"}
                        title={details.get(grant.permission_key) ?? undefined}
                      >
                        <bdi>{grant.permission_key}</bdi>
                      </Badge>
                    ))
                  ) : (
                    <p className="text-sm text-muted">{copy.noPermissions}</p>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
