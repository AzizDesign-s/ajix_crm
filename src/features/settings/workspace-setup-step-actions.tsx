"use client";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { saveWorkspaceSetup } from "./workspace-setup-action";

export function WorkspaceSetupStepActions({
  step,
  state,
  optional,
  canReview,
}: {
  step: string;
  state: "reviewed" | "skipped" | "pending";
  optional: boolean;
  canReview: boolean;
}) {
  const t = useTranslations("workspaceSetup");
  const { run, pending } = useAction();
  if (state !== "pending")
    return (
      <Button
        size="sm"
        variant="outline"
        loading={pending}
        onClick={() => void run(() => saveWorkspaceSetup({ step, state: "pending" }))}
      >
        {t("reset")}
      </Button>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      {canReview ? (
        <Button
          size="sm"
          loading={pending}
          onClick={() => void run(() => saveWorkspaceSetup({ step, state: "reviewed" }))}
        >
          {t("markReviewed")}
        </Button>
      ) : null}
      {optional ? (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => void run(() => saveWorkspaceSetup({ step, state: "skipped" }))}
        >
          {t("skip")}
        </Button>
      ) : null}
    </div>
  );
}
