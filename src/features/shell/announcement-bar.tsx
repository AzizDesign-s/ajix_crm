"use client";

import { Megaphone, Wrench, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const changed = "ajix.announcement.dismissed";
const subscribe = (listener: () => void) => {
  window.addEventListener(changed, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(changed, listener);
    window.removeEventListener("storage", listener);
  };
};

/** The latest platform announcement on one line. Maintenance stays until it ends; other news can be put away. */
export function AnnouncementBar({
  id,
  title,
  body,
  maintenance,
  updatesLabel,
}: {
  id: string;
  title: string;
  body: string;
  maintenance: boolean;
  updatesLabel: string;
}) {
  const t = useTranslations("common");
  const key = "ajix.announcement." + id;
  const dismissed = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key) === "1";
      } catch {
        return false;
      }
    },
    () => false,
  );
  if (dismissed && !maintenance) return null;
  const Icon = maintenance ? Wrench : Megaphone;
  return (
    <div
      role="status"
      data-announcement={maintenance ? "maintenance" : "news"}
      className={cn(
        "mx-(--page-gutter) mt-(--float-gap) flex min-h-10 items-center gap-3 rounded-xl border px-4 text-13 shadow-xs",
        maintenance ? "border-warning/30 bg-warning-soft" : "border-border bg-surface",
      )}
    >
      <Icon className={cn("size-4 shrink-0", maintenance ? "text-warning" : "text-muted")} aria-hidden />
      <p dir="auto" className="my-2 min-w-0 flex-1 max-sm:line-clamp-2 sm:truncate" title={body}>
        <strong className="font-semibold">{title}</strong> <span className="text-muted">{body}</span>
      </p>
      <Link
        href="/app/help/updates"
        aria-label={`${t("readMore")}: ${updatesLabel}`}
        className="shrink-0 font-medium text-primary hover:underline"
      >
        {t("readMore")}
      </Link>
      {maintenance ? null : (
        <Button
          variant="ghost"
          size="icon-sm"
          className="-me-2"
          aria-label={t("dismiss")}
          onClick={() => {
            try {
              localStorage.setItem(key, "1");
            } catch {
              // Without storage the bar simply returns on the next visit.
            }
            window.dispatchEvent(new Event(changed));
          }}
        >
          <X aria-hidden />
        </Button>
      )}
    </div>
  );
}
