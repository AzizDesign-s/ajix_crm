import "server-only";
import { createClient } from "@/lib/supabase/server";
import {
  DEFAULT_PLATFORM_BRANDING,
  normalizeBrandColor,
  platformLogoUrl,
  type Branding,
} from "./settings-branding-model";

export async function readPlatformBranding(): Promise<{ brand: Branding; unavailable: boolean }> {
  const db = await createClient();
  const { data, error } = await db
    .from("platform_branding")
    .select("primary_hex,accent_hex,logo_webp")
    .eq("singleton", true)
    .maybeSingle();
  if (error || !data) return { brand: DEFAULT_PLATFORM_BRANDING, unavailable: Boolean(error) };
  return {
    brand: {
      primary: normalizeBrandColor(data.primary_hex),
      accent: normalizeBrandColor(data.accent_hex),
      logo: platformLogoUrl(data.logo_webp),
    },
    unavailable: false,
  };
}
