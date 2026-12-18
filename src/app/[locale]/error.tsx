"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/feedback";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("errors");
  const tc = useTranslations("common");
  useEffect(() => {
    console.error(error.digest ?? error.message);
  }, [error]);
  return (
    <div className="flex min-h-[60dvh] items-center justify-center">
      <ErrorState
        title={t("errorTitle")}
        body={`${t("errorBody")}${error.digest ? ` (${error.digest})` : ""}`}
        action={<Button onClick={reset}>{tc("retry")}</Button>}
      />
    </div>
  );
}
