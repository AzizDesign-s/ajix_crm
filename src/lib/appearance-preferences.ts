/** These preferences are deliberately per browser; they never change platform branding or other users. */
export const appearanceOptions = {
  motion: ["system", "reduce"],
  contrast: ["system", "more"],
} as const;

export type AppearancePreference = keyof typeof appearanceOptions;

export const appearanceStorageKey = (key: AppearancePreference) => "ajix-appearance-" + key;
export const appearanceAttribute = (key: AppearancePreference) => "data-ajix-" + key;

export function getAppearanceValue(key: AppearancePreference, value: string | null | undefined) {
  return value === appearanceOptions[key][1] ? value : "system";
}

export type SiteTheme = "system" | "light" | "dark";
export const themeStorageKey = "theme";
export const themeMediaQuery = "(prefers-color-scheme: dark)";
export const normalizeTheme = (value: string | null | undefined): SiteTheme =>
  value === "light" || value === "dark" ? value : "system";

// Both theme and accessibility preferences are applied once per document, before hydration.
export const appearanceBootScript = `(()=>{let t="system";const r=document.documentElement;try{t=localStorage.getItem(${JSON.stringify(themeStorageKey)});for(const [k,v] of [["motion","reduce"],["contrast","more"]]){if(localStorage.getItem("ajix-appearance-"+k)===v)r.setAttribute("data-ajix-"+k,v);}}catch{}const d=t==="dark"||(t!=="light"&&matchMedia(${JSON.stringify(themeMediaQuery)}).matches);r.classList.toggle("dark",d);r.classList.toggle("light",!d);r.style.colorScheme=d?"dark":"light";})();`;
