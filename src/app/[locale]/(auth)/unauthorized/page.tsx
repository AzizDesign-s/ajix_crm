import { CalendarX, ShieldAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { Link } from "@/i18n/navigation";
import { getAccessSummary } from "@/lib/auth/session";
import { first, type SearchParams } from "@/lib/list-params";
import { StatusPage } from "../status-page";

export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const t = await getTranslations("auth");
  return { title: t(first((await searchParams).reason) === "read_only" ? "readOnlyTitle" : "unauthorizedTitle") };
}

export default async function UnauthorizedPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const t = await getTranslations("auth");
  const te = await getTranslations("errors");
  const reason = first((await searchParams).reason);
  const noWorkspace = reason === "no_workspace";
  if (reason === "read_only")
    return (
      <StatusPage
        icon={<CalendarX />}
        tone="stop"
        title={t("readOnlyTitle")}
        body={t("readOnlyBody")}
        action={
          <div className="grid gap-2">
            <Link href="/app/billing" className={buttonClass("primary", "lg", "w-full")}>
              {t("readOnlyBilling")}
            </Link>
            <Link href="/app" className={buttonClass("outline", "lg", "w-full")}>
              {t("readOnlyBack")}
            </Link>
          </div>
        }
      />
    );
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
