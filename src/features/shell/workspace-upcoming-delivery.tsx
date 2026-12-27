"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { saveUpcomingActivityDelivery } from "./workspace-upcoming-delivery-action";

export function WorkspaceUpcomingDelivery({ org, enabled }: { org: string; enabled: boolean }) {
  const t = useTranslations("workspaceNotifications");
  const common = useTranslations("common");
  const [state, submit, pending] = useActionState(saveUpcomingActivityDelivery.bind(null, org), {
    enabled,
    status: "",
  });
  return (
    <Card>
      <CardHeader title={t("deliveryTitle")} description={t("deliveryNote")} />
      <CardBody>
        <form action={submit} className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block">{t("upcomingActivitiesDelivery")}</span>
            <select
              key={String(state.enabled)}
              name="enabled"
              defaultValue={state.enabled ? "yes" : "no"}
              className="rounded-md border border-border bg-surface p-2"
            >
              <option value="yes">{t("deliveryOn")}</option>
              <option value="no">{t("deliveryOff")}</option>
            </select>
          </label>
          <Button size="sm" type="submit" loading={pending}>
            {common("save")}
          </Button>
          {state.status === "deliverySaved" || state.status === "deliveryError" ? (
            <p role="status" className="text-sm">
              {t(state.status)}
            </p>
          ) : null}
        </form>
      </CardBody>
    </Card>
  );
}
