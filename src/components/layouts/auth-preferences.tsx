"use client";

import { Moon, Sun } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { PreferenceToggle } from "@/components/ui/preference-toggle";

const subscribe = () => () => {};

export function AuthPreferences({ variant = "compact" }: { variant?: "compact" | "toggle" }) {
  const locale = useLocale();
  const t = useTranslations("nav");
  const profile = useTranslations("profile.themes");
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  const setLocale = (next: "en" | "ar") => {
    if (next === locale) return;
    const url = new URL(window.location.href);
    document.cookie = `NEXT_LOCALE=${next}; path=/; max-age=31536000; samesite=lax`;
    // Language changes alter the document's server-rendered lang, dir, and messages.
    // Preserve the destination and hash while forcing that document to reload.
    url.pathname = "/" + next + url.pathname.replace(/^\/(en|ar)(?=\/|$)/, "");
    window.location.replace(url.href);
  };

  const alternate = locale === "ar" ? "en" : "ar";
  const language = locale === "ar" ? "ar" : "en";
  const theme = mounted && resolvedTheme === "dark" ? "dark" : "light";

  if (variant === "toggle") {
    return (
      <div className="flex items-center gap-2">
        <PreferenceToggle<"en" | "ar">
          label={t("language")}
          value={language}
          onChange={setLocale}
          options={[
            { value: "ar", label: "العربية", content: <span lang="ar">AR</span> },
            { value: "en", label: "English", content: <span lang="en">EN</span> },
          ]}
        />
        <PreferenceToggle<"light" | "dark">
          label={t("theme")}
          value={theme}
          onChange={setTheme}
          disabled={!mounted}
          options={[
            { value: "dark", label: profile("dark"), content: <Moon size={15} /> },
            { value: "light", label: profile("light"), content: <Sun size={15} /> },
          ]}
        />
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <Button
        className="h-11 px-3"
        size="sm"
        variant="outline"
        onClick={() => setLocale(alternate)}
        aria-label={t("language")}
      >
        <span lang={alternate}>{alternate === "en" ? "English" : "العربية"}</span>
      </Button>
      <Button
        className="size-11"
        variant="outline"
        size="icon"
        aria-label={t("theme")}
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      >
        <Moon className="dark:hidden" aria-hidden />
        <Sun className="hidden dark:block" aria-hidden />
      </Button>
    </div>
  );
}
