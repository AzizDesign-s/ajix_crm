import { z } from "zod";
import { buttonClass } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/feedback";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";
import { acknowledgmentCopy, acknowledgmentData } from "./payment-acknowledgment-model";

const rowsSchema = z
  .array(acknowledgmentData.omit({ organization: true }).extend({ invoice_id: z.uuid(), payment_id: z.uuid() }))
  .max(25);
export async function RestrictedPaymentAcknowledgments({
  organization,
  subscription,
  locale,
}: {
  organization: string;
  subscription: string;
  locale: string;
}) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const copy = acknowledgmentCopy(locale);
  const db = await createClient();
  const response = await db.rpc("restricted_billing_acknowledgment_list", {
    p_org: organization,
    p_subscription: subscription,
  });
  const rows = rowsSchema.safeParse(response.data);
  return (
    <section className="mt-4 space-y-3 border-t border-border pt-4">
      <h3 className="font-semibold">{t("Payment acknowledgments", "إقرارات استلام الدفعات")}</h3>
      <p className="text-sm text-muted">
        {copy.historyHelp} {t("Up to 25 for this subscription.", "حتى 25 إقرارًا لهذا الاشتراك.")}
      </p>
      {response.error || !rows.success ? (
        <ErrorState title={copy.unavailable} />
      ) : !rows.data.length ? (
        <p className="text-sm text-muted">
          {t("No manually matched payments for this subscription.", "لا توجد دفعات مطابقة يدويًا لهذا الاشتراك.")}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {rows.data.map((p) => {
            const date = formatDate(p.paid_on, locale),
              amount = formatCurrency(p.amount, p.currency, locale);
            const q = new URLSearchParams({
              source: "restricted",
              organization,
              subscription,
              invoice: p.invoice_id,
              locale,
            });
            return (
              <li className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm" key={p.payment_id}>
                <span>
                  <bdi>{p.invoice_number}</bdi> · {date} · {amount}
                </span>
                <a
                  className={buttonClass("outline", "sm")}
                  href={`/api/payments/${p.payment_id}/acknowledgment?${q}`}
                  aria-label={`${copy.download}: ${p.invoice_number}, ${date}, ${amount}`}
                >
                  {copy.download}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
