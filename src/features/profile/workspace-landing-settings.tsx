import { getTranslations } from "next-intl/server";
import { getWorkspace } from "@/lib/auth/workspace";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { WorkspaceLandingControls } from "./workspace-landing-controls";
import { availableLandingKeys, landingRoutes, resolveLandingKey } from "./workspace-landing-model";
import { readWorkspaceLanding } from "./workspace-landing-server";

export async function WorkspaceLandingSettings() {
  const [ctx, t, tn, tasks] = await Promise.all([
    getWorkspace(),
    getTranslations("workspaceLanding"),
    getTranslations("nav"),
    getTranslations("activityTaskView"),
  ]);
  const { key, available } = await readWorkspaceLanding(ctx.organization.id);
  const initial = resolveLandingKey(key, ctx);
  const choices = availableLandingKeys(ctx);
  return (
    <Card>
      <CardHeader title={t("heading")} description={t("description")} />
      <CardBody>
        {available ? (
          <WorkspaceLandingControls
            // Not keyed by the saved value: saving would rebuild the form and drop its confirmation.
            key={[ctx.organization.id, ...choices].join(":")}
            initial={initial}
            options={choices.map((value) => ({
              value,
              label:
                value === "my_tasks"
                  ? tasks("tasks")
                  : value === "marketing"
                    ? t("campaigns")
                    : value === "audit"
                      ? t("audit")
                      : tn(landingRoutes[value].label),
            }))}
            orgId={ctx.organization.id}
          />
        ) : (
          <p className="text-sm text-muted">{t("unavailable")}</p>
        )}
      </CardBody>
    </Card>
  );
}
