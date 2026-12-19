import { requirePlatform } from "@/lib/auth/platform";
import { readPlatformBranding } from "./settings-branding-read";
import { BrandingSettingsForm } from "./settings-branding-form";

export default async function BrandingSettings({ locale }: { locale: string }) {
  await requirePlatform("settings.manage");
  const { brand, unavailable } = await readPlatformBranding();
  return <BrandingSettingsForm initial={brand} locale={locale} unavailable={unavailable} />;
}
