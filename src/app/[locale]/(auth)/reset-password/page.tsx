import { getTranslations } from "next-intl/server";
import { ResetPasswordForm } from "@/features/auth/components";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("resetTitle") };
}

export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}
