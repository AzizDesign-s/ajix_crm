import { AuthAccessFrame } from "@/components/layouts/auth-access-frame";
import { getTranslations } from "next-intl/server";
import { ForgotPasswordForm } from "@/features/auth/components";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("forgotTitle") };
}

export default function ForgotPasswordPage() {
  return (
    <AuthAccessFrame panelPalette="violet" panelCopy="recoveryPanel">
      <ForgotPasswordForm />
    </AuthAccessFrame>
  );
}
