import { Lock } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
import { getWorkspace } from "@/lib/auth/workspace";
import { WORKSPACE_ENTRY } from "@/features/profile/workspace-landing-model";
import { can } from "@/lib/permissions";
import { first, type SearchParams } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("errors");
  return { title: t("moduleUnavailableTitle", { module: "" }) };
}

export default async function UnavailablePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await getWorkspace();
  const t = await getTranslations("errors");
  const raw = first((await searchParams).module) ?? "";
  const moduleKey = /^[a-z_]{2,40}$/.test(raw) ? raw : "";
  const canManage = can(ctx, "settings.manage");
  return (
    <div className="mx-auto mt-6 max-w-xl rounded-2xl border border-border bg-surface shadow-xs sm:mt-10">
      <EmptyState
        icon={<Lock />}
        title={t("moduleUnavailableTitle", { module: moduleKey || "—" })}
        body={t("moduleUnavailableBody")}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Link href={WORKSPACE_ENTRY} className={buttonClass("outline")}>
              {t("goHome")}
            </Link>
            {canManage ? (
              <Link href="/app/settings/modules" className={buttonClass()}>
                {t("manageModules")}
              </Link>
            ) : null}
          </div>
        }
      />
    </div>
  );
}
