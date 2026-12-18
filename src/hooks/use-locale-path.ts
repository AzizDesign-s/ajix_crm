"use client";

import { useLocale } from "next-intl";
import { useCallback } from "react";

/** Prefixes an app path with the active locale for use with next/navigation. */
export function useLocalePath() {
  const locale = useLocale();
  return useCallback(
    (path: string) =>
      path.startsWith(`/${locale}/`) || path === `/${locale}`
        ? path
        : `/${locale}${path.startsWith("/") ? "" : "/"}${path}`,
    [locale],
  );
}
