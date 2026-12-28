"use client";

import { Bookmark } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/overlay";

/** Saving, sharing and reminders, one press away so the report itself comes first. */
export function ReportTools({ children }: { children: ReactNode }) {
  const t = useTranslations("reportExtras");
  return (
    <Sheet
      title={t("tools")}
      trigger={
        <Button type="button" size="sm" variant="outline">
          <Bookmark aria-hidden />
          {t("tools")}
        </Button>
      }
    >
      <div className="space-y-6 [&_section+section]:border-t [&_section+section]:border-border [&_section+section]:pt-5">
        {children}
      </div>
    </Sheet>
  );
}
