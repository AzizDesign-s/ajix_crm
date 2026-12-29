import { CalendarClock, ReceiptText, TriangleAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { StatCard } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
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
  if (!limited) {
    if (!summary) return <ErrorState title={t("unavailable")} />;
    const look = {
      outstanding: { icon: <ReceiptText />, color: "money", tone: "default" },
      overdue: { icon: <TriangleAlert />, color: "time", tone: summary.counts.overdue > 0 ? "danger" : "default" },
      upcoming: { icon: <CalendarClock />, color: "people", tone: "default" },
    } as const;
    return (
      <section aria-label={t("title")} className="space-y-2">
        <div className="grid gap-3 sm:grid-cols-3">
          {(["outstanding", "overdue", "upcoming"] as const).map((key) => {
            const amounts = (summary.amounts?.[key] ?? []).map((row) =>
              formatCurrency(row.amount, row.currency, locale),
            );
            const invoices = t("invoices", { count: summary.counts[key] });
            return (
              <StatCard
                key={key}
                label={t(key)}
                value={amounts.length === 1 ? amounts[0]! : formatNumber(summary.counts[key], locale)}
                hint={
                  amounts.length === 1
                    ? invoices
                    : amounts.length
                      ? amounts.join(" · ")
                      : t("nothing." + (summary.counts[key] ? "check" : key))
                }
                {...look[key]}
              />
            );
          })}
        </div>
        <p className="text-13 text-muted">{t(summary.amounts ? "description" : "amountsUnavailable")}</p>
      </section>
    );
  }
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
