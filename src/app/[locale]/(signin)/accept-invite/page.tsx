import { getTranslations } from "next-intl/server";
import { AuthAccessFrame } from "@/components/layouts/auth-access-frame";
import { InvitationLinkForm } from "@/features/auth/invitation-link-form";
import { AcceptInviteForm, InviteLinkUnavailable } from "@/features/auth/components";
import { getInvitationPreview } from "@/features/auth/actions";
import { getAccessSummary } from "@/lib/auth/session";
import { first, type SearchParams } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("acceptInvite") };
}

export default async function AcceptInvitePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <AuthAccessFrame panelCopy="invitePanel">
      <InvitationContent searchParams={searchParams} />
    </AuthAccessFrame>
  );
}

async function InvitationContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const token = first((await searchParams).token) ?? "";
  if (!token) return <InvitationLinkForm signedInEmail={(await getAccessSummary())?.email ?? null} />;
  const invitation = await getInvitationPreview(token);
  if (!invitation || invitation.status !== "pending") {
    return <InviteLinkUnavailable />;
  }
  const summary = await getAccessSummary();
  return <AcceptInviteForm token={token} invitation={invitation} signedInEmail={summary?.email ?? null} />;
}
