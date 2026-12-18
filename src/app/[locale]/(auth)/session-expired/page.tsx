import { TimerOff } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { StatusPage } from "../status-page";

export default async function SessionExpiredPage() {
  const t = await getTranslations("auth");
  return (
    <StatusPage
      icon={<TimerOff />}
      title={t("sessionExpiredTitle")}
      body={t("sessionExpiredBody")}
      action={
        <Link href="/login" className={buttonClass("primary", "lg", "w-full")}>
          {t("signInAgain")}
        </Link>
      }
    />
  );
}
