"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { requestTwoFactorHelp } from "./two-factor-help-action";

export function TwoFactorHelp() {
  const t = useTranslations("twoFactorRecovery");
  const [result, setResult] = useState<"sent" | "already" | "support" | "not_needed" | "failed" | null>(null);
  const [pending, start] = useTransition();
  return (
    <details className="mt-6 rounded-lg border border-border p-4 text-sm">
      <summary className="cursor-pointer font-medium">{t("lost")}</summary>
      <div className="mt-3 space-y-3 text-muted">
        <p>{t("backupHint")}</p>
        <p>{t("adminHint")}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          loading={pending}
          onClick={() =>
            start(async () => {
              const response = await requestTwoFactorHelp().catch(() => null);
              setResult(response?.ok ? response.data.status : "failed");
            })
          }
        >
          {t("ask")}
        </Button>
        {result ? (
          <Alert tone={result === "sent" || result === "already" ? "success" : "warning"}>
            {t(`results.${result}`)}
          </Alert>
        ) : null}
      </div>
    </details>
  );
}
