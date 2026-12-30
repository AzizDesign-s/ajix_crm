"use client";

import { CalendarPlus, Phone, StickyNote } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonClass } from "@/components/ui/button";

function open(id: string) {
  const field = document.getElementById(id);
  if (!field) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  field.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  field.focus({ preventScroll: true });
}

/** On a phone a record is long. The three things done most often stay within reach of the thumb. */
export function RecordQuickBar({
  phone,
  canNote,
  canPlan,
}: {
  phone?: string | null;
  canNote: boolean;
  canPlan: boolean;
}) {
  const t = useTranslations("recordQuickBar");
  if (!phone && !canNote && !canPlan) return null;
  const item = buttonClass("ghost", "md", "h-12 flex-1");
  return (
    <>
      <div className="h-20 md:hidden" aria-hidden />
      <nav
        aria-label={t("label")}
        data-record-quick-bar=""
        className="fixed inset-x-3 bottom-3 z-30 flex gap-1 rounded-2xl border border-border bg-surface p-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] shadow-lg md:hidden"
      >
        {phone ? (
          <a href={`tel:${phone}`} className={item}>
            <Phone aria-hidden />
            {t("call")}
          </a>
        ) : null}
        {canNote ? (
          <button type="button" className={item} onClick={() => open("record-new-note")}>
            <StickyNote aria-hidden />
            {t("note")}
          </button>
        ) : null}
        {canPlan ? (
          <button type="button" className={item} onClick={() => open("record-new-activity")}>
            <CalendarPlus aria-hidden />
            {t("followUp")}
          </button>
        ) : null}
      </nav>
    </>
  );
}
