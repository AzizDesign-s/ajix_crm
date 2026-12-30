import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { ErrorState, EmptyState } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/server";
import { RestrictedCapacityEditor } from "./restricted-capacity-editor";
const model = z.object({
  package_version_id: z.uuid(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  activation: z.literal("disabled"),
  terms: z
    .array(
      z.object({
        license_key: z.enum(["lite", "billing"]),
        prepared_quantity: z.number().int().nonnegative().nullable(),
        monthly_price_minor: z.number().int().nonnegative().nullable(),
        annual_price_minor: z.number().int().nonnegative().nullable(),
        activation: z.literal("disabled"),
      }),
    )
    .max(2),
});
export async function RestrictedCapacityPanel({ subscription, locale }: { subscription: string; locale: string }) {
  const t = await getTranslations("restrictedCapacity");
  const db = await createClient();
  const r = await db.rpc("read_restricted_license_preparation", { p_subscription: subscription });
  const parsed = model.safeParse(r.data);
  const fmt = (amount: number | null, currency: string) => {
    if (amount === null) return "—";
    const f = new Intl.NumberFormat(locale, { style: "currency", currency });
    return f.format(amount / 10 ** (f.resolvedOptions().maximumFractionDigits ?? 2));
  };
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      {r.error || !parsed.success ? (
        <ErrorState title={t("unavailable")} />
      ) : !parsed.data.terms.length ? (
        <EmptyState title={t("noTerms")} />
      ) : (
        <CardBody className="grid gap-4 lg:grid-cols-2">
          {parsed.data.terms.map((row) => (
            <section key={row.license_key} className="space-y-3 rounded-lg border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-medium">{t(row.license_key)}</h3>
                <Badge>{t("disabled")}</Badge>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <dt>{t("monthly")}</dt>
                <dd className="tabular">{fmt(row.monthly_price_minor, parsed.data.currency)}</dd>
                <dt>{t("annual")}</dt>
                <dd className="tabular">{fmt(row.annual_price_minor, parsed.data.currency)}</dd>
              </dl>
              <RestrictedCapacityEditor
                key={row.license_key + String(row.prepared_quantity)}
                subscription={subscription}
                version={parsed.data.package_version_id}
                license={row.license_key}
                quantity={row.prepared_quantity}
              />
            </section>
          ))}
        </CardBody>
      )}
    </Card>
  );
}
