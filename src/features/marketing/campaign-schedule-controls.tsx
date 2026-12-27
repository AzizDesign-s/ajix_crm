"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { DateInput } from "@/components/ui/input";
import { changeCampaignSchedule } from "./campaign-schedule-action";
import { campaignScheduleChange, orderedCampaignDates, type CampaignDates } from "./campaign-schedule-model";

export function CampaignScheduleControls({ id, name, current }: { id: string; name: string; current: CampaignDates }) {
  const t = useTranslations("campaignPerformance");
  const tc = useTranslations("common");
  const router = useRouter();
  const [startDate, setStartDate] = useState(current.starts_on ?? "");
  const [endDate, setEndDate] = useState(current.ends_on ?? "");
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<"saved" | "conflict" | "failed">();
  const next = { starts_on: startDate || null, ends_on: endDate || null };
  const input = { campaign: id, previous: { starts_on: current.starts_on, ends_on: current.ends_on }, next };
  const valid = campaignScheduleChange.safeParse(input).success;
  return (
    <Card>
      <CardHeader
        title={
          <>
            {t("editDates")}: <bdi>{name}</bdi>
          </>
        }
        description={t("datesDescription")}
      />
      <CardBody className="space-y-3">
        <p className="text-sm text-muted">
          {t("currentDates", { start: current.starts_on ?? t("dateUnset"), end: current.ends_on ?? t("dateUnset") })}
        </p>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!valid) return;
            start(async () => {
              const result = await changeCampaignSchedule(input).catch(() => "failed" as const);
              setNotice(result);
              if (result === "saved" || result === "conflict") router.refresh();
            });
          }}
        >
          <label className="space-y-1 text-sm">
            <span>{tc("from")}</span>
            <DateInput
              value={startDate}
              disabled={pending}
              onChange={(event) => {
                setStartDate(event.target.value);
                setNotice(undefined);
              }}
            />
          </label>
          <label className="space-y-1 text-sm">
            <span>{tc("to")}</span>
            <DateInput
              value={endDate}
              disabled={pending}
              onChange={(event) => {
                setEndDate(event.target.value);
                setNotice(undefined);
              }}
            />
          </label>
          <Button type="submit" size="sm" disabled={pending || !valid}>
            {tc("save")}
          </Button>
        </form>
        {!orderedCampaignDates(startDate, endDate) ? (
          <p role="alert" className="text-sm text-danger">
            {t("dateOrder")}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="text-sm text-muted">
            {t(`datesResult.${notice}`)}
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}
