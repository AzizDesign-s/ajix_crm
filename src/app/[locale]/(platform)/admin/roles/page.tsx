import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requirePlatform } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("platformRoles") };
}

/** Read-only view of the seeded platform roles and their permissions. */
export default async function PlatformRolesPage() {
  await requirePlatform();
  const tn = await getTranslations("nav");
  const t = await getTranslations("admin");
  const supabase = await createClient();
  const [{ data: roles }, { data: grants }, { data: perms }] = await Promise.all([
    supabase.from("platform_roles").select("id, key, name, description, is_system").order("name"),
    supabase.from("platform_role_permissions").select("role_id, permission_key"),
    supabase.from("platform_permissions").select("key, description"),
  ]);
  const desc = new Map((perms ?? []).map((p) => [p.key, p.description]));
  return (
    <>
      <PageHeader title={tn("platformRoles")} description={t("rolesReadOnly")} />
      <div className="grid gap-4 lg:grid-cols-2">
        {(roles ?? []).map((r) => (
          <Card key={r.id}>
            <CardHeader
              title={r.name}
              description={r.description ?? undefined}
              actions={r.is_system ? <Badge>system</Badge> : undefined}
            />
            <CardBody className="flex flex-wrap gap-1.5">
              {(grants ?? [])
                .filter((g) => g.role_id === r.id)
                .map((g) => (
                  <Badge
                    key={g.permission_key}
                    tone={g.permission_key === "platform.all" ? "violet" : "slate"}
                    title={desc.get(g.permission_key) ?? undefined}
                  >
                    {g.permission_key}
                  </Badge>
                ))}
            </CardBody>
          </Card>
        ))}
      </div>
    </>
  );
}
