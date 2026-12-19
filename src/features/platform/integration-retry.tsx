"use client";
import { RotateCcw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { retryJob } from "./actions";
import { integrationCopy } from "./integration-copy";

export function IntegrationRetry({ id, name }: { id: string; name: string }) {
  const c = integrationCopy(useLocale()),
    t = useTranslations("common");
  const { pending, run } = useAction();
  return (
    <ConfirmDialog
      trigger={
        <Button size="icon-sm" variant="ghost" aria-label={c.retry} title={c.retry} disabled={pending}>
          <RotateCcw aria-hidden />
        </Button>
      }
      title={c.retry + " · " + name}
      body={c.retryHelp}
      confirmLabel={c.retry}
      cancelLabel={t("cancel")}
      onConfirm={() => run(() => retryJob(id))}
    />
  );
}
