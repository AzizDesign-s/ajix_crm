"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { changeCampaignStatus } from "./campaign-status-action";
import { campaignStatuses, campaignStatus, type CampaignStatus } from "./campaign-status-model";

export function CampaignStatusControls({ id, current }: { id: string; current: CampaignStatus }) {
  const t = useTranslations("campaignPerformance");
  const tc = useTranslations("common");
  const router = useRouter();
  const [next, setNext] = useState(current);
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<"saved" | "conflict" | "failed">();
  return (
    <div className="space-y-2">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          start(async () => {
            const result = await changeCampaignStatus({ campaign: id, previous: current, next }).catch(
              () => "failed" as const,
            );
            setNotice(result);
            if (result === "saved" || result === "conflict") router.refresh();
          });
        }}
      >
        <FormField label={tc("status")}>
          <Select
            value={next}
            disabled={pending}
            options={campaignStatuses.map((value) => ({ value, label: t(`statuses.${value}`) }))}
            onChange={(event) => {
              const value = campaignStatus.safeParse(event.target.value);
              if (value.success) setNext(value.data);
              setNotice(undefined);
            }}
          />
        </FormField>
        <Button type="submit" size="sm" disabled={pending || next === current}>
          {tc("save")}
        </Button>
      </form>
      {notice ? (
        <p role="status" className="text-sm text-muted">
          {t(`statusResult.${notice}`)}
        </p>
      ) : null}
    </div>
  );
}
