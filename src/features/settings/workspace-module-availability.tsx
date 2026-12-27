import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { getTranslations } from "next-intl/server";
import { ModuleToggle } from "./components";
import { canToggleWorkspaceModule, workspaceModuleAvailability } from "./workspace-module-availability-model";

export async function WorkspaceModuleAvailability({
  data,
  locale,
  writable,
}: {
  data: unknown;
  locale: string;
  writable: boolean;
}) {
  const t = await getTranslations("workspaceModuleAvailability");
  const parsed = workspaceModuleAvailability.safeParse(data);
  if (!parsed.success) return <Alert tone="danger">{t("failed")}</Alert>;
  const rows = parsed.data;
  const name = (key: string) => {
    const item = rows.find((m) => m.key === key);
    return (locale === "ar" && item?.name_ar ? item.name_ar : item?.name) ?? key;
  };
  return (
    <Card>
      <CardHeader title={t("title")} description={t("note")} />
      <CardBody className="p-0">
        <ul className="divide-y divide-border">
          {rows.map((m) => (
            <li key={m.key} className="flex items-start gap-4 px-5 py-3">
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-sm font-medium">{name(m.key)}</p>
                <div className="flex flex-wrap gap-1.5">
                  <Badge>{t(m.category)}</Badge>
                  <Badge tone={m.available && m.entitled ? "green" : "amber"}>
                    {t(!m.available ? "unavailable" : m.entitled ? "available" : "notEntitled")}
                  </Badge>
                  <Badge tone={m.enabled ? "green" : m.configured ? "amber" : "slate"}>
                    {t(m.enabled ? "enabled" : m.configured ? "stored" : "disabled")}
                  </Badge>
                </div>
                {m.description ? (
                  <p dir="auto" className="text-xs text-muted">
                    {m.description}
                  </p>
                ) : null}
                {m.missing.length ? (
                  <p className="text-xs text-warning">{t("missing", { modules: m.missing.map(name).join(", ") })}</p>
                ) : null}
                {m.configured && m.dependents.length ? (
                  <p className="text-xs text-muted">{t("dependent", { modules: m.dependents.map(name).join(", ") })}</p>
                ) : null}
              </div>
              <ModuleToggle
                moduleKey={m.key}
                label={name(m.key)}
                active={m.configured}
                entitled={m.entitled || m.configured}
                disabled={!canToggleWorkspaceModule(m, writable)}
              />
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}
