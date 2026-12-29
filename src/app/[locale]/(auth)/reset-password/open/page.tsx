import { getTranslations } from "next-intl/server";
import { AuthAccessFrame } from "@/components/layouts/auth-access-frame";
import { OpenResetLink } from "@/features/auth/open-reset-link";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("resetTitle") };
}

export default function OpenResetLinkPage() {
  return (
    <AuthAccessFrame panelPalette="violet" panelCopy="recoveryPanel">
      <OpenResetLink />
    </AuthAccessFrame>
  );
}
