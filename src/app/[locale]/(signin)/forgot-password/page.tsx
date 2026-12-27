import { AuthAccessFrame } from "@/components/layouts/auth-access-frame";
import { getTranslations } from "next-intl/server";
import { ForgotPasswordForm } from "@/features/auth/components";
import { first, type SearchParams } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("forgotTitle") };
}

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const expired = first((await searchParams).expired) === "1";
  return (
    <AuthAccessFrame panelPalette="violet" panelCopy="recoveryPanel">
      <ForgotPasswordForm expired={expired} />
    </AuthAccessFrame>
  );
}
