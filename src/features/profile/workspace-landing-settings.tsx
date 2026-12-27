import { getTranslations } from "next-intl/server";
import { getWorkspace } from "@/lib/auth/workspace";
import { Activity } from "lucide-react";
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
    <section className="mt-5 rounded-xl border border-border bg-surface p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <Activity aria-hidden className="size-4 text-muted" />
        {t("heading")}
      </h2>
      <p className="mt-1 text-sm text-muted">{t("description")}</p>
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
        <p className="mt-3 text-sm text-muted">{t("unavailable")}</p>
      )}
    </section>
  );
}
