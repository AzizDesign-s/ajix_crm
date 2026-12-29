import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { accessRoleText, permissionSummary, settingsAccessCopy } from "./settings-access-copy";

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
        <div className="gap-5 space-y-5 lg:columns-2">
          {(roles.data ?? []).map((role) => {
            const text = accessRoleText(role, locale);
            const permissions = (grants.data ?? []).filter((grant) => grant.role_id === role.id);
            return (
              <Card key={role.id} className="break-inside-avoid">
                <CardHeader
                  title={text.name}
                  description={text.description}
                  actions={role.is_system ? <Badge>{copy.system}</Badge> : undefined}
                />
                <CardBody>
                  {permissions.length ? (
                    <dl className="divide-y divide-border text-sm">
                      {permissionSummary(
                        permissions.map((grant) => grant.permission_key),
                        locale,
                      ).map(({ area, items }) => (
                        <div key={area} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0">
                          <dt className="font-medium">{area}</dt>
                          <dd className="flex flex-wrap gap-1.5">
                            {items.map((item) => (
                              <Badge
                                key={item.key}
                                tone={
                                  item.key.endsWith(".read") ? "slate" : item.key === "platform.all" ? "violet" : "blue"
                                }
                                title={details.get(item.key) ?? undefined}
                              >
                                {item.label}
                              </Badge>
                            ))}
                          </dd>
                        </div>
                      ))}
                    </dl>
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
