"use client";

import { Moon, Sun } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { type ReactNode, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import s from "./auth-preferences.module.css";

const subscribe = () => () => {};

function PreferenceChoice({
  label,
  active,
  onSelect,
  children,
}: {
  label: string;
  active: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={s.choice}
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={onSelect}
    >
      {children}
    </button>
  );
}

export function AuthPreferences({ variant = "compact" }: { variant?: "compact" | "segmented" }) {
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

  if (variant === "segmented") {
    return (
      <div className="flex items-center gap-2">
        <div role="group" aria-label={t("language")} className={s.group}>
          <PreferenceChoice label="English" active={locale === "en"} onSelect={() => setLocale("en")}>
            <span lang="en">EN</span>
          </PreferenceChoice>
          <PreferenceChoice label="العربية" active={locale === "ar"} onSelect={() => setLocale("ar")}>
            <span lang="ar">العربية</span>
          </PreferenceChoice>
        </div>
        <div role="group" aria-label={t("theme")} className={s.group}>
          <PreferenceChoice
            label={profile("light")}
            active={mounted && resolvedTheme === "light"}
            onSelect={() => setTheme("light")}
          >
            <Sun size={17} aria-hidden="true" />
          </PreferenceChoice>
          <PreferenceChoice
            label={profile("dark")}
            active={mounted && resolvedTheme === "dark"}
            onSelect={() => setTheme("dark")}
          >
            <Moon size={17} aria-hidden="true" />
          </PreferenceChoice>
        </div>
      </div>
    );
  }

  const alternate = locale === "ar" ? "en" : "ar";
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
