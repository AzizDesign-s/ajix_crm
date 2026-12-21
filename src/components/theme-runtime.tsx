"use client";

import { useEffect, useSyncExternalStore } from "react";
import { themeStorageKey, themeMediaQuery, normalizeTheme, type SiteTheme } from "@/lib/appearance-preferences";

const eventName = "ajix-theme-change";
let localOverride: SiteTheme | undefined;

function readTheme() {
  if (localOverride !== undefined) return localOverride;
  try {
    return normalizeTheme(localStorage.getItem(themeStorageKey));
  } catch {
    return "system";
  }
}

function snapshot() {
  const theme = readTheme();
  const resolved = theme === "system" ? (window.matchMedia(themeMediaQuery).matches ? "dark" : "light") : theme;
  return theme + ":" + resolved;
}

function subscribe(onChange: () => void) {
  const media = window.matchMedia(themeMediaQuery);
  function onStorage(event: StorageEvent) {
    if (event.key !== null && event.key !== themeStorageKey) return;
    localOverride = undefined;
    onChange();
  }
  window.addEventListener("storage", onStorage);
  window.addEventListener(eventName, onChange);
  media.addEventListener("change", onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(eventName, onChange);
    media.removeEventListener("change", onChange);
  };
}

function applyTheme(snapshotValue: string) {
  const dark = snapshotValue.endsWith(":dark");
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.classList.toggle("light", !dark);
  root.style.colorScheme = dark ? "dark" : "light";
}

function setTheme(next: string) {
  const theme = normalizeTheme(next);
  localOverride = theme;
  try {
    localStorage.setItem(themeStorageKey, theme);
    localOverride = undefined;
  } catch {}
  const root = document.documentElement;
  root.classList.add("ajix-theme-switching");
  applyTheme(snapshot());
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("ajix-theme-switching")));
  window.dispatchEvent(new Event(eventName));
}

export function useTheme() {
  const value = useSyncExternalStore(subscribe, snapshot, () => "");
  const [theme, resolvedTheme] = value.split(":") as [SiteTheme | "", "dark" | "light" | undefined];
  return { theme: theme || undefined, resolvedTheme, setTheme };
}

export function ThemeRuntime() {
  useEffect(() => {
    const root = document.documentElement;
    const locale = root.dataset.ajixLocale;
    if ((locale === "en" || locale === "ar") && root.lang !== locale) root.lang = locale;
    const sync = () => applyTheme(snapshot());
    sync();
    return subscribe(sync);
  }, []);
  return null;
}
