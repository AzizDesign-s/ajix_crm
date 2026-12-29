import "server-only";
import { createClient } from "@/lib/supabase/server";
import { viewSchema } from "./package-change-model";
import { readRestrictedCapacityInquiries } from "./restricted-capacity-inquiry-model";
import { requests } from "./workspace-license-request-model";

/**
 * How many customer requests wait for an answer on one subscription. The three reads check access themselves.
 * A read that fails adds nothing here; its own panel says so.
 */
export async function pendingSubscriptionRequests(organization: string, subscription: string) {
  const db = await createClient();
  const [seats, capacity, plan] = await Promise.all([
    db.rpc("platform_subscription_license_change_requests", { p_subscription: subscription }),
    db.rpc("platform_restricted_capacity_requests", { p_org: organization, p_subscription: subscription }),
    db.rpc("read_workspace_package_change", { p_org: organization, p_subscription: subscription }),
  ]);
  const rows = [
    ...(requests.safeParse(seats.data).data ?? []),
    ...(readRestrictedCapacityInquiries.safeParse(capacity.data).data?.rows ?? []),
    ...(viewSchema.safeParse(plan.data).data?.rows ?? []),
  ];
  return rows.filter((row) => row.status === "pending").length;
}
