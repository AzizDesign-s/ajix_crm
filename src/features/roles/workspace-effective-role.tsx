import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { permissionName } from "./access-names";
import { effectiveRolePreview } from "./workspace-effective-role-model";

export async function WorkspaceEffectiveRole({
  definition,
  moduleNames,
}: {
  definition: Parameters<typeof effectiveRolePreview>[0] | null;
  moduleNames: Record<string, string>;
}) {
  const t = await getTranslations("workspaceEffectiveRole");
  const names = await getTranslations("accessNames");
  const rows = definition ? effectiveRolePreview(definition) : null;
  const groups = new Map<string, NonNullable<typeof rows>>();
  for (const row of rows ?? []) {
    const group = groups.get(row.module) ?? [];
    group.push(row);
    groups.set(row.module, group);
  }
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody>
        <p className="mb-3 max-w-[80ch] text-13 text-muted">
          {t("license")} {t("conditions")}
        </p>
        {!rows?.length ? (
          <p role="status" className="text-sm">
            {t("unavailable")}
          </p>
        ) : (
          <div className="grid items-start gap-2 md:grid-cols-2">
            {[...groups].map(([module, entries]) => (
              <details key={module} className="min-w-0 rounded-lg border border-border open:md:col-span-2">
                <summary className="cursor-pointer rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-surface-muted">
                  {moduleNames[module] ?? module}
                  <span className="ms-2 font-normal text-muted">
                    {t("eligibleCount", { count: entries.filter((row) => row.status === "eligible").length })}
                  </span>
                </summary>
                <ul className="divide-y divide-border border-t border-border">
                  {entries.map((row) => (
                    <li key={row.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="block">{permissionName(names, row.key)}</span>
                        <code dir="ltr" className="text-2xs break-all text-subtle">
                          {row.key}
                        </code>
                      </span>
                      <span className="flex gap-2">
                        <Badge tone={row.status === "eligible" ? "green" : "slate"}>{t(row.status)}</Badge>
                        {row.scope && <Badge>{t("scope." + row.scope)}</Badge>}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
