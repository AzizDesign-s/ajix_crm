"use client";
import { CalendarRange } from "lucide-react";
import { useLocale } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/input";
import { Popover } from "@/components/ui/overlay";
import { reportHasDateRange, workspaceReportRange } from "./workspace-report-range-model";

export function WorkspaceReportDatePicker({
  report,
  initialFrom,
  initialTo,
}: {
  report: string;
  initialFrom?: string;
  initialTo?: string;
}) {
  const ar = useLocale() === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const route = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const [from, setFrom] = useState(initialFrom ?? "");
  const [to, setTo] = useState(initialTo ?? "");
  const [failed, setFailed] = useState(false);
  const title = t("Custom dates", "تواريخ مخصصة");
  if (!reportHasDateRange(report)) return null;
  return (
    <Popover
      align="end"
      label={title}
      trigger={
        <Button type="button" size="sm" variant="outline">
          <CalendarRange aria-hidden />
          {title}
        </Button>
      }
    >
      <form
        className="max-w-64 space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          const valid = workspaceReportRange({ range: "custom", from, to }, report);
          if (!valid) return setFailed(true);
          const next = new URLSearchParams(params.toString());
          next.set("range", "custom");
          next.set("from", from);
          next.set("to", to);
          router.push(route + "?" + next.toString(), { scroll: false });
        }}
      >
        <p className="text-xs text-muted">
          {t(
            "UTC dates, both inclusive. Up to 365 days.",
            "تواريخ بالتوقيت العالمي، تشمل اليوم الأول والأخير. حتى 365 يوماً.",
          )}
        </p>
        <label className="grid gap-1 text-sm">
          {t("Start date", "تاريخ البدء")}
          <DateInput
            required
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              setFailed(false);
            }}
          />
        </label>
        <label className="grid gap-1 text-sm">
          {t("End date", "تاريخ الانتهاء")}
          <DateInput
            required
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setFailed(false);
            }}
          />
        </label>
        {failed ? (
          <p className="text-xs text-danger" role="alert">
            {t("Choose valid dates spanning 1 to 365 days.", "اختر تواريخ صحيحة تمتد من يوم واحد إلى 365 يوماً.")}
          </p>
        ) : null}
        <Button size="sm" type="submit">
          {t("Apply dates", "تطبيق التواريخ")}
        </Button>
      </form>
    </Popover>
  );
}
