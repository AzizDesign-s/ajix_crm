"use client";

import { useLocale, useTranslations } from "next-intl";
import { messageKey } from "@/lib/message-key";

/** Browser-side counterpart of actionMessage: checks shared with the server write their messages in English. */
export function useActionMessage() {
  const locale = useLocale();
  const t = useTranslations("actionMessages");
  return (text: string) => {
    if (locale !== "ar") return text;
    const find = (source: string) => {
      const key = messageKey(source);
      return key && t.has(key as "thisFieldIsRequired") ? (key as "thisFieldIsRequired") : null;
    };
    const exact = find(text);
    if (exact) return t(exact);
    const n = /\d+/.exec(text)?.[0];
    const numbered = n ? find(text.replace(n, "{n}")) : null;
    return n && numbered ? t(numbered, { n } as never) : text;
  };
}
