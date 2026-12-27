import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { restrictedCapacityReviewSnapshot } from "./restricted-capacity-review-model";
import { RestrictedLinkManagementEditor } from "./restricted-link-management-editor";
import { restrictedLinkCopy, restrictedLinkManagement } from "./restricted-link-management-model";

export async function RestrictedLinkManagementPanel({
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
  const session = await getAccessSummary();
  if (session?.aal !== "aal2") return null;
  const t = restrictedLinkCopy(locale);
  const db = await createClient();
  const args = { p_org: organization, p_subscription: subscription };
  const [status, metadata] = await Promise.all([
    db.rpc("read_restricted_capacity_review_status", args),
    db.rpc("restricted_link_management_metadata", args),
  ]);
  if (status.error?.code === "42501" || metadata.error?.code === "42501") return null;
  const review = status.error ? null : restrictedCapacityReviewSnapshot(organization, version, status.data);
  const data = restrictedLinkManagement.safeParse(metadata.data);
  return (
    <Card>
      <CardHeader title={t.title} description={t.intro} />
      {!review || !data.success || metadata.error || data.data.version !== version ? (
        <ErrorState title={t.issues.unavailable} />
      ) : (
        <RestrictedLinkManagementEditor
          organization={organization}
          subscription={subscription}
          locale={locale}
          runtimeEnabled={review.runtimeEnabled}
          data={data.data}
        />
      )}
    </Card>
  );
}
