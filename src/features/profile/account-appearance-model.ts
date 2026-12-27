import type { SiteTheme } from "@/lib/appearance-preferences";
export type AccountAppearance = { locale: "en" | "ar"; theme: SiteTheme };
export function accountAppearance(locale: unknown, theme: unknown): AccountAppearance | null {
  if ((locale !== "en" && locale !== "ar") || (theme !== "system" && theme !== "light" && theme !== "dark"))
    return null;
  return { locale, theme };
}
export function appearanceDiffers(saved: AccountAppearance, locale: string, theme: SiteTheme | undefined) {
  return saved.locale !== locale || saved.theme !== theme;
}
