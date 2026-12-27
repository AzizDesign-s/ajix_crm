import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";

const count = z.number().int().min(0).max(8);
const schema = z
  .object({ reviewed: count, skipped: count, pending: count, required_complete: z.boolean() })
  .strict()
  .refine((r) => r.reviewed + r.skipped + r.pending === 8 && (!r.required_complete || r.reviewed >= 3));
export async function OrganizationWorkspaceSetupProgress({
  organization,
  locale,
}: {
  organization: string;
  locale: string;
}) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const db = await createClient();
  const result = await db.rpc("platform_workspace_setup_progress", { p_org: organization });
  const parsed = schema.safeParse(result.data);
  return (
    <Card>
      <CardHeader
        title={t("Customer setup checklist", "قائمة إعداد العميل")}
        description={t(
          "Recorded reviews by the customer. This is separate from platform handover and workspace activation.",
          "المراجعات التي سجلها العميل. هذه القائمة منفصلة عن تسليم المنصة وتفعيل مساحة العمل.",
        )}
      />
      <CardBody className="space-y-3">
        {result.error || !parsed.success ? (
          <p role="status" className="text-sm text-muted">
            {t("Customer setup progress is unavailable.", "تقدم إعداد العميل غير متاح.")}
          </p>
        ) : (
          <>
            <dl className="grid grid-cols-3 gap-2">
              {(
                [
                  [t("Reviewed", "تمت مراجعته"), parsed.data.reviewed],
                  [t("Skipped", "تم تخطيه"), parsed.data.skipped],
                  [t("Pending", "بانتظار المراجعة"), parsed.data.pending],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="min-w-0 rounded-lg border border-border px-2 py-3 sm:px-3">
                  <dt className="text-xs break-words text-muted">{label}</dt>
                  <dd className="mt-1 text-lg font-semibold">{formatNumber(value, locale)}</dd>
                </div>
              ))}
            </dl>
            <Badge tone={parsed.data.required_complete ? "green" : "slate"}>
              {parsed.data.required_complete
                ? t("Required checklist reviews recorded", "تم تسجيل مراجعات القائمة المطلوبة")
                : t("Required checklist reviews pending", "مراجعات القائمة المطلوبة معلّقة")}
            </Badge>
          </>
        )}
      </CardBody>
    </Card>
  );
}
