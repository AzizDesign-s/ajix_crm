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
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={pending}
      aria-busy={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      <RefreshCw aria-hidden className={pending ? "motion-safe:animate-spin" : ""} />
      {pending ? (ar ? "جارٍ التحديث" : "Refreshing") : ar ? "تحديث" : "Refresh"}
    </Button>
  );
}
