import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Figures, Meter } from "@/components/ui/figures";
import { createClient } from "@/lib/supabase/server";
import { can, canWrite, type WorkspaceContext } from "@/lib/permissions";
import { formatCurrency } from "@/lib/utils";
import { PersonalSalesTargetForm } from "./personal-sales-target-form";

const money = z
  .string()
  .regex(/^[0-9]+(?:\.[0-9]+)?$/)
  .nullable();
const data = z.object({
  month: z.iso.date(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  target: money,
  achieved: money,
  percentage: money,
});
const recipients = z.array(z.object({ id: z.uuid(), name: z.string() })).max(100);
export async function PersonalSalesTargetPanel({ ctx, locale }: { ctx: WorkspaceContext; locale: string }) {
  const t = await getTranslations("personalSalesTarget");
  const db = await createClient();
  const mayAllocate = canWrite(ctx, "team.manage") && can(ctx, "deals.read");
  const [result, options] = await Promise.all([
    db.rpc("workspace_personal_sales_target", { p_org: ctx.organization.id }),
    mayAllocate
      ? db.rpc("workspace_personal_target_recipients", { p_org: ctx.organization.id })
      : Promise.resolve(null),
  ]);
  const parsed = data.safeParse(result.error ? null : result.data);
  const candidates = recipients.safeParse(options?.error ? null : options?.data);
  if (!parsed.success)
    return (
      <Card>
        <CardHeader title={t("title")} />
        <CardBody>
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        </CardBody>
      </Card>
    );
  const value = parsed.data;
  const show = (v: string | null, empty: string) => (v === null ? empty : formatCurrency(v, value.currency, locale));
  const month = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(value.month + "T00:00:00Z"),
  );
  return (
    <Card>
      <CardHeader title={t("title")} description={t("period", { month, currency: value.currency })} />
      <CardBody className="space-y-4">
        <Figures
          items={[
            { label: t("target"), value: show(value.target, t("notSet")) },
            { label: t("wonValue"), value: show(value.achieved, t("unavailable")) },
            {
              label: t("progress"),
              value:
                value.percentage === null
                  ? t("noProgress")
                  : new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(
                      Number(value.percentage) / 100,
                    ),
            },
          ]}
        />
        {value.percentage !== null ? <Meter label={t("progress")} percent={Number(value.percentage)} /> : null}
        <p className="text-xs text-muted">{t("explanation")}</p>
        {candidates.success && candidates.data.length > 0 ? (
          <PersonalSalesTargetForm month={value.month} currency={value.currency} recipients={candidates.data} />
        ) : mayAllocate ? (
          <p className="text-xs text-muted">{t("allocateUnavailable")}</p>
        ) : null}
      </CardBody>
    </Card>
  );
}
