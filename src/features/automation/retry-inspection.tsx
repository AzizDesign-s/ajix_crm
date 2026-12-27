"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";
import { inspectAutomationRetry } from "./inspect-retry-action";

export function AutomationRetryInspection({ organizationId, id }: { organizationId: string; id: string }) {
  const t = useTranslations("automation.retryReview");
  const [state, setState] = useState<Awaited<ReturnType<typeof inspectAutomationRetry>>>();
  const [pending, start] = useTransition();
  return (
    <Modal
      title={t("title")}
      description={t("note")}
      onOpenChange={(open) => {
        if (!open) return;
        setState(undefined);
        start(async () => {
          try {
            setState(await inspectAutomationRetry(organizationId, id));
          } catch {
            setState("unavailable");
          }
        });
      }}
      trigger={
        <Button type="button" size="sm" variant="outline">
          {t("title")}
        </Button>
      }
    >
      <p role="status">{pending || !state ? t("checking") : t(state)}</p>
    </Modal>
  );
}
