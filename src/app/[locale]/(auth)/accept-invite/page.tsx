import { getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/feedback";
import { FragmentInviteForm } from "@/features/auth/fragment-invite-form";
import { AcceptInviteForm } from "@/features/auth/components";
import { getInvitationPreview } from "@/features/auth/actions";
import { Link } from "@/i18n/navigation";
import { getAccessSummary } from "@/lib/auth/session";
import { first, type SearchParams } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("acceptInvite") };
}

export default async function AcceptInvitePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const t = await getTranslations("auth");
  const token = first((await searchParams).token) ?? "";
  if (!token) return <FragmentInviteForm signedInEmail={(await getAccessSummary())?.email ?? null} />;
  const invitation = await getInvitationPreview(token);
  if (!invitation || invitation.status !== "pending") {
    return (
      <div className="space-y-4">
        <Alert tone="danger">{t("inviteInvalid")}</Alert>
        <Link href="/login" className="text-sm font-medium text-primary hover:underline">
          {t("backToLogin")}
        </Link>
      </div>
    );
  }
  const summary = await getAccessSummary();
  return <AcceptInviteForm token={token} invitation={invitation} signedInEmail={summary?.email ?? null} />;
}
