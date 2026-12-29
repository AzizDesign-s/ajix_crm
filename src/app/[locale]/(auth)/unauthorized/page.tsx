import { ShieldAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { Link } from "@/i18n/navigation";
import { getAccessSummary } from "@/lib/auth/session";
import { first, type SearchParams } from "@/lib/list-params";
import { StatusPage } from "../status-page";

export default async function UnauthorizedPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const t = await getTranslations("auth");
  const te = await getTranslations("errors");
  const noWorkspace = first((await searchParams).reason) === "no_workspace";
  const signedIn = noWorkspace && Boolean(await getAccessSummary());
  return (
    <StatusPage
      icon={<ShieldAlert />}
      tone="stop"
      title={t("unauthorizedTitle")}
      body={noWorkspace ? t("noWorkspaceBody") : t("unauthorizedBody")}
      action={
        signedIn ? (
          <SignOutButton />
        ) : (
          <Link href="/" className={buttonClass("primary", "lg", "w-full")}>
            {te("goHome")}
          </Link>
        )
      }
    />
  );
}
