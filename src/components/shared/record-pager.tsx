"use client";

import { ChevronLeft, ChevronRight, CopyPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { readRecordOrder, recordNeighbours } from "./record-order";

const noSubscription = () => () => {};

/** Previous and next in the list the reader came from, and an optional "Duplicate" link. */
export function RecordPager({
  table,
  id,
  scope,
  canDuplicate,
}: {
  table: "leads" | "contacts" | "companies" | "deals" | "products";
  id: string;
  scope: string;
  canDuplicate: boolean;
}) {
  const t = useTranslations("recordPager");
  const stored = useSyncExternalStore(
    noSubscription,
    () => readRecordOrder(scope),
    () => null,
  );
  const place = recordNeighbours(stored, id);
  const step = (target: string | null, label: string, icon: React.ReactNode) =>
    target ? (
      <Link
        href={`/app/${table}/${target}`}
        prefetch={false}
        className={buttonClass("outline", "icon")}
        aria-label={label}
        title={label}
      >
        {icon}
      </Link>
    ) : (
      <span className={buttonClass("outline", "icon") + " pointer-events-none opacity-50"} aria-hidden>
        {icon}
      </span>
    );
  return (
    <>
      {place ? (
        <nav className="flex items-center gap-1" aria-label={t("label")}>
          {step(place.previous, t("previous"), <ChevronLeft className="rtl:rotate-180" aria-hidden />)}
          <span className="px-1 text-xs whitespace-nowrap text-muted">
            {t("position", { position: place.position, total: place.total })}
          </span>
          {step(place.next, t("next"), <ChevronRight className="rtl:rotate-180" aria-hidden />)}
        </nav>
      ) : null}
      {canDuplicate ? (
        <Link href={`/app/${table}/new?copy=${id}`} className={buttonClass("outline")}>
          <CopyPlus aria-hidden />
          {t("duplicate")}
        </Link>
      ) : null}
    </>
  );
}
