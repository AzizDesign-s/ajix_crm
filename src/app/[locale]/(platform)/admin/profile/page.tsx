import { getTranslations } from "next-intl/server";
import { go } from "@/lib/auth/redirect";

export async function generateMetadata() {
  const t = await getTranslations("profile");
  return { title: t("title") };
}

export default function PlatformProfilePage() {
  return go("/admin/settings?tab=profile");
}
