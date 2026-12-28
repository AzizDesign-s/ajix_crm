"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { markNotificationsRead } from "./actions";

export function MarkAllReadButton({ disabled, organizationId }: { disabled: boolean; organizationId: string }) {
  const t = useTranslations("workspaceNotifications");
  const { run, pending } = useAction();
  return (
    <Button
      variant="outline"
      disabled={disabled}
      loading={pending}
      onClick={() => void run(() => markNotificationsRead(undefined, organizationId))}
    >
      {t("markWorkspace")}
    </Button>
  );
}

export function MarkOneReadButton({
  id,
  title,
  organizationId,
}: {
  id: string;
  title: string;
  organizationId: string;
}) {
  const t = useTranslations("workspaceNotifications");
  const { run, pending } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      loading={pending}
      aria-label={t("markOneNamed", { title })}
      onClick={() => void run(() => markNotificationsRead([id], organizationId))}
    >
      <Check aria-hidden />
      <span className="max-sm:hidden">{t("markOne")}</span>
    </Button>
  );
}
