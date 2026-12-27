import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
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
      <Card className="mt-5">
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
    <Card className="mt-5">
      <CardHeader title={t("title")} description={t("period", { month, currency: value.currency })} />
      <CardBody className="space-y-4">
        <dl className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border p-3">
            <dt className="text-sm text-muted">{t("target")}</dt>
            <dd className="tabular mt-1 text-lg font-semibold">{show(value.target, t("notSet"))}</dd>
          </div>
          <div className="rounded-lg border border-border p-3">
            <dt className="text-sm text-muted">{t("wonValue")}</dt>
            <dd className="tabular mt-1 text-lg font-semibold">{show(value.achieved, t("unavailable"))}</dd>
          </div>
          <div className="rounded-lg border border-border p-3">
            <dt className="text-sm text-muted">{t("progress")}</dt>
            <dd className="tabular mt-1 text-lg font-semibold">
              {value.percentage === null
                ? t("noProgress")
                : new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(
                    Number(value.percentage) / 100,
                  )}
            </dd>
          </div>
        </dl>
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
