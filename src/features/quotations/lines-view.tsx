import { useTranslations } from "next-intl";
import { formatCurrency } from "@/lib/utils";

type Line = {
  id: string;
  name: string;
  description: string | null;
  quantity: number | string;
  unit: string;
  unit_price: number | string;
  discount_percent: number | string;
  tax_rate: number | string;
  tax_category: string;
  line_total: number | string;
};
type Amount = number | string;

/** Saved lines with their totals, for quotations and invoices. */
export function LinesView({
  items,
  currency,
  locale,
  totals,
  after,
}: {
  items: Line[];
  currency: string;
  locale: string;
  totals: { subtotal: Amount; discount: Amount; tax: Amount; total: Amount };
  /** More figures under the total, such as what is still due. */
  after?: { label: string; value: string; strong?: boolean }[];
}) {
  const t = useTranslations("quotations");
  const tp = useTranslations("products");
  const money = (value: Amount) => formatCurrency(value, currency, locale);
  return (
    <>
      <div className="@container">
        <ul className="divide-y divide-border @min-[34rem]:hidden">
          {items.map((i) => (
            <li key={i.id} className="px-4 py-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 font-medium break-words">
                  <bdi>{i.name}</bdi>
                </p>
                <p className="tabular shrink-0 font-semibold">{money(i.line_total)}</p>
              </div>
              {i.description ? (
                <p className="mt-0.5 text-xs text-muted">
                  <bdi>{i.description}</bdi>
                </p>
              ) : null}
              <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-13 text-muted">
                <span className="tabular">
                  {Number(i.quantity)} {i.unit} × {money(i.unit_price)}
                </span>
                {Number(i.discount_percent) ? (
                  <span>
                    {t("discount")} {Number(i.discount_percent)}%
                  </span>
                ) : null}
                <span>
                  {t("tax")}{" "}
                  {i.tax_category === "standard"
                    ? Number(i.tax_rate) + "%"
                    : tp(`tax.${i.tax_category}` as "tax.exempt")}
                </span>
              </p>
            </li>
          ))}
        </ul>
        <table className="hidden w-full text-sm @min-[34rem]:table">
          <thead className="bg-surface-muted/60 text-xs text-muted">
            <tr>
              <th scope="col" className="px-4 py-2 text-start font-medium">
                {t("item")}
              </th>
              <th scope="col" className="px-2 py-2 text-end font-medium">
                {t("quantity")}
              </th>
              <th scope="col" className="px-2 py-2 text-end font-medium">
                {t("unitPrice")}
              </th>
              <th scope="col" className="px-2 py-2 text-end font-medium">
                {t("discount")}
              </th>
              <th scope="col" className="px-2 py-2 text-end font-medium">
                {t("tax")}
              </th>
              <th scope="col" className="px-4 py-2 text-end font-medium">
                {t("lineTotal")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {items.map((i) => (
              <tr key={i.id}>
                <td className="px-4 py-2.5">
                  <p className="font-medium">
                    <bdi>{i.name}</bdi>
                  </p>
                  {i.description ? (
                    <p className="text-xs text-muted">
                      <bdi>{i.description}</bdi>
                    </p>
                  ) : null}
                </td>
                <td className="tabular px-2 py-2.5 text-end whitespace-nowrap">
                  {Number(i.quantity)} {i.unit}
                </td>
                <td className="tabular px-2 py-2.5 text-end whitespace-nowrap">{money(i.unit_price)}</td>
                <td className="tabular px-2 py-2.5 text-end whitespace-nowrap">
                  {Number(i.discount_percent) ? `${Number(i.discount_percent)}%` : "—"}
                </td>
                <td className="tabular px-2 py-2.5 text-end whitespace-nowrap">
                  {i.tax_category === "standard"
                    ? `${Number(i.tax_rate)}%`
                    : tp(`tax.${i.tax_category}` as "tax.exempt")}
                </td>
                <td className="tabular px-4 py-2.5 text-end font-medium whitespace-nowrap">{money(i.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="ms-auto w-full max-w-xs space-y-1.5 border-t border-border p-5 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted">{t("subtotal")}</dt>
          <dd className="tabular">{money(totals.subtotal)}</dd>
        </div>
        {Number(totals.discount) ? (
          <div className="flex justify-between">
            <dt className="text-muted">{t("discountTotal")}</dt>
            <dd className="tabular">− {money(totals.discount)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between">
          <dt className="text-muted">{t("taxTotal")}</dt>
          <dd className="tabular">{money(totals.tax)}</dd>
        </div>
        <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
          <dt>{t("grandTotal")}</dt>
          <dd className="tabular">{money(totals.total)}</dd>
        </div>
        {after?.map((row) => (
          <div key={row.label} className={row.strong ? "flex justify-between font-semibold" : "flex justify-between"}>
            <dt className={row.strong ? undefined : "text-muted"}>{row.label}</dt>
            <dd className="tabular">{row.value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
