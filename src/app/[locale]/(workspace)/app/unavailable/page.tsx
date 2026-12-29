import { getLocale, getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { Falcon } from "@/components/motion/falcon";
import { createClient } from "@/lib/supabase/server";
import { Link } from "@/i18n/navigation";
import { getWorkspace } from "@/lib/auth/workspace";
import { WORKSPACE_ENTRY } from "@/features/profile/workspace-landing-model";
import { can } from "@/lib/permissions";
import { first, type SearchParams } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("errors");
  return { title: t("areaUnavailableTitle") };
}

export default async function UnavailablePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await getWorkspace();
  const t = await getTranslations("errors");
  const locale = await getLocale();
  const raw = first((await searchParams).module) ?? "";
  const moduleKey = /^[a-z_]{2,40}$/.test(raw) ? raw : "";
  const canManage = can(ctx, "settings.manage");
  const { data } = moduleKey
    ? await (await createClient()).from("modules").select("name,name_ar").eq("key", moduleKey).maybeSingle()
    : { data: null };
  const name = data ? (locale === "ar" && data.name_ar ? data.name_ar : data.name) : null;
  return (
    <div className="hero dark mx-auto mt-6 flex max-w-2xl flex-col items-center gap-4 px-6 py-12 text-center sm:mt-10">
      <Falcon mood="search" className="size-32" />
      <h1 className="text-page font-semibold tracking-tight [overflow-wrap:anywhere] rtl:tracking-normal">
        {name ? t("moduleUnavailableTitle", { module: name }) : t("areaUnavailableTitle")}
      </h1>
      <p className="max-w-md text-sm leading-relaxed text-muted">{t("moduleUnavailableBody")}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Link href={WORKSPACE_ENTRY} className={buttonClass(canManage ? "outline" : "primary")}>
          {t("goHome")}
        </Link>
        {canManage ? (
          <Link href="/app/settings/modules" className={buttonClass()}>
            {t("manageModules")}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
