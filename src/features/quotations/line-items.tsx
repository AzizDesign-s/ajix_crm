"use client";

import { useFormatLocale } from "@/components/format-locale";
import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { Input, Textarea } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select } from "@/components/ui/select";
import { TAX_CATEGORIES } from "@/config/site";
import { computeDocument, computeLine, type TaxCategory } from "@/lib/money";
import { formatCurrency } from "@/lib/utils";

export type BuilderItem = {
  copiedPriceCurrency?: string;
  key: string;
  product_id: string | null;
  item_type: "product" | "service" | "custom";
  name: string;
  description: string;
  quantity: string;
  unit: string;
  unit_price: string;
  discount_percent: string;
  tax_rate: string;
  tax_category: TaxCategory;
  max_discount?: number | null;
};

export type CatalogueItem = {
  id: string;
  name: string;
  item_type: "product" | "service";
  unit_price: number;
  currency: string;
  tax_rate: number;
  tax_category: TaxCategory;
  unit: string;
  description: string | null;
  max_discount_percent: number | null;
};

let counter = 0;
const newKey = () => `l${Date.now()}${counter++}`;

/** One line of the form: from the catalogue, or an empty one to fill in. */
export function newLine(item: CatalogueItem | undefined, defaultVat: number): BuilderItem {
  return item
    ? {
        key: newKey(),
        product_id: item.id,
        item_type: item.item_type,
        name: item.name,
        description: item.description ?? "",
        quantity: "1",
        unit: item.unit,
        unit_price: String(item.unit_price),
        // A price in another currency has to be entered by hand; the number is never relabelled.
        copiedPriceCurrency: item.currency,
        discount_percent: "0",
        tax_rate: String(item.tax_rate),
        tax_category: item.tax_category,
        max_discount: item.max_discount_percent,
      }
    : {
        key: newKey(),
        product_id: null,
        item_type: "custom",
        name: "",
        description: "",
        quantity: "1",
        unit: "unit",
        unit_price: "0",
        discount_percent: "0",
        tax_rate: String(defaultVat),
        tax_category: "standard",
      };
}

/** A preview only; the database calculates what is saved. Null while a figure is half typed. */
export function lineTotals(items: BuilderItem[]) {
  try {
    return computeDocument(
      items.map((i) => ({
        quantity: i.quantity || "0",
        unitPrice: i.unit_price || "0",
        discountPercent: i.discount_percent || "0",
        taxRate: i.tax_rate || "0",
        taxCategory: i.tax_category,
      })),
    );
  } catch {
    return null;
  }
}

/** The lines as the server expects them. */
export const linePayload = (items: BuilderItem[]) =>
  items.map((i) => ({
    product_id: i.product_id,
    item_type: i.item_type,
    name: i.name,
    description: i.description,
    quantity: i.quantity,
    unit: i.unit,
    unit_price: i.unit_price,
    discount_percent: i.discount_percent || "0",
    tax_rate: i.tax_category === "standard" ? i.tax_rate || "0" : "0",
    tax_category: i.tax_category,
  }));

