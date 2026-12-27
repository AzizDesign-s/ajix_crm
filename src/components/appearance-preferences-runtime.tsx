"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  appearanceAttribute,
  appearanceOptions,
  appearanceStorageKey,
  getAppearanceValue,
  type AppearancePreference,
} from "@/lib/appearance-preferences";

const signal = "ajix-appearance-change";

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(signal, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(signal, listener);
  };
}

export function useAppearancePreference(key: AppearancePreference) {
  const value = useSyncExternalStore(
    subscribe,
    () => getAppearanceValue(key, document.documentElement.getAttribute(appearanceAttribute(key))),
    () => "system",
  );
  function select(next: string) {
    const normalized = getAppearanceValue(key, next);
    writeToDocument(key, normalized);
    try {
      if (normalized === "system") localStorage.removeItem(appearanceStorageKey(key));
      else localStorage.setItem(appearanceStorageKey(key), normalized);
    } catch {
      // A blocked browser store still allows this preference for the current page.
    }
    window.dispatchEvent(new Event(signal));
  }
  return [value, select] as const;
}

function writeToDocument(key: AppearancePreference, value: string) {
  const root = document.documentElement;
  if (value === "system") root.removeAttribute(appearanceAttribute(key));
  else root.setAttribute(appearanceAttribute(key), value);
}

/** Keep other AJIX tabs on this origin in sync when preferences are changed. */
export function AppearancePreferencesSync() {
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      for (const key of Object.keys(appearanceOptions) as AppearancePreference[]) {
        if (event.key !== null && event.key !== appearanceStorageKey(key)) continue;
        writeToDocument(key, getAppearanceValue(key, event.key === null ? null : event.newValue));
      }
      window.dispatchEvent(new Event(signal));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  return null;
}
