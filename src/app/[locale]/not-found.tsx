import { FileQuestion } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";

export default async function NotFound() {
  const t = await getTranslations("errors");
  return (
    <div className="flex min-h-[70dvh] items-center justify-center">
      <EmptyState
        icon={<FileQuestion />}
        title={t("notFoundTitle")}
        body={t("notFoundBody")}
        action={
          <Link href="/" className={buttonClass("primary")}>
            {t("goHome")}
          </Link>
        }
      />
    </div>
  );
}
