import { getTranslations } from "next-intl/server";
import { AuthAccessFrame } from "@/components/layouts/auth-access-frame";
import { ResetPasswordForm } from "@/features/auth/components";
import { isRecentRecovery } from "@/features/auth/password-error-model";
import { go } from "@/lib/auth/redirect";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("resetTitle") };
}

export default async function ResetPasswordPage() {
  const { auth } = await createClient();
  const { data } = await auth.getClaims();
  if (!isRecentRecovery(data?.claims)) return go("/forgot-password?expired=1");
  // Auth refuses a new password until an enrolled second factor is verified.
  const { data: assurance } = await auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance?.nextLevel === "aal2" && assurance.currentLevel !== "aal2")
    return go(`/mfa?next=${encodeURIComponent("/reset-password")}`);
  return (
    <AuthAccessFrame panelPalette="violet" panelCopy="recoveryPanel">
      <ResetPasswordForm />
    </AuthAccessFrame>
  );
}
