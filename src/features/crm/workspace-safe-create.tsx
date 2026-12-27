import { enterableStages } from "@/features/deals/stage-access-model";
import { closedStages } from "@/features/deals/stage-access-read";
import { getTranslations } from "next-intl/server";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { Card, CardBody } from "@/components/ui/card";
import { Alert, ErrorState } from "@/components/ui/feedback";
import { type WorkspaceContext } from "@/lib/permissions";
import { getLeadStatuses, getPipelines, localizedName } from "./lookups";
import { WorkspaceSafeCreateForm } from "./workspace-safe-create-form";
import { safeCreateFields } from "./workspace-safe-create-model";
import type { DirectoryEntity } from "./workspace-safe-directory-model";
export async function WorkspaceSafeCreate({
  ctx,
  entity,
  locale,
}: {
  ctx: WorkspaceContext;
  entity: DirectoryEntity;
  locale: string;
}) {
  const t = await getTranslations("workspaceSafeCreate");
  const nav = await getTranslations("nav");
  const fields = safeCreateFields(ctx, entity);
  const closed = entity === "deals" ? await closedStages(ctx.organization.id) : [];
  const choices =
    entity === "leads"
      ? (await getLeadStatuses(ctx.organization.id))
          .filter((s) => s.is_active && s.category !== "converted")
          .map((s) => ({ value: s.id, label: localizedName(s, locale) }))
      : entity === "deals"
        ? (await getPipelines(ctx.organization.id)).flatMap((p) =>
            enterableStages(p.stages, closed)
              .filter((s) => s.kind === "open")
              .map((s) => ({ value: p.id + ":" + s.id, label: p.name + " / " + localizedName(s, locale) })),
          )
        : entity === "products"
          ? [
              { value: "product", label: t("product") },
              { value: "service", label: t("service") },
            ]
          : [];
  return (
    <OptimusCreateFrame title={t("title", { area: nav(entity) })} description={t("note")}>
      <Card className="max-w-xl">
        <CardBody className="space-y-4">
          {fields.some((f) => f.required) && (!["leads", "deals"].includes(entity) || choices.length) ? (
            <>
              <Alert>{t("limited")}</Alert>
              <WorkspaceSafeCreateForm entity={entity} fields={fields} choices={choices} />
            </>
          ) : (
            <ErrorState title={t("unavailable")} />
          )}
        </CardBody>
      </Card>
    </OptimusCreateFrame>
  );
}
