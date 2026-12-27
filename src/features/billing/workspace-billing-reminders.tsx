import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";
import { billingReminderRows } from "./workspace-billing-reminders-model";

export async function WorkspaceBillingReminders({
  raw,
  today,
  locale,
  exactCount,
  limited,
}: {
  raw: unknown;
  today: string;
  locale: string;
  exactCount?: number | null;
  limited?: boolean;
}) {
  const t = await getTranslations("workspaceBillingReminders");
  const rows = billingReminderRows(raw, today);
  const count = limited ? rows?.length : exactCount;
  const available = rows !== null && typeof count === "number" && Number.isSafeInteger(count) && count >= rows.length;
  return (
    <section
      aria-labelledby="billing-reminder-heading"
      className="space-y-3 rounded-xl border border-border bg-surface p-4"
    >
      <div>
        <h2 id="billing-reminder-heading" className="text-sm font-semibold">
          {t("title")}
        </h2>
        <p className="mt-1 text-xs text-muted">{t(limited ? "limitedDescription" : "description")}</p>
      </div>
      {!available ? (
        <p role="alert" className="text-sm text-danger">
          {t("unavailable")}
        </p>
      ) : count === 0 ? (
        <p className="text-sm text-muted">{t(limited ? "limitedEmpty" : "empty")}</p>
      ) : (
        <>
          <p className="text-sm font-medium">
            {limited ? t("limitedCount", { count: formatNumber(count, locale) }) : t("count", { count })}
          </p>
          <ul className="divide-y divide-border">
            {rows.map((row) => (
              <li key={row.id ?? row.invoice_number} className="grid min-w-0 gap-1 py-2 text-sm sm:grid-cols-3">
                <div className="min-w-0 break-words">
                  {!limited && row.id ? (
                    <Link href={"/app/billing?invoice=" + row.id} className="font-medium text-primary hover:underline">
                      <bdi>{row.invoice_number}</bdi>
                    </Link>
                  ) : (
                    <bdi>{row.invoice_number}</bdi>
                  )}
                  <p className={row.overdue ? "text-danger" : "text-warning"}>
                    {t(row.overdue ? "overdue" : row.upcoming ? "upcoming" : "dueToday")}
                  </p>
                </div>
                <span>{formatDate(row.due_date, locale)}</span>
                <span className="tabular font-medium">{formatCurrency(row.balance_due, row.currency, locale)}</span>
              </li>
            ))}
          </ul>
          {count > rows.length ? (
            <p className="text-xs text-muted">{t("more", { shown: formatNumber(rows.length, locale) })}</p>
          ) : null}
        </>
      )}
    </section>
  );
}
