"use client";

import { useLocale } from "next-intl";
import { createContext, useContext, type ReactNode } from "react";
import { defaultFormats, styledLocale, type FormatPreferences } from "@/lib/format-preferences";

const Context = createContext<FormatPreferences>(defaultFormats);
export function FormatPreferencesProvider({ value, children }: { value: FormatPreferences; children: ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export const useFormatPreferences = () => useContext(Context);

/** Pass this to the shared formatters. Keep useLocale() for language checks. */
export function useFormatLocale() {
  return styledLocale(useLocale(), useContext(Context));
}
