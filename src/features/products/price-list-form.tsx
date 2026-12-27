"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { CURRENCIES } from "@/config/site";
import { savePriceList } from "./price-list-actions";
import { currentListPrice, priceListPrecision } from "./price-list-model";

export function PriceListForm({
  intent,
  list,
  name,
  currency,
  products = [],
  entries = [],
}: {
  intent: "create" | "rename" | "archive" | "entry";
  list?: string;
  name?: string;
  currency?: string;
  products?: { id: string; name: string }[];
  entries?: { product_id: string; price: string }[];
}) {
  const t = useTranslations("workspacePriceLists");
  const [busy, start] = useTransition();
  const [result, setResult] = useState<boolean>();
  const [product, setProduct] = useState("");
  const [price, setPrice] = useState("");
  const previousPrice = currentListPrice(entries, product, currency);
  return (
    <form
      className="space-y-2"
      action={(data) =>
        start(async () => {
          setResult(await savePriceList(data));
        })
      }
    >
      <input type="hidden" name="intent" value={intent} />
      {list ? <input type="hidden" name="list" value={list} /> : null}
      <fieldset disabled={busy} className="flex flex-wrap items-end gap-2">
        {intent === "create" || intent === "rename" ? (
          <label className="text-sm">
            {t("name")}
            <Input name="name" defaultValue={name} maxLength={100} required />
          </label>
        ) : null}
        {intent === "create" ? (
          <label className="text-sm">
            {t("currency")}
            <Select
              name="currency"
              defaultValue={currency}
              options={CURRENCIES.map((value) => ({ value, label: value }))}
            />
          </label>
        ) : null}
        {intent === "entry" ? (
          <>
            <label className="text-sm">
              {t("product")}
              <Select
                name="product"
                value={product}
                onChange={(event) => {
                  const nextProduct = event.target.value;
                  setProduct(nextProduct);
                  setPrice(currentListPrice(entries, nextProduct, currency));
                  setResult(undefined);
                }}
                required
                options={[
                  { value: "", label: t("chooseProduct") },
                  ...products.map((p) => ({ value: p.id, label: p.name })),
                ]}
              />
            </label>
            <label className="text-sm">
              {t("price")}
              <Input
                name="price"
                inputMode="decimal"
                maxLength={13 + priceListPrecision(currency)}
                required
                disabled={!product}
                value={price}
                onChange={(event) => {
                  setPrice(event.target.value);
                  setResult(undefined);
                }}
                pattern={`[0-9]{1,12}([.][0-9]{1,${priceListPrecision(currency)}})?`}
              />
              {previousPrice ? (
                <span className="block text-xs text-muted">
                  {t("currentPrice", { currency: currency ?? "", price: previousPrice })}
                </span>
              ) : null}
            </label>
          </>
        ) : null}
        {intent === "archive" ? (
          <label className="flex gap-2 text-sm">
            <input name="confirm" type="checkbox" value="yes" required /> {t("archiveConfirm")}
          </label>
        ) : null}
        <Button type="submit" variant={intent === "archive" ? "outline" : "primary"}>
          {t(intent)}
        </Button>
      </fieldset>
      {result !== undefined ? (
        <p role="status" className="text-sm text-muted">
          {t(result ? "saved" : "failed")}
        </p>
      ) : null}
    </form>
  );
}
