import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

/** The way forward for a panel that opens only after two-factor verification. Returns to `next` afterwards. */
export async function TwoFactorLink({ next }: { next: string }) {
  const t = await getTranslations("profileOtherSessions");
  return (
    <Link href={"/mfa?next=" + encodeURIComponent(next)} className={buttonClass("outline", "sm")}>
      {t("verifyButton")}
    </Link>
  );
}
