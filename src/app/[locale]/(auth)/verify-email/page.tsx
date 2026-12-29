import { MailCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { StatusPage } from "../status-page";

export default async function VerifyEmailPage() {
  const t = await getTranslations("auth");
  return (
    <StatusPage
      icon={<MailCheck />}
      tone="good"
      title={t("verifyEmailTitle")}
      body={t("verifyEmailBody")}
      action={
        <Link href="/" className={buttonClass("primary", "lg", "w-full")}>
          {t("signIn")}
        </Link>
      }
    />
  );
}
