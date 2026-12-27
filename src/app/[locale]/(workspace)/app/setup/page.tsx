import { ClipboardCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { WorkspaceAdminHeader } from "../workspace-admin-header";
import { Card, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/ui/feedback";
import { buttonClass } from "@/components/ui/button";
import { WorkspaceSetupStepActions } from "@/features/settings/workspace-setup-step-actions";
import { Link } from "@/i18n/navigation";
import { WORKSPACE_ENTRY } from "@/features/profile/workspace-landing-model";
import { requirePermission } from "@/lib/auth/workspace";
import { can, canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import {
  workspaceSetupSteps as steps,
  workspaceSetupState,
  setupReadyForReview,
  guidedWorkspaceStep,
  nextGuidedWorkspaceStep,
} from "@/features/settings/workspace-setup-model";
import { first, type SearchParams } from "@/lib/list-params";

export default async function SetupPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("settings.manage");
  const t = await getTranslations("workspaceSetup");
  const guide = await getTranslations("workspaceSetupGuide");
  const query = await searchParams;
  const db = await createClient();
  const result = await db.rpc("read_workspace_setup", { p_org: ctx.organization.id });
  if (result.error || !result.data || typeof result.data !== "object")
    return (
      <>
        <WorkspaceAdminHeader icon={<ClipboardCheck />} title={t("title")} />
        <ErrorState title={t("unavailable")} />
      </>
    );
  const saved = result.data as Record<string, unknown>;
  const stateFor = (key: string) => workspaceSetupState(saved, key);
  const reviewed = steps.filter((step) => stateFor(step.key) === "reviewed").length;
  const skipped = steps.filter((step) => stateFor(step.key) === "skipped").length;
  const complete = steps.filter((step) => !step.optional).every((step) => stateFor(step.key) === "reviewed");
  const writable = canWrite(ctx, "settings.manage");
  const accessible = steps.filter((step) => can(ctx, step.permission));
  const guided = first(query.mode) === "guided";
  const current = guidedWorkspaceStep(saved, accessible, first(query.step));
  const next = current ? nextGuidedWorkspaceStep(saved, accessible, current.key) : null;
  const shown = guided && current ? [current] : steps;
  return (
    <>
      <WorkspaceAdminHeader icon={<ClipboardCheck />} title={t("title")} description={t("description")} />
      <Card className="mb-4">
        <CardBody className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">{t("progress", { reviewed, skipped, total: steps.length })}</p>
            <Badge>{complete ? t("requiredReviewed") : t("requiredPending")}</Badge>
          </div>
          <progress
            className="w-full accent-primary"
            value={reviewed + skipped}
            max={steps.length}
            aria-label={t("title")}
          />
          <p className="text-sm text-muted">{t("note")}</p>
        </CardBody>
      </Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <Link href="/app/setup" className={buttonClass(guided ? "outline" : "secondary", "sm")}>
            {guide("checklist")}
          </Link>
          {current ? (
            <Link href="/app/setup?mode=guided" className={buttonClass(guided ? "secondary" : "primary", "sm")}>
              {guide("guided")}
            </Link>
          ) : null}
        </div>
        {complete ? (
          <Link href={WORKSPACE_ENTRY} className={buttonClass("primary", "sm")}>
            {guide("launch")}
          </Link>
        ) : null}
      </div>
      {guided && current ? (
        <Card className="mb-4">
          <CardBody className="space-y-3">
            <p className="text-sm font-medium">
              {guide("step", { current: steps.findIndex((step) => step.key === current.key) + 1, total: steps.length })}
            </p>
            <nav aria-label={guide("guided")} className="flex flex-wrap gap-2">
              {accessible.map((step) => (
                <Link
                  key={step.key}
                  href={"/app/setup?mode=guided&step=" + step.key}
                  aria-current={step.key === current.key ? "step" : undefined}
                  className={buttonClass(step.key === current.key ? "secondary" : "outline", "sm")}
                >
                  {t(step.key)} · {t(stateFor(step.key))}
                </Link>
              ))}
            </nav>
          </CardBody>
        </Card>
      ) : null}
      <div className={guided ? "grid gap-3" : "grid gap-3 lg:grid-cols-2"}>
        {shown.map((step) => {
          const state = stateFor(step.key);
          const readyForReview = setupReadyForReview(saved, step);
          return (
            <Card key={step.key}>
              <CardBody className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold">{t(step.key)}</h2>
                  <Badge>{t(state)}</Badge>
                  <Badge>{step.optional ? t("optional") : t("required")}</Badge>
                </div>
                <p className="text-sm leading-relaxed text-muted">{t(`${step.key}Hint`)}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {can(ctx, step.permission) ? (
                    <Link href={step.href} className={buttonClass("outline", "sm")}>
                      {t("open")}
                    </Link>
                  ) : null}
                  {writable ? (
                    <WorkspaceSetupStepActions
                      step={step.key}
                      state={state}
                      optional={step.optional}
                      canReview={canWrite(ctx, step.permission) && readyForReview}
                    />
                  ) : null}
                </div>
              </CardBody>
            </Card>
          );
        })}
      </div>
      {guided && next ? (
        <div className="mt-4 flex justify-end">
          <Link href={"/app/setup?mode=guided&step=" + next.key} className={buttonClass("outline")}>
            {guide("next", { step: t(next.key) })}
          </Link>
        </div>
      ) : null}
    </>
  );
}
