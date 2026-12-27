"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/overlay";
import { CURRENCIES } from "@/config/site";
import { campaignSpendCopy, type CampaignSpend } from "./campaign-spend-model";
import { updateCampaignSpend } from "./campaign-spend-action";

export function CampaignSpendControls({
  row,
  label,
  locale,
  defaultCurrency,
}: {
  row: CampaignSpend;
  label: string;
  locale: string;
  defaultCurrency: string;
}) {
  const router = useRouter();
  const c = campaignSpendCopy(locale);
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState("");
  const save = async (amount: string | null, currency: string | null) => {
    const result = await updateCampaignSpend({ campaign: row.id, revision: row.revision, amount, currency }).catch(
      () => "failed" as const,
    );
    setNotice(c[result]);
    if (result === "saved" || result === "cleared") router.refresh();
    return result === "cleared";
  };
  return (
    <Card>
      <CardHeader
        title={
          <>
            {c.edit}: <bdi>{label}</bdi>
          </>
        }
        description={c.description}
      />
      <CardBody className="space-y-3">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            start(async () => {
              await save(String(f.get("amount") ?? "").trim(), String(f.get("currency") ?? ""));
            });
          }}
        >
          <label className="space-y-1 text-sm">
            <span>{c.amount}</span>
            <Input
              key={row.revision}
              dir="ltr"
              inputMode="decimal"
              name="amount"
              maxLength={16}
              defaultValue={row.amount?.replace(/(\.\d+?)0+$/, "$1").replace(/\.0+$/, "") ?? ""}
              required
              disabled={pending}
            />
          </label>
          <label className="space-y-1 text-sm">
            <span>{c.currency}</span>
            <Select
              key={row.revision}
              name="currency"
              defaultValue={row.currency ?? defaultCurrency}
              options={CURRENCIES.map((value) => ({ value, label: value }))}
              disabled={pending}
            />
          </label>
          <Button size="sm" type="submit" disabled={pending}>
            {c.save}
          </Button>
        </form>
        {row.amount !== null ? (
          <ConfirmDialog
            trigger={
              <Button size="sm" variant="danger-outline">
                {c.clear}
              </Button>
            }
            title={c.clear}
            body={c.confirm}
            destructive
            confirmLabel={c.clear}
            cancelLabel={c.cancel}
            onConfirm={() => save(null, null)}
          />
        ) : null}
        <p role="status" className={notice ? "text-sm" : "sr-only"}>
          {notice}
        </p>
      </CardBody>
    </Card>
  );
}
