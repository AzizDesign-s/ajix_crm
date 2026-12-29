"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { PublicFrame, PublicMessage } from "@/components/layouts/public-frame";
import { Button, buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  const t = useTranslations("errors");
  const tc = useTranslations("common");
  useEffect(() => {
    console.error(error.digest ?? error.message);
  }, [error]);
  // A full load: resetting the boundary alone repeats a failed download or a failed server read.
  return (
    <PublicFrame center>
      <PublicMessage
        role="alert"
        mood="alert"
        title={t("errorTitle")}
        body={
          <>
            <p>{t("errorBody")}</p>
            {error.digest ? (
              <p className="mt-2 text-sm">
                {t("errorReference")} <bdi className="font-mono">{error.digest}</bdi>
              </p>
            ) : null}
          </>
        }
        action={
          <>
            <Button size="lg" onClick={() => window.location.reload()}>
              {tc("retry")}
            </Button>
            <Link href="/" className={buttonClass("outline", "lg")}>
              {t("goHome")}
            </Link>
          </>
        }
      />
    </PublicFrame>
  );
}
