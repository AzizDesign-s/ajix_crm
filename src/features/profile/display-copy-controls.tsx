"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { collectDisplayChoices, formatChoice, restorableChoices } from "@/lib/display-copy";
import { formatCookie, parseFormats, serializeFormats } from "@/lib/format-preferences";
import { toast } from "sonner";
import { saveDisplayCopy } from "./display-copy-action";

const cookieValue = () =>
  document.cookie
    .split("; ")
    .find((part) => part.startsWith(formatCookie + "="))
    ?.slice(formatCookie.length + 1) ?? "";

export function DisplayCopyControls({
  org,
  user,
  copy,
}: {
  org: string;
  user: string;
  copy: Record<string, string> | null;
}) {
  const t = useTranslations("displayCopy");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  function save() {
    let choices: Record<string, string>;
    try {
      choices = collectDisplayChoices(localStorage, cookieValue(), org, user);
    } catch {
      toast.error(t("blocked"));
      return;
    }
    if (!Object.keys(choices).length) {
      toast.error(t("nothing"));
      return;
    }
    void run(() => saveDisplayCopy({ org, choices }));
  }
  function restore() {
    if (!copy) return;
    try {
      for (const [key, value] of restorableChoices(copy, org, user)) localStorage.setItem(key, value);
    } catch {
      toast.error(t("blocked"));
      return;
    }
    if (copy[formatChoice]) {
      const value = serializeFormats(parseFormats(copy[formatChoice]));
      document.cookie = `${formatCookie}=${value}; path=/; max-age=31536000; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
    }
    window.location.reload();
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" loading={pending} onClick={save}>
        {t(copy ? "replace" : "save")}
      </Button>
      {copy ? (
        <>
          <ConfirmDialog
            title={t("restoreConfirm")}
            body={t("restoreBody")}
            confirmLabel={t("restore")}
            cancelLabel={tc("cancel")}
            trigger={
              <Button type="button" size="sm" variant="outline">
                {t("restore")}
              </Button>
            }
            onConfirm={restore}
          />
          <ConfirmDialog
            title={t("removeConfirm")}
            body={t("removeBody")}
            confirmLabel={t("remove")}
            cancelLabel={tc("cancel")}
            trigger={
              <Button type="button" size="sm" variant="ghost" disabled={pending}>
                {t("remove")}
              </Button>
            }
            onConfirm={() => void run(() => saveDisplayCopy({ org, choices: {} }))}
          />
        </>
      ) : null}
    </div>
  );
}
