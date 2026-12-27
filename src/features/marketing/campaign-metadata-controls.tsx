"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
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
    <Card>
      <CardHeader title={t("title") + ": " + name} description={t("description")} />
      <CardBody className="space-y-3">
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
          <label className="space-y-1">
            <span className="text-sm">{c("name")}</span>
            <Input name="name" defaultValue={name} required maxLength={160} />
          </label>
          <label className="space-y-1">
            <span className="text-sm">{m("channel")}</span>
            <Select
              name="channel"
              defaultValue={channel}
              options={["meta", "google", "email", "website", "event", "referral", "other"].map((value) => ({
                value,
                label: cp("channels." + value),
              }))}
            />
          </label>
          <label className="space-y-1">
            <span className="text-sm">utm_campaign</span>
            <Input name="utm" defaultValue={utm ?? ""} maxLength={120} />
          </label>
          <label className="space-y-1">
            <span className="text-sm">{cp("plannedBudget")}</span>
            <Input
              name="budget"
              inputMode="decimal"
              defaultValue={budget === null ? "" : budget.toFixed(2)}
              maxLength={15}
            />
          </label>
          <label className="space-y-1">
            <span className="text-sm">{t("currency")}</span>
            <Select
              name="currency"
              defaultValue={currency}
              options={CURRENCIES.map((value) => ({ value, label: value }))}
            />
          </label>
          <div className="flex items-end">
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
      </CardBody>
    </Card>
  );
}
