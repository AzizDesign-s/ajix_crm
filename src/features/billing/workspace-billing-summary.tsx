import { getTranslations } from "next-intl/server";
import { formatCurrency, formatNumber } from "@/lib/utils";
import { billingBalanceSummary } from "./workspace-billing-summary-model";

export async function WorkspaceBillingSummary({
  raw,
  today,
  locale,
  exactCounts,
  limited = false,
}: {
  raw: unknown;
  today: string;
  locale: string;
  exactCounts?: unknown;
  limited?: boolean;
}) {
  const t = await getTranslations("workspaceBillingSummary");
  const summary = billingBalanceSummary(raw, today, exactCounts, limited);
  return (
    <section
      aria-labelledby="workspace-billing-summary-heading"
      className="space-y-3 rounded-xl border border-border bg-surface p-4"
    >
      <div>
        <h2 id="workspace-billing-summary-heading" className="text-sm font-semibold">
          {t("title")}
        </h2>
        <p className="mt-1 text-xs text-muted">{t(limited ? "limited" : "description")}</p>
      </div>
      {!summary ? (
        <p role="alert" className="text-sm text-danger">
          {t("unavailable")}
        </p>
      ) : (
        <>
          <dl className="grid gap-3 sm:grid-cols-3">
            {(["outstanding", "overdue", "upcoming"] as const).map((key) => (
              <div key={key} className="min-w-0 rounded-lg border border-border p-3">
                <dt className="text-sm text-muted">{t(key)}</dt>
                <dd className="tabular mt-1 text-lg font-semibold">{formatNumber(summary.counts[key], locale)}</dd>
                {summary.amounts?.[key].map(({ currency, amount }) => (
                  <dd className="tabular mt-1 text-sm" key={currency}>
                    <bdi>{formatCurrency(amount, currency, locale)}</bdi>
                  </dd>
                ))}
              </div>
            ))}
          </dl>
          {!summary.amounts ? <p className="text-xs text-muted">{t("amountsUnavailable")}</p> : null}
        </>
      )}
    </section>
  );
}
