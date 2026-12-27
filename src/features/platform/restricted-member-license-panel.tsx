import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { LitePrivateCommentReview } from "./lite-private-comment-review";
import { RestrictedMemberLicenseEditor } from "./restricted-member-license-editor";
import { copy, restrictedMemberChoicesSchema } from "./restricted-member-license-model";
import { restrictedCapacityReviewSnapshot } from "./restricted-capacity-review-model";

export async function RestrictedMemberLicensePanel({
  organization,
  subscription,
  version,
  locale,
}: {
  organization: string;
  subscription: string;
  version: string;
  locale: string;
}) {
  const access = await getAccessSummary();
  if (access?.aal !== "aal2") return null;
  const text = locale === "ar" ? copy.ar : copy.en;
  const db = await createClient();
  const payload = { p_org: organization, p_subscription: subscription };
  const [review, selection] = await Promise.all([
    db.rpc("read_restricted_capacity_review_status", payload),
    db.rpc("list_restricted_member_choices", payload),
  ]);
  const normalized = review.error ? null : restrictedCapacityReviewSnapshot(organization, version, review.data);
  const members = restrictedMemberChoicesSchema.safeParse(selection.data);
  if (!normalized || !members.success || selection.error) {
    return (
      <Card>
        <CardHeader title={text.title} />
        <ErrorState title={text.loadFailed} />
      </Card>
    );
  }
  return (
    <>
      <RestrictedMemberLicenseEditor
        organization={organization}
        subscription={subscription}
        locale={locale}
        members={members.data}
        runtimeEnabled={normalized.runtimeEnabled}
      />
      <LitePrivateCommentReview organization={organization} subscription={subscription} members={members.data} />
    </>
  );
}
