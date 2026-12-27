"use client";

import { RefreshCw } from "lucide-react";
import { useLocale } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";

export function DataRefreshButton() {
  const ar = useLocale() === "ar";
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const label = pending ? (ar ? "جارٍ التحديث" : "Refreshing") : ar ? "تحديث" : "Refresh";
  return (
    <Button
      type="button"
      variant="outline"
      size="icon-sm"
      aria-label={label}
      title={label}
      disabled={pending}
      aria-busy={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      <RefreshCw aria-hidden className={pending ? "motion-safe:animate-spin" : ""} />
    </Button>
  );
}
