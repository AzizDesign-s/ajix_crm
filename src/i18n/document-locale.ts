import type { Locale } from "@/config/site";

export function withDocumentLocale(current: URL, next: Locale) {
  const url = new URL(current);
  const suffix = url.pathname.replace(/^\/(en|ar)(?=\/|$)/, "");
  url.pathname = "/" + next + suffix;
  return url;
}

export function navigateToDocumentLocale(next: Locale, history: "assign" | "replace" = "assign") {
  const current = new URL(window.location.href);
  const destination = withDocumentLocale(current, next);
  if (current.href === destination.href) return;
  document.cookie =
    "NEXT_LOCALE=" +
    next +
    "; path=/; max-age=31536000; samesite=lax" +
    (current.protocol === "https:" ? "; secure" : "");
  // The locale belongs to the document root: start with correct lang, dir, and CSP scripts.
  window.location[history](destination.href);
}
