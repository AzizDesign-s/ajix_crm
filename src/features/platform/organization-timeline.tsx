import "server-only";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { auditResultSchema } from "@/features/platform/audit-view-model";
import { Link } from "@/i18n/navigation";
import { canPlatform, type PlatformAccess } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

export async function OrganizationTimeline({
  id,
  locale,
  base,
  access,
}: {
  id: string;
  locale: string;
  base: string;
  access: PlatformAccess;
}) {
  if (!canPlatform(access, "organizations.read") || !canPlatform(access, "audit.read")) return null;
  const db = await createClient();
  const { data, error } = await db.rpc("platform_audit_read", { p: { organization_id: id, limit: 8 } });
  const parsed = auditResultSchema.safeParse(data);
  const ar = locale === "ar";
  const copy = ar
    ? {
        title: "النشاط الأخير",
        description: "آخر 8 أحداث مسجلة لمساحة العمل",
        audit: "عرض السجل",
        billing: "الفوترة",
        subscription: "الاشتراك",
        support: "الدعم",
        failed: "تعذر تحميل النشاط.",
        empty: "لا توجد أحداث مسجلة بعد.",
      }
    : {
        title: "Workspace timeline",
        description: "Up to eight recent recorded events for this workspace.",
        audit: "Open workspace audit",
        billing: "Billing",
        subscription: "Subscription",
        support: "Support",
        failed: "Could not load workspace activity.",
        empty: "No events recorded yet.",
      };
  return (
    <Card>
      <CardHeader title={copy.title} description={copy.description} />
      <CardBody className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Link href={"/admin/audit?organization_id=" + id} className={buttonClass("outline", "sm")}>
            {copy.audit}
          </Link>
          {canPlatform(access, "subscriptions.read") ? (
            <Link href={base + "?tab=subscription"} className={buttonClass("ghost", "sm")}>
              {copy.subscription}
            </Link>
          ) : null}
          {canPlatform(access, "billing.read") ? (
            <Link href={base + "?tab=billing"} className={buttonClass("ghost", "sm")}>
              {copy.billing}
            </Link>
          ) : null}
          {canPlatform(access, "support.read") ? (
            <Link href="/admin/support" className={buttonClass("ghost", "sm")}>
              {copy.support}
            </Link>
          ) : null}
        </div>
        {error || !parsed.success ? (
          <p role="status" className="text-sm text-muted">
            {copy.failed}
          </p>
        ) : parsed.data.rows.length === 0 ? (
          <p className="text-sm text-muted">{copy.empty}</p>
        ) : (
          <ul className="divide-y divide-border">
            {parsed.data.rows.map((event) => {
              const href =
                event.entity_type === "billing_invoices" && event.entity_id && canPlatform(access, "billing.read")
                  ? "/admin/billing/" + event.entity_id
                  : event.entity_type === "subscriptions" &&
                      event.entity_id &&
                      canPlatform(access, "subscriptions.read")
                    ? base + "?tab=subscription&sub=" + event.entity_id
                    : event.entity_type === "support_tickets" && event.entity_id && canPlatform(access, "support.read")
                      ? "/admin/support?ticket=" + event.entity_id
                      : null;
              return (
                <li key={event.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                  <span className="font-mono break-all">
                    {href ? (
                      <Link href={href} className="text-primary underline-offset-2 hover:underline">
                        {event.action}
                      </Link>
                    ) : (
                      event.action
                    )}
                  </span>
                  <time className="text-xs text-muted" dateTime={event.created_at}>
                    {formatDateTime(event.created_at, locale, "UTC")}
                  </time>
                </li>
              );
            })}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
