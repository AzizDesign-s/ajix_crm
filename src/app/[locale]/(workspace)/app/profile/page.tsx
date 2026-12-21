import { getTranslations } from "next-intl/server";
import { ProfileView } from "@/features/profile/profile-view";

export async function generateMetadata() {
  const t = await getTranslations("profile");
  return { title: t("title") };
}

export default function ProfilePage() {
  return (
    <div className="mx-auto max-w-6xl min-w-0 [&>div]:items-start [&>div]:gap-5 [&>header]:rounded-xl [&>header]:border [&>header]:bg-surface [&>header]:p-5 sm:[&>header]:p-6">
      <ProfileView mfaNext="/app/profile" />
    </div>
  );
}
