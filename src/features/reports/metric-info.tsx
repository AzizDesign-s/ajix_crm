"use client";

import { Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlay";
import { Link } from "@/i18n/navigation";
import type { DashboardMetric } from "./metric-definitions";

/** A small button beside a number that says exactly how it is calculated. */
export function MetricInfo({ metric, name, listed }: { metric: DashboardMetric; name: string; listed: boolean }) {
  const t = useTranslations("metricDefinitions");
  return (
    <Popover
      align="end"
      label={t("how", { name })}
      className="max-w-72 text-start"
      trigger={
        <Button type="button" size="icon-sm" variant="ghost" aria-label={t("how", { name })} title={t("how", { name })}>
          <Info aria-hidden />
        </Button>
      }
    >
      <p className="text-sm font-medium">{name}</p>
      <p className="mt-1 text-xs text-muted">{t(`dashboard.${metric}`)}</p>
      {listed ? (
        <Link href="/app/reports/definitions" className="mt-2 inline-block text-xs text-primary hover:underline">
          {t("all")}
        </Link>
      ) : null}
    </Popover>
  );
}
