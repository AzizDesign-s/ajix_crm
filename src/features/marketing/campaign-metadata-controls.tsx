"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { CURRENCIES } from "@/config/site";
import { changeCampaignMetadata } from "./campaign-metadata-action";
import { campaignMetadataChange } from "./campaign-metadata-model";
export function CampaignMetadataControls({
  id,
  revision,
  name,
  channel,
  utm,
  budget,
  currency,
}: {
  id: string;
  revision: string;
  name: string;
  channel: string;
  utm: string | null;
  budget: number | null;
  currency: string;
}) {
  const t = useTranslations("workspaceCampaignMetadata"),
    cp = useTranslations("campaignPerformance"),
    c = useTranslations("common"),
    m = useTranslations("marketing");
  const router = useRouter(),
    [pending, start] = useTransition(),
    [notice, setNotice] = useState<"saved" | "conflict" | "failed" | "invalid">();
  return (
    <div className="space-y-3">
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          const f = new FormData(event.currentTarget);
          const payload = campaignMetadataChange.safeParse({
            campaign: id,
            revision,
            name: f.get("name"),
            channel: f.get("channel"),
            utm_campaign: String(f.get("utm") ?? "").trim() || null,
            budget: String(f.get("budget") ?? "").trim() || null,
            currency: f.get("currency"),
          });
          if (!payload.success) {
            setNotice("invalid");
            return;
          }
          start(async () => {
            const result = await changeCampaignMetadata(payload.data).catch(() => "failed" as const);
            setNotice(result);
            if (result === "saved" || result === "conflict") router.refresh();
          });
        }}
      >
        <FormField label={c("name")} required className="sm:col-span-2">
          <Input name="name" defaultValue={name} required maxLength={160} />
        </FormField>
        <FormField label={m("channel")}>
          <Select
            name="channel"
            defaultValue={channel}
            options={["meta", "google", "email", "website", "event", "referral", "other"].map((value) => ({
              value,
              label: cp("channels." + value),
            }))}
          />
        </FormField>
        <FormField label="utm_campaign">
          <Input name="utm" defaultValue={utm ?? ""} maxLength={120} />
        </FormField>
        <FormField label={cp("plannedBudget")}>
          <Input
            name="budget"
            inputMode="decimal"
            defaultValue={budget === null ? "" : budget.toFixed(2)}
            maxLength={15}
          />
        </FormField>
        <FormField label={t("currency")}>
          <Select
            name="currency"
            defaultValue={currency}
            options={CURRENCIES.map((value) => ({ value, label: value }))}
          />
        </FormField>
        <div className="flex items-end sm:col-span-2">
          <Button type="submit" disabled={pending}>
            {c("saveChanges")}
          </Button>
        </div>
      </form>
      {notice && (
        <p role="status" className="text-sm text-muted">
          {t(notice)}
        </p>
      )}
    </div>
  );
}
