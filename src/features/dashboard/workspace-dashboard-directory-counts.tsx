import { Building2, UsersRound } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { StatCard } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { buttonClass } from "@/components/ui/button";
import { formatNumber } from "@/lib/utils";

const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable();
export const dashboardDirectoryCounts = z.strictObject({ contacts: count, companies: count });

export async function WorkspaceDashboardDirectoryCounts({
  raw,
  locale,
  contacts,
  companies,
}: {
  raw: unknown;
  locale: string;
  contacts: boolean;
  companies: boolean;
}) {
  const t = await getTranslations("workspaceDashboardDirectory");
  const result = dashboardDirectoryCounts.safeParse(raw);
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted">{t("description")}</p>
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        {contacts ? (
          <div className="space-y-2">
            <StatCard
              label={t("contacts")}
              value={
                result.success && result.data.contacts !== null
                  ? formatNumber(result.data.contacts, locale)
                  : t("unavailable")
              }
              icon={<UsersRound />}
            />
            <Link href="/app/contacts" className={buttonClass("outline", "sm")}>
              {t("openContacts")}
            </Link>
          </div>
        ) : null}
        {companies ? (
          <div className="space-y-2">
            <StatCard
              label={t("companies")}
              value={
                result.success && result.data.companies !== null
                  ? formatNumber(result.data.companies, locale)
                  : t("unavailable")
              }
              icon={<Building2 />}
            />
            <Link href="/app/companies" className={buttonClass("outline", "sm")}>
              {t("openCompanies")}
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}
