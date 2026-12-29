import { TwoFactorLink } from "@/components/shared/two-factor-link";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { capacityInquiryCopy, readRestrictedCapacityInquiries } from "./restricted-capacity-inquiry-model";
import { RestrictedCapacityInquiryControls } from "./restricted-capacity-inquiry-controls";

export async function RestrictedCapacityInquiryPanel({
  organization,
  subscription,
  locale,
  canManage,
}: {
  organization: string;
  subscription?: string;
  locale: string;
  canManage: boolean;
}) {
  const access = await getAccessSummary();
  const t = capacityInquiryCopy(locale);
  if (access?.aal !== "aal2")
    return (
      <Card>
        <CardHeader
          title={t.title}
          description={t.results.forbidden}
          actions={
            <TwoFactorLink
              next={
                subscription ? "/admin/subscriptions/" + subscription + "?view=requests" : "/app/settings/subscription"
              }
            />
          }
        />
      </Card>
    );
  const db = await createClient();
  const result = subscription
    ? await db.rpc("platform_restricted_capacity_requests", { p_org: organization, p_subscription: subscription })
    : await db.rpc("workspace_restricted_capacity_requests", { p_org: organization });
  if (result.error?.code === "42501") return null;
  const parsed = readRestrictedCapacityInquiries.safeParse(result.data);
  return (
    <Card>
      <CardHeader title={t.title} description={t.description} />
      {result.error || !parsed.success ? (
        <ErrorState title={t.unavailable} />
      ) : (
        <RestrictedCapacityInquiryControls
          locale={locale}
          organization={organization}
          mode={subscription ? "platform" : "workspace"}
          canManage={canManage}
          data={parsed.data}
        />
      )}
    </Card>
  );
}
