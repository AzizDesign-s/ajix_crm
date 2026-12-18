"use client";

import { useLocale, useTranslations } from "next-intl";
import { Button, buttonClass } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { Link } from "@/i18n/navigation";
import { createMyPlatformInboxTest } from "./notification-center-actions";
import { notificationCenterCopy } from "./notification-center-copy";

export function PlatformInboxTest() {
  const locale = useLocale(),
    t = useTranslations("common"),
    c = notificationCenterCopy(locale),
    { run, pending } = useAction();
  return (
    <div className="flex flex-wrap gap-2">
      <ConfirmDialog
        trigger={
          <Button variant="outline" loading={pending}>
            {c.test}
          </Button>
        }
        title={c.test}
        body={c.testHelp}
        confirmLabel={c.confirm}
        cancelLabel={t("cancel")}
        onConfirm={() => run(() => createMyPlatformInboxTest(locale))}
      >
        <section className="rounded-md border border-border bg-surface-muted p-3">
          <p className="text-sm font-medium">{c.title}</p>
          <p className="text-xs text-muted">{c.body}</p>
        </section>
      </ConfirmDialog>
      <Link href="/admin/notifications" className={buttonClass("outline")}>
        {c.view}
      </Link>
    </div>
  );
}
