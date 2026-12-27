"use client";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { lookupQuotationListPrices } from "./list-price-action";
export function QuoteListPrice({
  quote,
  product,
  currency,
  onApply,
}: {
  quote?: string;
  product: string;
  currency: string;
  onApply: (amount: string) => void;
}) {
  const t = useTranslations("quotationListPrices");
  const [rows, setRows] = useState<Awaited<ReturnType<typeof lookupQuotationListPrices>> | undefined>(undefined);
  const [selected, setSelected] = useState("");
  const [changed, setChanged] = useState(false);
  const [pending, start] = useTransition();
  const chosen = rows?.find((r) => r.list_id === selected);
  const lookup = () => lookupQuotationListPrices({ quote: quote ?? null, product, currency }).catch(() => null);
  return (
    <div className="mt-2 space-y-1">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setSelected("");
            setChanged(false);
            setRows(await lookup());
          })
        }
      >
        {t("lookup")}
      </Button>
      {rows === null ? (
        <p role="status" className="text-xs text-muted">
          {t("unavailable")}
        </p>
      ) : null}
      {rows?.length === 0 ? (
        <p role="status" className="text-xs text-muted">
          {t("empty")}
        </p>
      ) : null}
      {changed ? (
        <p role="status" className="text-xs text-muted">
          {t("changed")}
        </p>
      ) : null}
      {rows?.length ? (
        <>
          <Select
            aria-label={t("list")}
            placeholder={t("list")}
            value={selected}
            options={rows.map((r) => ({ value: r.list_id, label: `${r.list_name} · ${r.amount} ${currency}` }))}
            onChange={(e) => setSelected(e.target.value)}
            disabled={pending}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!chosen || pending}
            onClick={() =>
              start(async () => {
                if (!chosen) return;
                const fresh = await lookup();
                const matched = fresh?.find((r) => r.list_id === chosen.list_id && r.amount === chosen.amount);
                setRows(fresh);
                setSelected("");
                setChanged(!matched);
                if (matched) onApply(matched.amount);
              })
            }
          >
            {t("apply")}
          </Button>
        </>
      ) : null}
    </div>
  );
}
