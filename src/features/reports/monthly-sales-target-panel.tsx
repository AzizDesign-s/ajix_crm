import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { Figures, Meter } from "@/components/ui/figures";
import { formatCurrency } from "@/lib/utils";
import { createClient } from "@/lib/supabase/server";
import { MonthlySalesTargetForm } from "./monthly-sales-target-form";
const model = z.object({
  month_start: z.iso.date(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  timezone: z.string(),
  target: z.number().positive().finite().nullable(),
  achieved: z.number().nonnegative().finite(),
  can_set: z.boolean(),
});
export async function MonthlySalesTargetPanel({ orgId, locale }: { orgId: string; locale: string }) {
  const db = await createClient(),
    r = await db.rpc("workspace_monthly_sales_target", { p_org: orgId }),
    parsed = model.safeParse(r.data);
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  return (
    <Card className="min-w-0">
      <CardHeader
        title={t("Monthly organization sales target", "هدف مبيعات المؤسسة الشهري")}
        description={t(
          "Current workspace month and currency. Achievement counts only won deals dated in that month and currency. Other report filters do not apply.",
          "الشهر والعملة الحاليان لمساحة العمل. يُحتسب فقط ما تم الفوز به من صفقات خلال ذلك الشهر وبتلك العملة. لا تُطبق فلاتر التقارير الأخرى.",
        )}
      />
      {r.error || !parsed.success ? (
        <ErrorState
          title={
            r.error?.code === "42501"
              ? t(
                  "Organization-wide report and deal value access is required.",
                  "يلزم الوصول على مستوى المؤسسة إلى التقارير وقيم الصفقات.",
                )
              : t("Sales target unavailable", "هدف المبيعات غير متاح")
          }
        />
      ) : (
        <CardBody>
          <Figures
            items={[
              {
                label: t("Month / time zone", "الشهر / المنطقة الزمنية"),
                value: (
                  <bdi>
                    {parsed.data.month_start.slice(0, 7)} · {parsed.data.timezone}
                  </bdi>
                ),
              },
              {
                label: t("Target", "الهدف"),
                value:
                  parsed.data.target === null
                    ? t("Not set", "غير محدد")
                    : formatCurrency(parsed.data.target, parsed.data.currency, locale),
              },
              {
                label: t("Won deal value", "قيمة الصفقات الرابحة"),
                value: formatCurrency(parsed.data.achieved, parsed.data.currency, locale),
              },
              {
                label: t("Achievement", "نسبة الإنجاز"),
                value:
                  parsed.data.target === null
                    ? "–"
                    : new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(
                        parsed.data.achieved / parsed.data.target,
                      ),
              },
            ]}
          />
          {parsed.data.target !== null ? (
            <Meter
              className="mt-3"
              label={t("Achievement", "نسبة الإنجاز")}
              percent={(parsed.data.achieved / parsed.data.target) * 100}
            />
          ) : null}
          {parsed.data.can_set ? (
            <MonthlySalesTargetForm
              key={String(parsed.data.target)}
              org={orgId}
              month={parsed.data.month_start}
              currency={parsed.data.currency}
              current={parsed.data.target}
              locale={locale}
            />
          ) : null}
        </CardBody>
      )}
    </Card>
  );
}
