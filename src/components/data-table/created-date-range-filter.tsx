"use client";
import { CalendarDays } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/input";
import { Popover } from "@/components/ui/overlay";
import { FormField } from "@/components/ui/form-field";
import { setCreatedDateRange } from "@/lib/created-date-range";
export function CreatedDateRangeFilter({
  range,
  invalid,
}: {
  range: { from: string; through: string } | null;
  invalid: boolean;
}) {
  const t = useTranslations("createdDateFilter");
  const params = useSearchParams(),
    router = useRouter(),
    path = usePathname();
  const apply = (value?: { from: string; through: string }) =>
    router.push(path + "?" + setCreatedDateRange(params.toString(), value), { scroll: false });
  return (
    <Popover
      align="end"
      label={t("title")}
      className="w-72 max-w-[calc(100vw-1rem)]"
      trigger={
        <Button type="button" size="sm" variant={range ? "primary" : "outline"}>
          <CalendarDays aria-hidden />
          {t("title")}
        </Button>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          apply({ from: String(f.get("from") ?? ""), through: String(f.get("through") ?? "") });
        }}
      >
        <p className="text-xs text-muted">{t("help")}</p>
        {invalid ? (
          <p className="text-xs text-danger" role="alert">
            {t("invalid")}
          </p>
        ) : null}
        <FormField label={t("from")} required>
          <DateInput name="from" defaultValue={range?.from ?? ""} />
        </FormField>
        <FormField label={t("through")} required>
          <DateInput name="through" defaultValue={range?.through ?? ""} />
        </FormField>
        <div className="flex gap-2">
          <Button type="submit" size="sm">
            {t("apply")}
          </Button>
          {range || invalid ? (
            <Button type="button" variant="outline" size="sm" onClick={() => apply()}>
              {t("clear")}
            </Button>
          ) : null}
        </div>
      </form>
    </Popover>
  );
}
