"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback } from "react";
import { toast } from "sonner";

export type SaveFailure = "offline" | "signedOut" | "unknown";

/** Why a save never reached the server. A signed-out request is answered with a redirect to the sign-in page. */
export async function saveFailureCause(): Promise<SaveFailure> {
  if (!navigator.onLine) return "offline";
  try {
    const response = await fetch(window.location.pathname, { method: "HEAD", redirect: "manual", cache: "no-store" });
    return response.type === "opaqueredirect" ? "signedOut" : "unknown";
  } catch {
    return "offline";
  }
}

/**
 * Says what to do after a failed save. The message stays until it is closed, and signing in again
 * happens in a new tab so the text typed here is kept.
 */
export function useSaveFailure() {
  const t = useTranslations("common");
  const locale = useLocale();
  return useCallback(async () => {
    const cause = await saveFailureCause();
    const message =
      cause === "offline" ? t("saveOffline") : cause === "signedOut" ? t("saveSignedOut") : t("unknownError");
    toast.error(message, {
      id: "save-failure",
      duration: cause === "unknown" ? 8000 : Infinity,
      action:
        cause === "signedOut"
          ? {
              label: t("signInAgain"),
              onClick: (event) => {
                event.preventDefault();
                window.open(`/${locale}/login`, "_blank", "noopener");
              },
            }
          : undefined,
    });
    return message;
  }, [locale, t]);
}