/** The line table with its totals, shared by quotations and invoices. */
export function LineItems({
  items,
  catalogue,
  currency,
  errors,
  onAdd,
  onUpdate,
  onRemove,
  priceExtra,
}: {
  items: BuilderItem[];
  catalogue: CatalogueItem[];
  currency: string;
  errors: Record<string, string>;
  onAdd: (item?: CatalogueItem) => void;
  onUpdate: (key: string, patch: Partial<BuilderItem>) => void;
  onRemove: (key: string) => void;
  priceExtra?: (item: BuilderItem) => ReactNode;
}) {
  const t = useTranslations("quotations");
  const tc = useTranslations("common");
  const tp = useTranslations("products");
  const formatLocale = useFormatLocale();
  const totals = lineTotals(items);
  const money = (v: string | number) => formatCurrency(v, currency, formatLocale);
  return (
    <Card className="min-w-0">
      <CardHeader
        title={t("lineItems")}
        description={t("vatNote")}
        actions={
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className="w-56 max-w-full">
              <SearchableSelect
                label={t("addFromCatalogue")}
                aria-label={t("addFromCatalogue")}
                value=""
                clearable={false}
                placeholder={t("addFromCatalogue")}
                options={catalogue.map((c) => ({
                  value: c.id,
                  label: `${c.name} · ${formatCurrency(c.unit_price, c.currency, formatLocale)}`,
                }))}
                onChange={(value) => {
                  const item = catalogue.find((c) => c.id === value);
                  if (item) onAdd(item);
                }}
              />
            </div>
            <Button size="sm" variant="outline" onClick={() => onAdd()}>
              <Plus />
              {t("addItem")}
            </Button>
          </div>
        }
      />
      {errors.items ? (
        <Alert tone="danger" className="m-4">
          {errors.items}
        </Alert>
      ) : null}
      <div role="region" aria-label={t("lineItems")} tabIndex={0} className="@container overflow-x-auto">
        <table className="line-editor w-full text-sm">
          <thead className="bg-surface-muted text-13 text-muted">
            <tr>
              <th scope="col" className="px-3 py-2 text-start font-medium">
                {t("item")}
              </th>
              <th scope="col" className="w-24 px-2 py-2 text-end font-medium">
                {t("quantity")}
              </th>
              <th scope="col" className="w-32 px-2 py-2 text-end font-medium">
                {t("unitPrice")}
              </th>
              <th scope="col" className="w-20 px-2 py-2 text-end font-medium">
                {t("discount")}
              </th>
              <th scope="col" className="w-44 px-2 py-2 text-start font-medium">
                {tp("taxCategory")}
              </th>
              <th scope="col" className="w-32 px-3 py-2 text-end font-medium">
                {t("lineTotal")}
              </th>
              <th scope="col" className="relative w-10">
                <span className="sr-only">{tc("actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-sm text-muted">
                  {t("noItems")}
                </td>
              </tr>
            ) : null}
            {items.map((item, index) => {
              let line: ReturnType<typeof computeLine> | null = null;
              try {
                line = computeLine({
                  quantity: item.quantity || "0",
                  unitPrice: item.unit_price || "0",
                  discountPercent: item.discount_percent || "0",
                  taxRate: item.tax_rate || "0",
                  taxCategory: item.tax_category,
                });
              } catch {
                line = null;
              }
              const discountTooHigh = item.max_discount != null && Number(item.discount_percent) > item.max_discount;
              const err = (f: string) => errors[`items.${index}.${f}`];
              return (
                <tr key={item.key} className="align-top">
                  <td data-cell="item" className="px-3 py-2">
                    <Input
                      aria-label={`${t("item")} ${index + 1}`}
                      placeholder={t("item")}
                      value={item.name}
                      onChange={(e) => onUpdate(item.key, { name: e.target.value })}
                      aria-invalid={Boolean(err("name")) || undefined}
                    />
                    <Textarea
                      rows={1}
                      className="mt-1.5 min-h-8 py-1.5 text-13"
                      placeholder={tc("description")}
                      value={item.description}
                      onChange={(e) => onUpdate(item.key, { description: e.target.value })}
                      aria-label={`${tc("description")} ${index + 1}`}
                    />
                  </td>
                  <td data-label={t("quantity")} className="px-2 py-2">
                    <Input
                      type="number"
                      min="0.001"
                      step="any"
                      className="tabular text-end"
                      value={item.quantity}
                      onChange={(e) => onUpdate(item.key, { quantity: e.target.value })}
                      aria-label={`${t("quantity")} ${index + 1}`}
                      aria-invalid={Boolean(err("quantity")) || undefined}
                    />
                    <Input
                      className="mt-1.5 h-8 text-end text-13"
                      value={item.unit}
                      onChange={(e) => onUpdate(item.key, { unit: e.target.value })}
                      aria-label={`${tp("unit")} ${index + 1}`}
                    />
                  </td>
                  <td data-label={t("unitPrice")} className="px-2 py-2">
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      className="tabular text-end"
                      value={item.unit_price}
                      onChange={(e) =>
                        onUpdate(item.key, { unit_price: e.target.value, copiedPriceCurrency: undefined })
                      }
                      aria-label={`${t("unitPrice")} ${index + 1}`}
                    />
                    {priceExtra?.(item)}
                  </td>
                  <td data-label={t("discount")} className="px-2 py-2">
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      className="tabular text-end"
                      value={item.discount_percent}
                      onChange={(e) => onUpdate(item.key, { discount_percent: e.target.value })}
                      aria-label={`${t("discount")} ${index + 1}`}
                      aria-invalid={discountTooHigh || undefined}
                    />
                    {discountTooHigh ? <p className="mt-1 text-xs text-danger">≤ {item.max_discount}%</p> : null}
                  </td>
                  <td data-label={tp("taxCategory")} className="px-2 py-2">
                    <Select
                      value={item.tax_category}
                      onChange={(e) => onUpdate(item.key, { tax_category: e.target.value as TaxCategory })}
                      options={TAX_CATEGORIES.map((c) => ({ value: c, label: tp(`tax.${c}`) }))}
                      aria-label={`${tp("taxCategory")} ${index + 1}`}
                    />
                    {item.tax_category === "standard" ? (
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        className="mt-1.5 h-8 text-end text-13"
                        value={item.tax_rate}
                        onChange={(e) => onUpdate(item.key, { tax_rate: e.target.value })}
                        aria-label={`${t("tax")} ${index + 1}`}
                      />
                    ) : null}
                  </td>
                  <td data-cell="total" data-label={t("lineTotal")} className="tabular px-3 py-2 text-end font-medium">
                    {line ? money(line.total) : "—"}
                    {line && Number(line.tax) ? (
                      <p className="text-xs font-normal text-muted">+ {money(line.tax)}</p>
                    ) : null}
                  </td>
                  <td data-cell="remove" className="py-2 pe-2">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`${tc("remove")} ${index + 1}`}
                      onClick={() => {
                        onRemove(item.key);
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {totals ? (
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
        </dl>
      ) : null}
    </Card>
  );
}
