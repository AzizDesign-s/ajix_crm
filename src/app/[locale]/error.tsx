"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/feedback";

export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  const t = useTranslations("errors");
  const tc = useTranslations("common");
  useEffect(() => {
    console.error(error.digest ?? error.message);
  }, [error]);
  // A full load: resetting the boundary alone repeats a failed download or a failed server read.
  return (
    <div className="flex min-h-[60dvh] items-center justify-center">
      <ErrorState
        title={t("errorTitle")}
        body={`${t("errorBody")}${error.digest ? ` (${error.digest})` : ""}`}
        action={<Button onClick={() => window.location.reload()}>{tc("retry")}</Button>}
      />
    </div>
  );
}
