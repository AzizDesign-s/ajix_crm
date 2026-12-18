"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { markNotificationsRead } from "./actions";

export function MarkAllReadButton({ disabled }: { disabled: boolean }) {
  const t = useTranslations("notifications");
  const { run, pending } = useAction();
  return (
    <Button
      variant="outline"
      disabled={disabled}
      loading={pending}
      onClick={() => void run(() => markNotificationsRead())}
    >
      {t("markAllRead")}
    </Button>
  );
}
