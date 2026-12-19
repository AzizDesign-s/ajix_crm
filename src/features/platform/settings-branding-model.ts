import type { CSSProperties } from "react";

export type Branding = { primary: string | null; accent: string | null; logo: string | null };
export const DEFAULT_BRAND_COLORS = { primary: "#2451bb", accent: "#0ea5e9" } as const;
export const DEFAULT_PLATFORM_BRANDING: Branding = { primary: null, accent: null, logo: null };
export const LOGO_FILE_LIMIT = 1024 * 1024;
export const LOGO_LIMIT = 128 * 1024;
export const LOGO_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export function normalizeBrandColor(value: unknown): string | null {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : null;
}
export function platformLogoUrl(value: unknown): string | null {
  return typeof value === "string" && value.length <= 174764 && /^UklGR[A-Za-z0-9+/]*={0,2}$/.test(value)
    ? "data:image/webp;base64," + value
    : null;
}
function rgb(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}
function luminance([red, green, blue]: [number, number, number]) {
  const linear = (value: number) => {
    const n = value / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}
export function contrastRatio(a: string, b: string) {
  const left = luminance(rgb(a)),
    right = luminance(rgb(b));
  return (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05);
}
function legible(seed: string, bg: string, target: number) {
  const original = rgb(seed);
  for (let i = 0; i <= 100; i++) {
    const candidate =
      "#" +
      original
        .map((n) =>
          Math.round(n + ((target - n) * i) / 100)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("");
    if (contrastRatio(candidate, bg) >= 4.5) return candidate;
  }
  return target === 0 ? "#000000" : "#ffffff";
}
export function platformBrandScope(brand: Pick<Branding, "primary" | "accent">) {
  const primary = normalizeBrandColor(brand.primary),
    accent = normalizeBrandColor(brand.accent);
  const styles: Record<string, string> = {};
  if (primary) {
    styles["--platform-primary-light"] = legible(primary, "#dce9ff", 0);
    styles["--platform-primary-dark"] = legible(primary, "#172e55", 255);
  }
  if (accent) {
    styles["--platform-accent-light"] = legible(accent, "#dce9ff", 0);
    styles["--platform-accent-dark"] = legible(accent, "#172e55", 255);
  }
  return {
    className: "platform-brand-scope",
    "data-platform-primary": primary ? "custom" : undefined,
    "data-platform-accent": accent ? "custom" : undefined,
    style: styles as CSSProperties,
  };
}
