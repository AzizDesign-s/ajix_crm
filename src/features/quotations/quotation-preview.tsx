"use client";

import { Eye } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Sheet } from "@/components/ui/overlay";
import { Link } from "@/i18n/navigation";

/** A quick look at one quotation, using only what the list already shows. */
export function QuotationPreview({
  id,
  number,
  title,
  fields,
}: {
  id: string;
  number: string;
  title?: string | null;
  fields: { label: string; value: ReactNode }[];
}) {
  const t = useTranslations("recordPreview");
  return (
    <Sheet
      title={t("title")}
      description={t("description")}
      trigger={
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          className="min-h-11 min-w-11 shrink-0 md:min-h-8 md:min-w-8"
          aria-label={`${t("open")}: ${number}`}
          title={t("open")}
        >
          <Eye aria-hidden />
        </Button>
      }
      footer={
        <Link href={"/app/quotations/" + id} className={buttonClass("primary")} prefetch={false}>
          {t("full")}
        </Link>
      }
    >
      <div className="space-y-5">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold [overflow-wrap:anywhere]">{number}</h3>
          {title ? <p className="text-sm [overflow-wrap:anywhere] text-muted">{title}</p> : null}
        </div>
        <dl className="space-y-3">
          {fields.map((field) => (
            <div key={field.label} className="min-w-0 border-b border-border pb-3">
              <dt className="text-xs text-muted">{field.label}</dt>
              <dd className="mt-1 text-sm [overflow-wrap:anywhere]">{field.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Sheet>
  );
}
