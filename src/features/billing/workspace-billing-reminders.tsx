import { CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";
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
      className="space-y-3 rounded-xl border border-border bg-surface p-4 shadow-xs sm:p-5"
    >
      <div>
        <h2 id="billing-reminder-heading" className="text-base font-semibold">
          {t("title")}
        </h2>
        <p className="mt-0.5 text-13 text-muted">{t(limited ? "limitedDescription" : "description")}</p>
      </div>
      {!available ? (
        <p role="alert" className="text-sm text-danger">
          {t("unavailable")}
        </p>
      ) : count === 0 ? (
        <p className="flex items-start gap-2 text-sm">
          <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
          {t(limited ? "limitedEmpty" : "empty")}
        </p>
      ) : (
        <>
          <p className="text-sm font-medium">
            {limited ? t("limitedCount", { count: formatNumber(count, locale) }) : t("count", { count })}
          </p>
          <ul className="divide-y divide-border">
            {rows.map((row) => (
              <li
                key={row.id ?? row.invoice_number}
                className={cn(
                  "grid min-w-0 gap-1 py-2.5 text-sm",
                  limited ? "sm:grid-cols-3" : "grid-cols-[minmax(0,1fr)_auto]",
                )}
              >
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
                {limited ? (
                  <>
                    <span>{formatDate(row.due_date, locale)}</span>
                    <span className="tabular font-medium">{formatCurrency(row.balance_due, row.currency, locale)}</span>
                  </>
                ) : (
                  <div className="text-end">
                    <p className="tabular font-semibold">{formatCurrency(row.balance_due, row.currency, locale)}</p>
                    <p className="text-13 text-muted">{formatDate(row.due_date, locale)}</p>
                  </div>
                )}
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
