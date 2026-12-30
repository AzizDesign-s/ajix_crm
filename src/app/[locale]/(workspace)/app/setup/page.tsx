import { PageHeader } from "@/components/ui/page-header";
import { ArrowRight, Check, SkipForward } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Card, CardBody } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Meter } from "@/components/ui/figures";
import { SegmentedGroup, SegmentLink } from "@/components/ui/segmented";
import { ErrorState } from "@/components/ui/feedback";
import { buttonClass } from "@/components/ui/button";
import { finishedSetupSteps } from "@/features/settings/workspace-setup-finished";
import { WorkspaceSetupStepActions } from "@/features/settings/workspace-setup-step-actions";
import { Link } from "@/i18n/navigation";
import { WORKSPACE_ENTRY } from "@/features/profile/workspace-landing-model";
import { requirePermission } from "@/lib/auth/workspace";
import { can, canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import {
  workspaceSetupSteps as steps,
  workspaceSetupState,
  withFinishedSteps,
  setupReadyForReview,
  guidedWorkspaceStep,
  nextGuidedWorkspaceStep,
  type SetupStep,
} from "@/features/settings/workspace-setup-model";
import { first, type SearchParams } from "@/lib/list-params";
import { cn, formatNumber } from "@/lib/utils";

export async function generateMetadata() {
  return { title: (await getTranslations("workspaceSetup"))("title") };
}

export default async function SetupPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("settings.manage");
  const t = await getTranslations("workspaceSetup");
  const guide = await getTranslations("workspaceSetupGuide");
  const locale = await getLocale();
  const query = await searchParams;
  const db = await createClient();
  const result = await db.rpc("read_workspace_setup", { p_org: ctx.organization.id });
  if (result.error || !result.data || typeof result.data !== "object")
    return (
      <>
        <PageHeader title={t("title")} />
        <ErrorState title={t("unavailable")} />
      </>
    );
  const finished = await finishedSetupSteps(ctx);
  const stored = result.data as Record<string, unknown>;
  const saved = withFinishedSteps(stored, finished);
  const automatic = (key: string) => finished.has(key) && workspaceSetupState(stored, key) !== "reviewed";
  const stateFor = (key: string) => workspaceSetupState(saved, key);
  const reviewed = steps.filter((step) => stateFor(step.key) === "reviewed").length;
  const skipped = steps.filter((step) => stateFor(step.key) === "skipped").length;
  const complete = steps.filter((step) => !step.optional).every((step) => stateFor(step.key) === "reviewed");
  const writable = canWrite(ctx, "settings.manage");
  const accessible = steps.filter((step) => can(ctx, step.permission));
  const guided = first(query.mode) === "guided";
  const current = guidedWorkspaceStep(saved, accessible, first(query.step));
  const next = current ? nextGuidedWorkspaceStep(saved, accessible, current.key) : null;
  const handled = reviewed + skipped;
  const suggested = guidedWorkspaceStep(saved, accessible)?.key;
  const stepIcon = (key: string, index: number) => {
    const state = stateFor(key);
    return (
      <span
        aria-hidden
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-full border text-sm font-semibold tabular-nums [&_svg]:size-4",
          state === "reviewed"
            ? "border-transparent bg-success-soft text-success"
            : state === "skipped"
              ? "border-transparent bg-surface-muted text-muted"
              : "border-border bg-surface text-foreground",
        )}
      >
        {state === "reviewed" ? <Check /> : state === "skipped" ? <SkipForward /> : formatNumber(index + 1, locale)}
      </span>
    );
  };
  const stepBody = (step: SetupStep, emphasis: boolean) => {
    const state = stateFor(step.key);
    return (
      <>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold">{t(step.key)}</h2>
          {state === "pending" ? null : (
            <StatusBadge
              status={state === "reviewed" ? "completed" : "skipped"}
              label={automatic(step.key) ? t("automatic") : t(state)}
            />
          )}
          <Badge tone={step.optional ? "slate" : "amber"}>{step.optional ? t("optional") : t("required")}</Badge>
        </div>
        <p className="mt-1 max-w-[70ch] text-sm leading-relaxed text-muted">{t(`${step.key}Hint`)}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {can(ctx, step.permission) ? (
            <Link href={step.href} className={buttonClass("outline", "sm")}>
              {t("open")}
            </Link>
          ) : null}
          {writable && !automatic(step.key) ? (
            <WorkspaceSetupStepActions
              step={step.key}
              state={state}
              optional={step.optional}
              canReview={canWrite(ctx, step.permission) && setupReadyForReview(saved, step)}
              emphasis={emphasis}
            />
          ) : null}
        </div>
      </>
    );
  };
  return (
    <div className="space-y-5">
      <PageHeader
        hero

        title={t("title")}
        description={t("description")}
        actions={
          complete ? (
            <Link href={WORKSPACE_ENTRY} className={buttonClass("primary")}>
              {guide("launch")}
            </Link>
          ) : null
        }
      />
      <Card>
        <CardBody className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">{t("progress", { reviewed, skipped, total: steps.length })}</p>
            <StatusBadge
              status={complete ? "completed" : "pending"}
              label={complete ? t("requiredReviewed") : t("requiredPending")}
            />
          </div>
          <Meter label={t("title")} percent={(handled / steps.length) * 100} />
          <p className="max-w-[80ch] text-13 text-muted">{t("note")}</p>
        </CardBody>
      </Card>
      {current ? (
        <SegmentedGroup label={t("title")}>
          <SegmentLink href="/app/setup" active={!guided}>
            {guide("checklist")}
          </SegmentLink>
          <SegmentLink href="/app/setup?mode=guided" active={guided}>
            {guide("guided")}
          </SegmentLink>
        </SegmentedGroup>
      ) : null}
      {guided && current ? (
        <div className="grid items-start gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <Card>
            <nav aria-label={guide("guided")} className="p-2">
              <ol className="grid gap-1 sm:grid-cols-2 lg:grid-cols-1">
                {accessible.map((step) => (
                  <li key={step.key}>
                    <Link
                      href={"/app/setup?mode=guided&step=" + step.key}
                      aria-current={step.key === current.key ? "step" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm hover:bg-surface-muted",
                        step.key === current.key && "bg-surface-muted font-semibold",
                      )}
                    >
                      {stepIcon(step.key, steps.indexOf(step))}
                      <span className="min-w-0">
                        <span className="block break-words">{t(step.key)}</span>
                        <span className="block text-xs font-normal text-muted">{t(stateFor(step.key))}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </nav>
          </Card>
          <Card>
            <CardBody className="p-6 sm:p-8">
              <p className="mb-2 text-13 font-medium text-muted">
                {guide("step", { current: steps.indexOf(current) + 1, total: steps.length })}
              </p>
              {stepBody(current, true)}
              {next ? (
                <div className="mt-8 flex justify-end border-t border-border pt-5">
                  <Link
                    href={"/app/setup?mode=guided&step=" + next.key}
                    className={buttonClass("outline", "md", "h-auto min-h-10 py-2 whitespace-normal")}
                  >
                    {guide("next", { step: t(next.key) })}
                    <ArrowRight aria-hidden className="rtl:rotate-180" />
                  </Link>
                </div>
              ) : null}
            </CardBody>
          </Card>
        </div>
      ) : (
        <Card>
          <ol className="divide-y divide-border">
            {steps.map((step, index) => (
              <li key={step.key} className="flex items-start gap-4 p-5">
                {stepIcon(step.key, index)}
                <div className="min-w-0 flex-1">{stepBody(step, step.key === suggested)}</div>
              </li>
            ))}
          </ol>
        </Card>
      )}
    </div>
  );
}
