import { PauseCircle } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { Link } from "@/i18n/navigation";
import { getAccessSummary } from "@/lib/auth/session";
import { first, type SearchParams } from "@/lib/list-params";
import { StatusPage } from "../status-page";

const REASONS = [
  "organization_suspended",
  "organization_archived",
  "subscription_inactive",
  "membership_deactivated",
] as const;

export default async function SuspendedPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const t = await getTranslations("auth");
  const reason = first((await searchParams).reason);
  const signedIn = Boolean(await getAccessSummary());
  const known = REASONS.find((r) => r === reason);
  return (
    <StatusPage
      icon={<PauseCircle />}
      tone="stop"
      title={t("suspendedTitle")}
      body={known ? t(`reason_${known}`) : t("suspendedBody")}
      action={
        signedIn ? (
          <SignOutButton />
        ) : (
          <Link href="/login" className={buttonClass("outline", "lg", "w-full")}>
            {t("backToLogin")}
          </Link>
        )
      }
    />
  );
}
