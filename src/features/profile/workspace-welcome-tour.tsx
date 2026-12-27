"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button, buttonClass } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";
import { Link } from "@/i18n/navigation";
import { saveWorkspaceWelcome } from "./workspace-welcome-action";
import type { workspaceWelcomeSteps } from "./workspace-welcome-tour-model";

export function WorkspaceWelcomeTour({
  org,
  user,
  steps,
}: {
  org: string;
  user: string;
  steps: ReturnType<typeof workspaceWelcomeSteps>;
}) {
  const t = useTranslations("workspaceEmployeeWelcome");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [feedback, submit, pending] = useActionState(saveWorkspaceWelcome.bind(null, org, user), "");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (open) heading.current?.focus();
  }, [index, open]);
  const step = steps[index];
  if (!step) return null;
  const final = index === steps.length - 1;
  function toggle(visible: boolean) {
    if (pending) return;
    if (visible) setIndex(0);
    setOpen(visible);
  }
  return (
    <>
      <Modal
        open={open}
        onOpenChange={toggle}
        title={t("tourTitle")}
        description={t("tourDescription")}
        trigger={
          <Button type="button" size="sm" variant="outline">
            {t("tourStart")}
          </Button>
        }
      >
        <div className="min-w-0 space-y-4">
          <p className="text-xs text-muted">{t("tourPosition", { current: index + 1, total: steps.length })}</p>
          <section className="rounded-lg border border-border p-4">
            <h3 ref={heading} tabIndex={-1} className="text-sm font-semibold">
              {t(`steps.${step.key}.label`)}
            </h3>
            <p className="my-2 text-sm text-muted">{t(`steps.${step.key}.hint`)}</p>
            <Link href={step.href} className={buttonClass("outline", "sm")} onClick={() => toggle(false)}>
              {t("tourOpen")}
            </Link>
          </section>
          <form action={submit} className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pending || index === 0}
                onClick={() => setIndex(index - 1)}
              >
                {t("tourBack")}
              </Button>
              {final ? (
                // Separate keys: a reused button would turn into "submit" during the click and finish the tour early.
                <Button key="complete" type="submit" size="sm" name="status" value="completed" disabled={pending}>
                  {t("complete")}
                </Button>
              ) : (
                <Button key="next" type="button" size="sm" disabled={pending} onClick={() => setIndex(index + 1)}>
                  {t("tourNext")}
                </Button>
              )}
              <Button type="submit" size="sm" name="status" value="skipped" variant="ghost" disabled={pending}>
                {t("skip")}
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => toggle(false)}>
                {t("tourDismiss")}
              </Button>
            </div>
            {feedback === "failed" ? (
              <p role="alert" className="text-sm text-danger">
                {t("failed")}
              </p>
            ) : null}
          </form>
        </div>
      </Modal>
    </>
  );
}
