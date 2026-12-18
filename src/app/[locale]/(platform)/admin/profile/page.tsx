import { getTranslations } from "next-intl/server";
import { ProfileView } from "@/features/profile/profile-view";

export async function generateMetadata() {
  const t = await getTranslations("profile");
  return { title: t("title") };
}

export default function PlatformProfilePage() {
  return <ProfileView mfaNext="/admin/profile" />;
}
