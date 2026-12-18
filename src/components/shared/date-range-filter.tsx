"use client";

import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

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
    <div
      className="inline-flex rounded-lg border border-border bg-surface p-0.5"
      role="group"
      aria-label={t("dateRange")}
    >
      {RANGES.map((r) => (
        <button
          key={r.key}
          type="button"
          aria-pressed={current === r.key}
          onClick={() => {
            const next = new URLSearchParams(params.toString());
            next.set("range", r.key);
            next.delete("from");
            next.delete("to");
            router.push(`${pathname}?${next.toString()}`);
          }}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
            current === r.key ? "bg-primary-soft text-primary-soft-foreground" : "text-muted hover:text-foreground",
          )}
        >
          {t(r.labelKey)}
        </button>
      ))}
    </div>
  );
}
