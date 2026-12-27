import { getTranslations } from "next-intl/server";
import { OpenResetLink } from "@/features/auth/open-reset-link";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("resetTitle") };
}

export default function OpenResetLinkPage() {
  return <OpenResetLink />;
}
