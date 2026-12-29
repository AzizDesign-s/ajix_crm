import { getTranslations } from "next-intl/server";
import { PublicFrame, PublicMessage } from "@/components/layouts/public-frame";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default async function NotFound() {
  const t = await getTranslations("errors");
  return (
    <PublicFrame center>
      <PublicMessage
        mood="search"
        title={t("notFoundTitle")}
        body={t("notFoundBody")}
        action={
          <Link href="/" className={buttonClass("primary", "lg")}>
            {t("goHome")}
          </Link>
        }
      />
    </PublicFrame>
  );
}
