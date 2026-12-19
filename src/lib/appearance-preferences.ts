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

// Runs before paint with the same CSP nonce as the theme provider, and reads no credentials.
export const appearanceBootScript = `(()=>{try{const r=document.documentElement;for(const [k,v] of [["motion","reduce"],["contrast","more"]]){if(localStorage.getItem("ajix-appearance-"+k)===v)r.setAttribute("data-ajix-"+k,v);}}catch{}})();`;
