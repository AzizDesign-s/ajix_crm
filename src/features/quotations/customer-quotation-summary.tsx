"use client";
import { useLocale, useTranslations } from "next-intl";
import { formatCurrency, formatDate } from "@/lib/utils";
import type { CustomerQuotation } from "./customer-response-model";

/** The quotation itself, so the customer reads the items and the price before answering. */
export function CustomerQuotationSummary({ quotation: q }: { quotation: CustomerQuotation }) {
  const t = useTranslations("quotations");
  const link = useTranslations("quotationCustomerLink");
  const locale = useLocale();
  const money = (value: number) => formatCurrency(value, q.currency, locale);
  const rows = [
    ["subtotal", q.subtotal],
    ["discountTotal", q.discount_total],
    ["taxTotal", q.tax_total],
  ] as const;
  const text = [
    ["customerNotes", q.customer_notes],
    ["terms", q.terms],
  ] as const;
  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm text-muted">
          {link("from")} <bdi className="font-medium text-foreground">{q.organization}</bdi>
        </p>
        <h2 className="mt-1 text-xl font-semibold wrap-anywhere">
          <bdi>{q.title || q.quote_number}</bdi>
        </h2>
        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
          <bdi>{q.quote_number}</bdi>
          <span>{link("version", { n: q.version_no })}</span>
          {q.valid_until ? (
            <span>
              {t("validUntil")} {formatDate(q.valid_until, locale)}
            </span>
          ) : null}
        </p>
      </div>
      <ul aria-label={t("lineItems")} className="divide-y divide-border border-y border-border">
        {q.items.map((item, index) => (
          <li key={index} className="py-3 text-sm">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 font-medium wrap-anywhere">
                <bdi>{item.name}</bdi>
              </p>
              <p className="tabular shrink-0 font-semibold">{money(item.line_total)}</p>
            </div>
            {item.description ? (
              <p className="mt-0.5 text-13 whitespace-pre-wrap text-muted">
                <bdi>{item.description}</bdi>
              </p>
            ) : null}
            <p className="tabular mt-1 text-13 text-muted">
              {item.quantity} {item.unit} × {money(item.unit_price)}
              {item.discount_percent ? ` · ${t("discount")} ${item.discount_percent}%` : ""}
            </p>
          </li>
        ))}
      </ul>
      <dl className="space-y-1.5 text-sm">
        {rows.map(([key, value]) =>
          key === "discountTotal" && !value ? null : (
            <div key={key} className="flex justify-between gap-3">
              <dt className="text-muted">{t(key)}</dt>
              <dd className="tabular">{money(value)}</dd>
            </div>
          ),
        )}
        <div className="flex justify-between gap-3 border-t border-border pt-2 text-lg font-semibold">
          <dt>{t("grandTotal")}</dt>
          <dd className="tabular">{money(q.total)}</dd>
        </div>
      </dl>
      {text.map(([key, value]) =>
        value ? (
          <div key={key} className="text-sm">
            <h3 className="font-medium">{t(key)}</h3>
            <p className="mt-1 whitespace-pre-wrap text-muted">{value}</p>
          </div>
        ) : null,
      )}
    </div>
  );
}
