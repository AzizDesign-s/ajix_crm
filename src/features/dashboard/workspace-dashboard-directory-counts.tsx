import { Building2, UsersRound } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { StatCard } from "@/components/ui/card";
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
          <StatCard
            label={t("contacts")}
            href={`/${locale}/app/contacts`}
            value={
              result.success && result.data.contacts !== null
                ? formatNumber(result.data.contacts, locale)
                : t("unavailable")
            }
            icon={<UsersRound />}
          />
        ) : null}
        {companies ? (
          <StatCard
            label={t("companies")}
            href={`/${locale}/app/companies`}
            value={
              result.success && result.data.companies !== null
                ? formatNumber(result.data.companies, locale)
                : t("unavailable")
            }
            icon={<Building2 />}
          />
        ) : null}
      </div>
    </div>
  );
}
