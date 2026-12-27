"use client";

import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Segment, SegmentedGroup } from "@/components/ui/segmented";

const RANGES = [
  { key: "7", labelKey: "last7" },
  { key: "30", labelKey: "last30" },
  { key: "90", labelKey: "last90" },
  { key: "365", labelKey: "last365" },
] as const;

export function DateRangeFilter({ defaultRange = "90" }: { defaultRange?: string }) {
  const t = useTranslations("common");
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const current = params.get("range") ?? defaultRange;
  return (
    <SegmentedGroup label={t("dateRange")}>
      {RANGES.map((r) => (
        <Segment
          key={r.key}
          active={current === r.key}
          onClick={() => {
            const next = new URLSearchParams(params.toString());
            next.set("range", r.key);
            next.delete("from");
            next.delete("to");
            router.push(`${pathname}?${next.toString()}`);
          }}
        >
          {t(r.labelKey)}
        </Segment>
      ))}
    </SegmentedGroup>
  );
}
