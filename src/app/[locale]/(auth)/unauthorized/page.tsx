import { ShieldAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { first, type SearchParams } from "@/lib/list-params";
import { StatusPage } from "../status-page";

export default async function UnauthorizedPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const t = await getTranslations("auth");
  const te = await getTranslations("errors");
  const reason = first((await searchParams).reason);
  return (
    <StatusPage
      icon={<ShieldAlert />}
      title={t("unauthorizedTitle")}
      body={reason === "no_workspace" ? t("noWorkspaceBody") : t("unauthorizedBody")}
      action={
        <Link href="/" className={buttonClass("primary", "lg", "w-full")}>
          {te("goHome")}
        </Link>
      }
    />
  );
}
